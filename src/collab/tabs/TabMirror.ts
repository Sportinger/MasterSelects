import type { JsonValue } from '../../services/project/repository/contracts';
import {
  containOperation,
  readPayload,
  type CollabClientEvents,
  type CollabClientState,
  type OutboxEntry,
  type ProjectClient,
  type RetainedOperation,
} from '../client/CollabClient';
import type { EntityWrite } from '../operations/aggregate';
import type { OperationOutcome } from '../operations/applyOperation';
import { COLLAB_RULES_VERSION, type CollabMember, type OperationBody, type OrderLineage, type SubmittedOperation } from '../protocol';
import { Replica } from '../replica/Replica';
import type { StoredReferences, TabEntry, TabHubMessage, TabMirrorMessage, TabState } from './tabProtocol';

const RETAINED = 2000;
const withBody = (entry: TabEntry): OutboxEntry => ({ ...entry, body: JSON.parse(entry.payload) as OperationBody });
const plain = ({ body: _body, ...entry }: OutboxEntry): TabEntry => entry;

/** The project in a tab that does not write the files. Own edits show at once; the writing tab hands them on. */
export class TabMirror implements ProjectClient {
  readonly replica: Replica;
  deviceId: string;
  member: CollabMember | null;
  private readonly events: CollabClientEvents;
  private send: ((message: TabMirrorMessage) => void) | null = null;
  private lineage: OrderLineage;
  private devices: Map<string, string>;
  /** In the order of the writing tab. */
  private accepted: OutboxEntry[];
  /** Own edits the writing tab has not named yet. */
  private sent: OutboxEntry[] = [];
  private nextOrdinal: number;
  /** The whole state is on its way. */
  private asking = false;
  private readonly mine = new Set<string>();
  private retained: RetainedOperation[] = [];
  private readonly people = new Map<string, string>();
  rules: number;
  constructor(state: TabState, events: CollabClientEvents = {}) {
    this.events = events;
    this.rules = state.rules ?? COLLAB_RULES_VERSION;
    this.deviceId = state.deviceId;
    this.member = state.member;
    this.lineage = state.lineage;
    this.devices = new Map(state.devices);
    this.accepted = state.pending.map(withBody);
    this.nextOrdinal = state.nextOrdinal;
    this.replica = new Replica(new Map(state.entities), state.sequence, this.accepted);
  }
  get pending(): readonly OutboxEntry[] {
    return [...this.accepted, ...this.sent];
  }
  get order(): { lineage: OrderLineage; devices: [string, string][] } {
    return { lineage: this.lineage, devices: [...this.devices] };
  }
  isMine(operationId: string): boolean {
    return this.mine.has(operationId);
  }

  connect(send: (message: TabMirrorMessage) => void): void {
    this.send = send;
  }
  disconnect(): void {
    this.send = null;
  }
  /** Unconfirmed edits of this tab, for a tab that took over writing. */
  ownEntries(): TabEntry[] {
    return this.pending.filter(entry => this.mine.has(entry.operationId)).map(plain);
  }
  submit(
    operationId: string,
    operation: OperationBody,
    scope: SubmittedOperation['scope'] = 'edit',
    applied?: (writes: readonly EntityWrite[]) => void,
  ): OperationOutcome {
    const payload = JSON.stringify(operation),
      entry = withBody({ ordinal: 0, operationId, scope, payload });
    const outcome = this.replica.submit(entry);
    if (outcome.status === 'rejected') {
      this.replica.drop(operationId);
      return outcome;
    }
    if (outcome.status === 'applied') applied?.(outcome.writes);
    this.mine.add(operationId);
    this.sent.push(entry);
    this.send?.({ type: 'submit', entry: plain(entry) });
    return outcome;
  }
  sendReferences(references: StoredReferences): void {
    this.send?.({ type: 'references', references });
  }
  sendPresence(state: JsonValue): void {
    this.send?.({ type: 'presence', state });
  }

  receive(message: TabHubMessage): void {
    switch (message.type) {
      case 'state':
        this.forgetPeople();
        this.takeState(message.state);
        break;
      case 'pending': {
        const { entry } = message;
        this.sent = this.sent.filter(own => own.operationId !== entry.operationId);
        this.accepted.push(withBody(entry));
        this.nextOrdinal = Math.max(this.nextOrdinal, entry.ordinal + 1);
        const visible = this.replica.arrange(this.pending);
        this.events.changed?.(visible);
        break;
      }
      case 'operations': {
        const operations = message.operations.filter(operation => operation.sequence > this.replica.sequence);
        // Something was lost on the way. Going on would leave this tab wrong for good, so it asks for the whole state.
        if (operations.length && operations[0]!.sequence !== this.replica.sequence + 1) {
          if (!this.asking) {
            this.asking = true;
            this.send?.({ type: 'join', entries: this.ownEntries() });
          }
          break;
        }
        this.lineage = message.lineage;
        if (!operations.length) break;
        const places = new Map(operations.map(operation => [operation.operationId, operation.sequence]));
        for (const entry of this.accepted)
          if (places.has(entry.operationId)) this.retained.push({ ...entry, sequence: places.get(entry.operationId)! });
        this.retained = this.retained.slice(-RETAINED);
        for (const { author, operationId } of operations) containOperation(this.devices, author.deviceId, operationId);
        const { confirmed, visible } = this.replica.confirm(
          operations.map(operation => ({
            operationId: operation.operationId,
            sequence: operation.sequence,
            acceptedAt: operation.acceptedAt,
            author: operation.author,
            body: readPayload(operation),
          })),
        );
        this.events.confirmed?.(confirmed, visible);
        this.accepted = this.accepted.filter(entry => !places.has(entry.operationId));
        for (const id of places.keys()) this.mine.delete(id);
        break;
      }
      case 'refused': {
        const entry = this.pending.find(candidate => candidate.operationId === message.operationId);
        if (!entry) break;
        const visible = this.replica.drop(entry.operationId);
        this.accepted = this.accepted.filter(candidate => candidate !== entry);
        this.sent = this.sent.filter(candidate => candidate !== entry);
        this.events.refused?.(entry, message.code, visible);
        this.mine.delete(entry.operationId);
        break;
      }
      case 'references':
        this.events.references?.(message.references);
        break;
      case 'member':
        this.member = message.member;
        break;
      case 'presence':
        if (message.state === null) this.people.delete(message.id);
        else this.people.set(message.id, message.memberId);
        this.events.presence?.(message.memberId, message.id, message.state);
        break;
    }
  }
  /** The writing tab changed. The new one names who is here. */
  forgetPeople(): void {
    for (const [id, memberId] of this.people) this.events.presence?.(memberId, id, null);
    this.people.clear();
  }
  /** Everything a client needs to go on when this tab becomes the writing one. */
  handover(): CollabClientState & { retained: RetainedOperation[] } {
    const sent = this.sent.map((entry, index) => ({ ...entry, ordinal: this.nextOrdinal + index }));
    return {
      rules: this.rules,
      lineage: this.lineage,
      devices: [...this.devices],
      retained: this.retained,
      sequence: this.replica.sequence,
      entities: this.replica.confirmedEntities(),
      outbox: [...this.accepted, ...sent],
      nextOrdinal: this.nextOrdinal + sent.length,
    };
  }
  private takeState(state: TabState): void {
    this.asking = false;
    const known = new Set([...state.known, ...state.pending.map(entry => entry.operationId)]);
    this.rules = state.rules ?? COLLAB_RULES_VERSION;
    this.deviceId = state.deviceId;
    this.member = state.member;
    this.lineage = state.lineage;
    this.devices = new Map(state.devices);
    this.nextOrdinal = state.nextOrdinal;
    const own = [...this.accepted.filter(entry => this.mine.has(entry.operationId)), ...this.sent];
    this.accepted = state.pending.map(withBody);
    this.sent = own.filter(entry => !known.has(entry.operationId));
    const { visible, confirmed } = this.replica.reset(new Map(state.entities), state.sequence, this.pending);
    this.events.reset?.(state.sequence, visible, confirmed);
    for (const entry of this.sent) this.send?.({ type: 'submit', entry: plain(entry) });
  }
}
