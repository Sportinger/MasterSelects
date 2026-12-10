import { isCommentKey } from '../comments/commentKeys';
import type { EntityDTO, EntityKey, JsonValue } from '../../services/project/repository/contracts';
import {
  COLLAB_PROTOCOL_VERSION,
  COLLAB_RULES_VERSION,
  type CollabClientMessage,
  type CollabInvite,
  type CollabMember,
  type CollabServerMessage,
  type OperationBody,
  type OrderLineage,
  type SequencedOperation,
  type SnapshotChunk,
  type SubmitRefusal,
  type SubmittedOperation,
} from '../protocol';
import type { EntityWrite } from '../operations/aggregate';
import type { OperationOutcome } from '../operations/applyOperation';
import type { StoredReferences } from '../tabs/tabProtocol';
import { Replica, type ConfirmedOperation } from '../replica/Replica';

/** Comment operations may only touch objects under this prefix; every replica checks it. */
const SNAPSHOT_CHUNK_CHARS = 256 * 1024;
const SUBMIT_BATCH_CHARS = 512 * 1024;

/**
 * One own unconfirmed operation. The outbox survives a reload, so nothing typed offline is lost. `ordinal` counts
 * this device's operations; numbers for the sequencer are given per connection, so a crash cannot reuse one.
 */
export interface OutboxEntry {
  ordinal: number;
  operationId: string;
  scope: SubmittedOperation['scope'];
  payload: string;
  body: OperationBody;
}
/** An own operation with its place in the order, kept for the case that another device takes over an earlier state. */
export interface RetainedOperation extends OutboxEntry {
  sequence: number;
}
const RETAINED_OPERATIONS = 2000;
/** Last operation of each device that the state contains, the most recent devices at the end. */
export type ContainedOperations = readonly (readonly [deviceId: string, operationId: string])[];
const REMEMBERED_DEVICES = 64;
/** Notes that the state now contains this operation. */
export function containOperation(devices: Map<string, string>, deviceId: string, operationId: string): void {
  devices.delete(deviceId);
  devices.set(deviceId, operationId);
  for (const oldest of devices.keys()) {
    if (devices.size <= REMEMBERED_DEVICES) break;
    devices.delete(oldest);
  }
}
interface SnapshotState {
  devices: ContainedOperations;
  entities: [EntityKey, EntityDTO][];
}
/** `lineage` and `devices` belong to exactly the state at `sequence` and are stored together with it. */
export interface CollabClientState {
  /** Rules of the room (COLLAB_RULES_VERSION when absent). A room keeps the rules it was shared with. */
  rules?: number;
  lineage?: OrderLineage;
  devices?: ContainedOperations;
  retained?: readonly RetainedOperation[];
  sequence: number;
  entities: ReadonlyMap<EntityKey, EntityDTO>;
  outbox: readonly OutboxEntry[];
  nextOrdinal: number;
}
export interface CollabClientEvents {
  /** Confirmed operations in shared order, and the net change of what is shown (empty for own edits). */
  confirmed?(operations: readonly ConfirmedOperation[], visible: readonly EntityWrite[]): void;
  /** The own edit was not allowed (role, size) and is taken back. */
  refused?(entry: OutboxEntry, code: SubmitRefusal, visible: readonly EntityWrite[]): void;
  /** The confirmed state was replaced by a snapshot; `confirmed` is its difference to the previous one. */
  reset?(sequence: number, visible: readonly EntityWrite[], confirmed: readonly EntityWrite[]): void;
  /** Own operations with a place in the order, newest last. */
  retained?(entries: readonly RetainedOperation[]): void;
  /** Own operations the following snapshot already contains. */
  absorbed?(entries: readonly OutboxEntry[]): void;
  outbox?(entries: readonly OutboxEntry[], nextOrdinal: number): void;
  status?(status: CollabClientStatus): void;
  presence?(memberId: string, deviceId: string, state: JsonValue | null): void;
  members?(members: readonly CollabMember[]): void;
  /** What is shown changed without a confirmation: another tab of this device edited. */
  changed?(visible: readonly EntityWrite[]): void;
  /** Another tab stored results in the project files. */
  references?(references: StoredReferences): void;
  invites?(invites: readonly Omit<CollabInvite, 'secretHash'>[]): void;
}
export type CollabClientStatus =
  | { state: 'offline' | 'joining' | 'live' }
  | { state: 'denied'; code: Extract<CollabServerMessage, { type: 'denied' }>['code'] };

/** Follows a client without taking part, in the order things happen to its replica. */
export interface CollabClientObserver {
  submitted(entry: OutboxEntry): void;
  sequenced(operations: readonly SequencedOperation[]): void;
  refused(entry: OutboxEntry, code: SubmitRefusal): void;
  reset(): void;
  references(references: StoredReferences): void;
  member(member: CollabMember | null): void;
  presence(memberId: string, deviceId: string, state: JsonValue | null): void;
}
/** What a project needs from its connection to the others: this device's own one, or the tab that writes the files. */
export interface ProjectClient {
  readonly deviceId: string;
  /** Rules of the room, see COLLAB_TEXT_RULES_VERSION. */
  readonly rules: number;
  readonly replica: Replica;
  readonly member: CollabMember | null;
  readonly pending: readonly OutboxEntry[];
  readonly order: { lineage: OrderLineage; devices: ContainedOperations };
  /** Made in this tab. An edit of another tab is reported there. */
  isMine(operationId: string): boolean;
  /** `applied` hears the writes before the operation leaves: a room in this tab confirms it at once. */
  submit(
    operationId: string,
    operation: OperationBody,
    scope?: SubmittedOperation['scope'],
    applied?: (writes: readonly EntityWrite[]) => void,
  ): OperationOutcome;
  sendPresence(state: JsonValue): void;
  /** Tells the other tabs of this device where results are stored. */
  sendReferences(references: StoredReferences): void;
  disconnect(): void;
}

/** One device in a shared project. Knows no transport: the host hands messages in and out. */
export class CollabClient implements ProjectClient {
  readonly deviceId: string;
  readonly replica: Replica;
  member: CollabMember | null = null;
  private readonly events: CollabClientEvents;
  private outbox: OutboxEntry[];
  private nextOrdinal: number;
  private lineage: OrderLineage;
  private devices: Map<string, string>;
  private retained: RetainedOperation[];
  /** Where the new order left the history this device knows, until its snapshot arrived. */
  private fork: number | null = null;
  /** The log alone does not lead from the own state to the shared one: new here, too far behind, or on another branch. */
  private needsSnapshot = false;
  /** Numbers given on this connection, by operation id. */
  private readonly numbers = new Map<string, number>();
  private nextNumber = 0;
  private welcomed = false;
  /** Arrived before the welcome, which tells whether their numbers belong to the order this device knows. */
  private unread: CollabServerMessage[] = [];
  /** Confirmed position to reach before own operations are sent: until then some may already be in the log. */
  private catchUp: number | null = null;
  private send: ((message: CollabClientMessage) => void) | null = null;
  /** Operations that arrived ahead of one still missing. */
  private readonly early = new Map<number, SequencedOperation>();
  private nextLineage: OrderLineage = [];
  private snapshot: { id: string; chunks: Map<number, SnapshotChunk> } | null = null;
  private status: CollabClientStatus = { state: 'offline' };
  private readonly observers = new Set<CollabClientObserver>();
  /** Unconfirmed operations another tab of this device made. */
  private readonly foreign = new Set<string>();
  /** Rules this device runs the room with; edits are made under them. */
  readonly rules: number;
  constructor(deviceId: string, state: CollabClientState, events: CollabClientEvents = {}) {
    this.deviceId = deviceId;
    this.rules = state.rules ?? COLLAB_RULES_VERSION;
    this.events = events;
    this.outbox = [...state.outbox];
    this.nextOrdinal = state.nextOrdinal;
    this.lineage = state.lineage ?? [];
    this.devices = new Map(state.devices ?? []);
    this.retained = [...(state.retained ?? [])];
    this.replica = new Replica(state.entities, state.sequence, state.outbox);
  }
  get pending(): readonly OutboxEntry[] {
    return this.outbox;
  }
  /** Belongs to the confirmed state at the current sequence. */
  get order(): { lineage: OrderLineage; devices: ContainedOperations } {
    return { lineage: this.lineage, devices: [...this.devices] };
  }
  getStatus(): CollabClientStatus {
    return this.status;
  }
  get upcomingOrdinal(): number {
    return this.nextOrdinal;
  }
  observe(observer: CollabClientObserver): () => void {
    this.observers.add(observer);
    return () => {
      this.observers.delete(observer);
    };
  }
  isMine(operationId: string): boolean {
    return !this.foreign.has(operationId);
  }
  setForeign(operationId: string, foreign: boolean): void {
    if (foreign) this.foreign.add(operationId);
    else this.foreign.delete(operationId);
  }
  /** Waiting for its place, or recently placed. */
  knows(operationId: string): boolean {
    return [...this.outbox, ...this.retained].some(entry => entry.operationId === operationId);
  }

  connect(send: (message: CollabClientMessage) => void): void {
    this.send = send;
    this.early.clear();
    this.snapshot = null;
    this.numbers.clear();
    this.welcomed = false;
    this.unread = [];
    this.fork = null;
    this.needsSnapshot = false;
    this.catchUp = null;
    this.setStatus({ state: 'joining' });
    send({
      type: 'hello',
      protocol: COLLAB_PROTOCOL_VERSION,
      rules: this.rules,
      deviceId: this.deviceId,
      since: this.replica.sequence,
      lineage: this.lineage,
    });
  }
  disconnect(): void {
    this.send = null;
    if (this.status.state !== 'denied') this.setStatus({ state: 'offline' });
  }

  /** Applies an own edit at once and hands it to the sequencer, now or after the next connection. */
  submit(
    operationId: string,
    operation: OperationBody,
    scope: SubmittedOperation['scope'] = 'edit',
    applied?: (writes: readonly EntityWrite[]) => void,
  ): OperationOutcome {
    // Apply exactly what the others will read, not a value JSON would change on the way.
    const payload = JSON.stringify(operation),
      body = JSON.parse(payload) as OperationBody;
    const outcome = this.replica.submit({ operationId, body });
    // Impossible already in the state this device knows: the author hears it now, the others never see it.
    if (outcome.status === 'rejected') {
      this.replica.drop(operationId);
      return outcome;
    }
    if (outcome.status === 'applied') applied?.(outcome.writes);
    this.enqueue({ ordinal: this.nextOrdinal++, operationId, scope, payload, body });
    return outcome;
  }
  /** Hands on an edit of another tab, whatever it does here. */
  pass(
    operationId: string,
    body: OperationBody,
    scope: SubmittedOperation['scope'],
    applied: (writes: readonly EntityWrite[]) => void,
  ): void {
    const outcome = this.replica.submit({ operationId, body });
    if (outcome.status === 'applied') applied(outcome.writes);
    this.enqueue({ ordinal: this.nextOrdinal++, operationId, scope, payload: JSON.stringify(body), body });
  }
  private enqueue(entry: OutboxEntry): void {
    this.outbox.push(entry);
    this.saveOutbox();
    for (const observer of this.observers) observer.submitted(entry);
    if (this.status.state === 'live') this.transmit([entry]);
  }
  sendReferences(references: StoredReferences): void {
    for (const observer of this.observers) observer.references(references);
  }
  takeReferences(references: StoredReferences): void {
    this.events.references?.(references);
    this.sendReferences(references);
  }
  sendPresence(state: JsonValue): void {
    if (this.status.state === 'live') this.send?.({ type: 'presence', state });
  }
  manage(message: Extract<CollabClientMessage, { type: 'invite-create' | 'invite-revoke' | 'member-role' }>): void {
    this.send?.(message);
  }
  /** Asks the room to run newer rules; it then turns every connection away with `rules` (Sequencer.raiseRules). */
  raiseRules(rules: number): boolean {
    if (this.status.state !== 'live' || !this.send || rules <= this.rules) return false;
    this.send({ type: 'raise-rules', rules });
    return true;
  }

  receive(message: CollabServerMessage): void {
    if (!this.welcomed && message.type !== 'welcome' && message.type !== 'denied') {
      this.unread.push(message);
      return;
    }
    switch (message.type) {
      case 'welcome': {
        if (this.welcomed) break; // a repeated welcome must not give the same numbers again
        this.welcomed = true;
        this.member = message.member;
        this.events.members?.(message.members);
        this.tellMember();
        this.nextNumber = message.deviceSequence;
        this.catchUp = message.head;
        this.fork = message.fork;
        this.nextLineage = message.lineage;
        this.needsSnapshot =
          this.fork !== null ||
          this.replica.sequence < message.floor ||
          (!this.lineage.length && message.snapshot !== null);
        if (this.needsSnapshot) this.send?.({ type: 'snapshot-get' });
        else this.lineage = message.lineage;
        this.goLive();
        const { unread } = this;
        this.unread = [];
        for (const earlier of unread) this.receive(earlier);
        break;
      }
      case 'operations':
        this.takeOperations(message.operations, message.head);
        break;
      case 'resend':
        this.transmit(
          this.outbox.filter(entry => (this.numbers.get(entry.operationId) ?? Infinity) >= message.deviceSequence),
        );
        break;
      case 'refused': {
        const entry = this.outbox.find(candidate => candidate.operationId === message.operationId);
        if (!entry) break;
        const visible = this.replica.drop(entry.operationId);
        this.outbox = this.outbox.filter(candidate => candidate !== entry);
        this.saveOutbox();
        for (const observer of this.observers) observer.refused(entry, message.code);
        this.events.refused?.(entry, message.code, visible);
        this.foreign.delete(entry.operationId);
        break;
      }
      case 'presence':
        for (const observer of this.observers) observer.presence(message.memberId, message.deviceId, message.state);
        this.events.presence?.(message.memberId, message.deviceId, message.state);
        break;
      case 'members':
        this.member = message.members.find(member => member.memberId === this.member?.memberId) ?? this.member;
        this.tellMember();
        this.events.members?.(message.members);
        break;
      case 'invites':
        this.events.invites?.(message.invites);
        break;
      case 'snapshot':
        this.takeSnapshot(message.chunk);
        break;
      case 'snapshot-wanted':
        this.offerSnapshot();
        break;
      case 'denied':
        this.send = null;
        this.setStatus({ state: 'denied', code: message.code });
        break;
    }
  }

  /** Sends the confirmed state, for members who join later. */
  offerSnapshot(): boolean {
    if (!this.send) return false;
    for (const chunk of this.createSnapshot()) this.send({ type: 'snapshot-put', chunk });
    return true;
  }
  /** The confirmed state in parts. */
  createSnapshot(): SnapshotChunk[] {
    const text = JSON.stringify({
      devices: [...this.devices],
      entities: [...this.replica.confirmedEntities()].map(([key, entity]) => [key, { ...entity, references: [] }]),
    } satisfies SnapshotState);
    const snapshotId = crypto.randomUUID(),
      count = Math.max(1, Math.ceil(text.length / SNAPSHOT_CHUNK_CHARS));
    return Array.from({ length: count }, (_, index) => ({
      snapshotId,
      sequence: this.replica.sequence,
      digest: this.replica.digest(),
      index,
      count,
      data: text.slice(index * SNAPSHOT_CHUNK_CHARS, (index + 1) * SNAPSHOT_CHUNK_CHARS),
    }));
  }
  requestSnapshot(): void {
    this.send?.({ type: 'snapshot-get' });
  }

  private takeSnapshot(chunk: SnapshotChunk): void {
    if (this.snapshot?.id !== chunk.snapshotId) this.snapshot = { id: chunk.snapshotId, chunks: new Map() };
    this.snapshot.chunks.set(chunk.index, chunk);
    if (this.snapshot.chunks.size < chunk.count) return;
    const text = [...this.snapshot.chunks.values()]
      .toSorted((a, b) => a.index - b.index)
      .map(part => part.data)
      .join('');
    this.snapshot = null;
    const { fork } = this;
    if (fork === null && chunk.sequence < this.replica.sequence) return;
    const state = JSON.parse(text) as SnapshotState;
    let { outbox } = this;
    if (fork !== null) {
      // The new order may not know these own operations: they wait for a place again, before newer ones.
      const ids = new Set(outbox.map(entry => entry.operationId));
      const again = this.retained
        .filter(entry => entry.sequence > fork && !ids.has(entry.operationId))
        .map(({ sequence: _sequence, ...entry }) => entry);
      this.retained = this.retained.filter(entry => entry.sequence <= fork);
      outbox = [...again, ...outbox].map((entry, index) => ({ ...entry, ordinal: this.nextOrdinal + index }));
      this.nextOrdinal += outbox.length;
    }
    // The log no longer confirms what the snapshot contains; sending it again would repeat it.
    const last = new Map(state.devices).get(this.deviceId),
      contained = outbox.slice(0, outbox.findIndex(entry => entry.operationId === last) + 1);
    this.outbox = outbox.slice(contained.length);
    this.retain(
      contained.map(entry => ({ ...entry, sequence: chunk.sequence })),
      fork !== null,
    );
    if (fork !== null || contained.length) this.saveOutbox();
    this.fork = null;
    this.needsSnapshot = false;
    this.lineage = this.nextLineage;
    this.devices = new Map(state.devices);
    const { visible, confirmed } = this.replica.reset(new Map(state.entities), chunk.sequence, this.outbox);
    if (this.replica.digest() !== chunk.digest) throw new Error('The shared project snapshot is damaged');
    if (contained.length) this.events.absorbed?.(contained);
    for (const observer of this.observers) observer.reset();
    this.events.reset?.(chunk.sequence, visible, confirmed);
    this.goLive();
    this.send?.({ type: 'fetch', since: chunk.sequence });
  }

  private takeOperations(operations: readonly SequencedOperation[], head: number): void {
    if (this.needsSnapshot) return; // fetched again after it
    for (const operation of operations)
      if (operation.sequence > this.replica.sequence) this.early.set(operation.sequence, operation);
    const ready: SequencedOperation[] = [];
    for (let next = this.replica.sequence + 1; this.early.has(next); next++) {
      ready.push(this.early.get(next)!);
      this.early.delete(next);
    }
    if (ready.length) {
      const places = new Map(ready.map(operation => [operation.operationId, operation.sequence]));
      this.retain(
        this.outbox.flatMap(entry =>
          places.has(entry.operationId) ? [{ ...entry, sequence: places.get(entry.operationId)! }] : [],
        ),
      );
      for (const { author, operationId } of ready) containOperation(this.devices, author.deviceId, operationId);
      const { confirmed, visible } = this.replica.confirm(
        ready.map(operation => ({
          operationId: operation.operationId,
          sequence: operation.sequence,
          acceptedAt: operation.acceptedAt,
          author: operation.author,
          body: readPayload(operation),
        })),
      );
      for (const observer of this.observers) observer.sequenced(ready);
      // The outbox still lists them while the event runs: the host stores the history first, then the shorter outbox.
      this.events.confirmed?.(confirmed, visible);
      const count = this.outbox.length;
      this.outbox = this.outbox.filter(entry => !places.has(entry.operationId));
      if (this.outbox.length !== count) this.saveOutbox();
      for (const id of places.keys()) this.foreign.delete(id);
    }
    this.goLive();
    if (this.early.size && head > this.replica.sequence) this.send?.({ type: 'fetch', since: this.replica.sequence });
  }
  private goLive(): void {
    if (this.catchUp === null || this.needsSnapshot || this.replica.sequence < this.catchUp) return;
    this.catchUp = null;
    this.setStatus({ state: 'live' });
    this.transmit(this.outbox);
  }
  /** Stored before the history that confirms them, so a crash in between cannot lose one. */
  private retain(entries: readonly RetainedOperation[], changed = false): void {
    if (!entries.length && !changed) return;
    const ids = new Set(entries.map(entry => entry.operationId));
    this.retained = [...this.retained.filter(entry => !ids.has(entry.operationId)), ...entries].slice(
      -RETAINED_OPERATIONS,
    );
    this.events.retained?.(this.retained);
  }
  private transmit(entries: readonly OutboxEntry[]): void {
    let batch: SubmittedOperation[] = [],
      chars = 0;
    const flush = () => {
      if (batch.length) this.send?.({ type: 'submit', operations: batch });
      batch = [];
      chars = 0;
    };
    for (const { operationId, scope, payload } of entries) {
      let deviceSequence = this.numbers.get(operationId);
      if (deviceSequence === undefined) {
        deviceSequence = this.nextNumber++;
        this.numbers.set(operationId, deviceSequence);
      }
      const operation: SubmittedOperation = { operationId, deviceSequence, scope, payload };
      if (batch.length && chars + operation.payload.length > SUBMIT_BATCH_CHARS) flush();
      batch.push(operation);
      chars += operation.payload.length;
    }
    flush();
  }
  private tellMember(): void {
    for (const observer of this.observers) observer.member(this.member);
  }
  private saveOutbox(): void {
    this.events.outbox?.(this.outbox, this.nextOrdinal);
  }
  private setStatus(status: CollabClientStatus): void {
    this.status = status;
    this.events.status?.(status);
  }
}

/** Null for a payload no replica may apply: unreadable, or a comment that reaches into the project or into what someone else wrote. */
export function readPayload(operation: SequencedOperation): OperationBody | null {
  try {
    const body = JSON.parse(operation.payload) as OperationBody;
    if (!body || !Array.isArray(body.steps)) return null;
    if (
      operation.scope === 'comment' &&
      !body.steps.every(
        step => typeof step?.entity === 'string' && isCommentKey(step.entity, operation.author.memberId),
      )
    )
      return null;
    return body;
  } catch {
    return null;
  }
}
