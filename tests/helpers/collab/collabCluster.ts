import { CollabClient, type CollabClientEvents, type CollabClientState, type ContainedOperations, type OutboxEntry, type RetainedOperation } from '../../../src/collab/client/CollabClient';
import { aggregateWrites, type Aggregate, type EntityWrite } from '../../../src/collab/operations/aggregate';
import type { OperationOutcome } from '../../../src/collab/operations/applyOperation';
import { deriveOperation, type OperationMeta } from '../../../src/collab/operations/deriveOperation';
import { COLLAB_RULES_VERSION, type CollabRole, type CollabServerMessage, type OperationBody, type OrderLineage } from '../../../src/collab/protocol';
import type { ConfirmedOperation } from '../../../src/collab/replica/Replica';
import { MemorySequencerStore } from '../../../src/collab/sequencer/MemorySequencerStore';
import { Sequencer, type SequencerConnection, type SequencerStore } from '../../../src/collab/sequencer/Sequencer';
import type { EntityDTO, EntityKey } from '../../../src/services/project/repository/contracts';
import { canonicalBytes, hashBytes } from '../../../src/services/project/repository/segments/canonical';
import type { SimulatedNetwork } from './simulatedNetwork';

/** SHA-256 over the whole project content: equal exactly when two devices show the same project. */
export function contentHash(entities: ReadonlyMap<EntityKey, EntityDTO>): Promise<string> {
  return hashBytes(canonicalBytes([...entities].toSorted(([a], [b]) => a < b ? -1 : 1).map(([key, entity]) => [key, { ...entity, references: [] }])));
}

/** One simulated editor: edits objects like the repository does and keeps what a real device stores on disk. */
export class TestDevice {
  client: CollabClient;
  readonly confirmed: ConfirmedOperation[] = [];
  readonly refused: string[] = [];
  /** Ids of every edit this device made, with the immediate local verdict. */
  readonly submitted = new Map<string, OperationOutcome>();
  private disk: { rules: number;
    entities: Map<EntityKey, EntityDTO>; sequence: number; outbox: OutboxEntry[]; nextOrdinal: number; lineage: OrderLineage; devices: ContainedOperations; retained: RetainedOperation[] };
  private previousOutbox: { outbox: OutboxEntry[]; nextOrdinal: number } | null = null;
  private ownOrdinal = 0;
  private connection: { open: boolean; server: SequencerConnection } | null = null;
  private count = 0;
  readonly deviceId: string; readonly memberId: string;
  private readonly cluster: CollabCluster;
  constructor(cluster: CollabCluster, deviceId: string, memberId: string, state: CollabClientState) {
    this.cluster = cluster; this.deviceId = deviceId; this.memberId = memberId;
    this.disk = { rules: cluster.rules,
      entities: new Map(state.entities), sequence: state.sequence, outbox: [...state.outbox], nextOrdinal: state.nextOrdinal, lineage: state.lineage ?? [], devices: [], retained: [] };
    this.client = this.start();
  }
  private start(): CollabClient {
    const events: CollabClientEvents = {
      confirmed: operations => { for (const operation of operations) {
        this.confirmed.push(operation); this.disk.sequence = operation.sequence;
        this.ownOrdinal = Math.max(this.ownOrdinal, this.disk.outbox.find(entry => entry.operationId === operation.operationId)?.ordinal ?? 0);
        if (operation.outcome.status === 'applied') this.store(operation.outcome.writes);
      } Object.assign(this.disk, this.client.order); },
      retained: entries => { this.disk.retained = [...entries]; },
      refused: entry => { this.refused.push(entry.operationId); },
      reset: sequence => { this.disk.sequence = sequence; this.disk.entities = this.client.replica.confirmedEntities(); Object.assign(this.disk, this.client.order); },
      absorbed: entries => { this.ownOrdinal = entries.at(-1)!.ordinal; },
      outbox: (entries, nextOrdinal) => { this.previousOutbox = { outbox: this.disk.outbox, nextOrdinal: this.disk.nextOrdinal }; this.disk.outbox = [...entries]; this.disk.nextOrdinal = nextOrdinal; },
    };
    return new CollabClient(this.deviceId, this.disk, events);
  }
  private store(writes: readonly EntityWrite[]): void { for (const { entityKey, after } of writes) if (after) this.disk.entities.set(entityKey, after); else this.disk.entities.delete(entityKey); }
  get entities(): ReadonlyMap<EntityKey, EntityDTO> { return this.client.replica.entities; }
  get online(): boolean { return this.connection?.open === true; }
  connect(): void {
    if (this.online) return;
    const link = { open: true } as { open: boolean; server: SequencerConnection }, { network, sequencer } = this.cluster, client = this.client;
    link.server = { send: (message: CollabServerMessage) => network.send(`${this.deviceId}<`, message, value => client.receive(value), () => link.open), close: () => { link.open = false; } };
    this.connection = link; sequencer.connect(link.server, this.memberId);
    client.connect(message => network.send(`${this.deviceId}>`, message, value => sequencer.receive(link.server, value), () => link.open));
  }
  /** Cuts the connection; messages under way are lost in both directions. */
  disconnect(): void { if (!this.connection) return; this.connection.open = false; this.cluster.sequencer.disconnect(this.connection.server); this.connection = null; this.client.disconnect(); }
  /** Closes the editor without warning and starts it again from what it had stored. */
  crash(lastOutboxWriteLost = false): void {
    this.disconnect();
    if (lastOutboxWriteLost && this.previousOutbox) Object.assign(this.disk, this.previousOutbox);
    this.previousOutbox = null;
    // Confirmed revisions are stored before the outbox; their ordinal tells which entries are already done.
    this.disk.outbox = this.disk.outbox.filter(entry => entry.ordinal > this.ownOrdinal);
    this.client = this.start();
  }
  /** Starts again with other rules from what it had stored, as an editor does after its room moved to them. */
  restartWithRules(rules: number): void {
    this.disk.rules = rules;
    this.crash();
  }
  /** Changes whole objects the way an editor transaction does; the intent is derived from the result. */
  edit(label: string, change: ReadonlyMap<EntityKey, Aggregate | null>, meta: Partial<OperationMeta> = {}): OperationOutcome | null {
    const after = new Map(this.entities), writes: EntityWrite[] = [];
    for (const [key, aggregate] of change) writes.push(...aggregateWrites(this.entities, key, aggregate));
    for (const { entityKey, after: value } of writes) if (value) after.set(entityKey, value); else after.delete(entityKey);
    const operation = deriveOperation(writes, after, { label, source: 'user', createdAt: this.cluster.network.now, rules: this.client.rules, ...meta });
    return operation ? this.submit(operation.body) : null;
  }
  submit(body: OperationBody, scope: 'edit' | 'comment' = 'edit'): OperationOutcome {
    const operationId = `${this.deviceId}:${++this.count}`, outcome = this.client.submit(operationId, body, scope);
    this.submitted.set(operationId, outcome); return outcome;
  }
}

/** Several editors, one sequencer and a controllable network in one test. */
export class CollabCluster {
  store: SequencerStore;
  sequencer: Sequencer;
  readonly devices: TestDevice[] = [];
  readonly network: SimulatedNetwork;
  private readonly base: ReadonlyMap<EntityKey, EntityDTO>;
  /** Sharing a project stores its first term with it. */
  private readonly origin: OrderLineage;
  /** Rules the room was shared with. */
  readonly rules: number;
  constructor(network: SimulatedNetwork, base: ReadonlyMap<EntityKey, EntityDTO>, store: SequencerStore = new MemorySequencerStore(), rules = COLLAB_RULES_VERSION) {
    this.store = store; this.network = network; this.base = base; this.rules = rules; this.sequencer = new Sequencer(this.store, () => network.now);
    this.sequencer.create({ memberId: 'owner', name: 'Owner', kind: 'person' }, rules); this.origin = this.store.room()!.lineage;
  }
  addDevice(name: string, role: CollabRole = 'edit', base: ReadonlyMap<EntityKey, EntityDTO> = this.base): TestDevice {
    if (!this.sequencer.member(name)) this.store.saveMember({ memberId: name, name, kind: 'person', role });
    const device = new TestDevice(this, `device-${name}-${this.devices.length}`, name, { entities: base, sequence: 0, outbox: [], nextOrdinal: 1, lineage: base === this.base ? this.origin : [] });
    this.devices.push(device); device.connect(); return device;
  }
  /** The sequencer restarts (a Durable Object is evicted); everybody has to reconnect. */
  restartSequencer(): void { for (const device of this.devices) device.disconnect(); this.sequencer = new Sequencer(this.store, () => this.network.now); }
  /** The ordering device vanishes with all room data; `successor` continues from what it knows. */
  takeOver(successor: TestDevice): void {
    const members = this.sequencer.members();
    for (const device of this.devices) device.disconnect();
    this.store = new MemorySequencerStore(); this.sequencer = new Sequencer(this.store, () => this.network.now);
    this.sequencer.takeOver(successor.client.rules, successor.client.order.lineage, members, successor.client.createSnapshot());
  }
  settle(): void { for (const device of this.devices) device.connect(); this.network.settle(); }
  hashes(): Promise<string[]> { return Promise.all(this.devices.map(device => contentHash(device.entities))); }
}
