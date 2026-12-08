import type { EntityDTO, EntityKey, JsonValue } from '../../services/project/repository/contracts';
import { COLLAB_PROTOCOL_VERSION, COLLAB_RULES_VERSION, type CollabClientMessage, type CollabInvite, type CollabMember, type CollabServerMessage, type OperationBody, type SequencedOperation, type SnapshotChunk, type SubmitRefusal, type SubmittedOperation } from '../protocol';
import type { EntityWrite } from '../operations/aggregate';
import type { OperationOutcome } from '../operations/applyOperation';
import { Replica, type ConfirmedOperation } from '../replica/Replica';

/** Comment operations may only touch objects under this prefix; every replica checks it. */
export const COMMENT_ENTITY_PREFIX = 'comments/';
const SNAPSHOT_CHUNK_CHARS = 256 * 1024;
const SUBMIT_BATCH_CHARS = 512 * 1024;

/**
 * One own unconfirmed operation. The outbox survives a reload, so nothing typed offline is lost. `ordinal` counts
 * this device's operations; numbers for the sequencer are given per connection, so a crash cannot reuse one.
 */
export interface OutboxEntry { ordinal: number; operationId: string; scope: SubmittedOperation['scope']; payload: string; body: OperationBody }
/** An own operation with its place in the order, kept for the case that another device takes over an earlier state. */
export interface RetainedOperation extends OutboxEntry { sequence: number }
const RETAINED_OPERATIONS = 2000;
export interface CollabClientState { term?: number; retained?: readonly RetainedOperation[]; sequence: number; entities: ReadonlyMap<EntityKey, EntityDTO>; outbox: readonly OutboxEntry[]; nextOrdinal: number }
export interface CollabClientEvents {
  /** Confirmed operations in shared order, and the net change of what is shown (empty for own edits). */
  confirmed?(operations: readonly ConfirmedOperation[], visible: readonly EntityWrite[]): void;
  /** The own edit was not allowed (role, size) and is taken back. */
  refused?(entry: OutboxEntry, code: SubmitRefusal, visible: readonly EntityWrite[]): void;
  /** The confirmed state was replaced by a snapshot; `confirmed` is its difference to the previous one. */
  reset?(sequence: number, visible: readonly EntityWrite[], confirmed: readonly EntityWrite[]): void;
  /** Own operations a snapshot already contained; `visible` is what changes once they no longer lie on top. */
  /** The order continues elsewhere; stored before anything that follows. */
  term?(term: number): void;
  retained?(entries: readonly RetainedOperation[]): void;
  absorbed?(entries: readonly OutboxEntry[], visible: readonly EntityWrite[]): void;
  outbox?(entries: readonly OutboxEntry[], nextOrdinal: number): void;
  status?(status: CollabClientStatus): void;
  presence?(memberId: string, deviceId: string, state: JsonValue | null): void;
  members?(members: readonly CollabMember[]): void;
  invites?(invites: readonly Omit<CollabInvite, 'secretHash'>[]): void;
}
export type CollabClientStatus = { state: 'offline' | 'joining' | 'live' } | { state: 'denied'; code: Extract<CollabServerMessage, { type: 'denied' }>['code'] };

/** One device in a shared project. Knows no transport: the host hands messages in and out. */
export class CollabClient {
  readonly deviceId: string;
  readonly replica: Replica;
  member: CollabMember | null = null;
  private readonly events: CollabClientEvents;
  private outbox: OutboxEntry[];
  private nextOrdinal: number;
  private currentTerm: number;
  private retained: RetainedOperation[];
  /** Where the new order left the history this device knows, until its snapshot arrived. */
  private fork: number | null = null;
  /** Numbers given on this connection, by operation id. */
  private readonly numbers = new Map<string, number>();
  private nextNumber = 0;
  private welcomed = false;
  /** Confirmed position to reach before own operations are sent: until then some may already be in the log. */
  private catchUp: number | null = null;
  private lastOperation: string | null = null;
  private jumped = false;
  /** This connection changed the order; its outbox holds only operations the new order does not know. */
  private forked = false;
  private send: ((message: CollabClientMessage) => void) | null = null;
  /** Operations that arrived ahead of one still missing. */
  private readonly early = new Map<number, SequencedOperation>();
  private nextTerm = 0;
  private snapshot: { id: string; chunks: Map<number, SnapshotChunk> } | null = null;
  private status: CollabClientStatus = { state: 'offline' };
  constructor(deviceId: string, state: CollabClientState, events: CollabClientEvents = {}) {
    this.deviceId = deviceId; this.events = events; this.outbox = [...state.outbox]; this.nextOrdinal = state.nextOrdinal; this.currentTerm = state.term ?? 0; this.retained = [...state.retained ?? []];
    this.replica = new Replica(state.entities, state.sequence, state.outbox);
  }
  get pending(): readonly OutboxEntry[] { return this.outbox; }
  get term(): number { return this.currentTerm; }
  getStatus(): CollabClientStatus { return this.status; }

  connect(send: (message: CollabClientMessage) => void): void {
    this.send = send; this.early.clear(); this.snapshot = null; this.numbers.clear(); this.welcomed = false; this.jumped = false; this.forked = false; this.fork = null; this.catchUp = null; this.setStatus({ state: 'joining' });
    send({ type: 'hello', protocol: COLLAB_PROTOCOL_VERSION, rules: COLLAB_RULES_VERSION, deviceId: this.deviceId, since: this.replica.sequence, term: this.currentTerm });
  }
  disconnect(): void { this.send = null; if (this.status.state !== 'denied') this.setStatus({ state: 'offline' }); }

  /** Applies an own edit at once and hands it to the sequencer, now or after the next connection. */
  submit(operationId: string, operation: OperationBody, scope: SubmittedOperation['scope'] = 'edit'): OperationOutcome {
    // Apply exactly what the others will read, not a value JSON would change on the way.
    const payload = JSON.stringify(operation), body = JSON.parse(payload) as OperationBody;
    const outcome = this.replica.submit({ operationId, body });
    // Impossible already in the state this device knows: the author hears it now, the others never see it.
    if (outcome.status === 'rejected') { this.replica.drop(operationId); return outcome; }
    const entry: OutboxEntry = { ordinal: this.nextOrdinal++, operationId, scope, payload, body };
    this.outbox.push(entry); this.saveOutbox();
    if (this.status.state === 'live') this.transmit([entry]);
    return outcome;
  }
  sendPresence(state: JsonValue): void { if (this.status.state === 'live') this.send?.({ type: 'presence', state }); }
  manage(message: Extract<CollabClientMessage, { type: 'invite-create' | 'invite-revoke' | 'member-role' }>): void { this.send?.(message); }

  receive(message: CollabServerMessage): void {
    switch (message.type) {
      case 'welcome':
        if (this.welcomed) break; // a repeated welcome must not give the same numbers again
        this.welcomed = true;
        this.member = message.member; this.events.members?.(message.members);
        this.nextNumber = message.deviceSequence; this.catchUp = message.head; this.lastOperation = message.lastOperation;
        this.fork = message.fork;
        if (this.fork === null && message.term !== this.currentTerm) this.setTerm(message.term);
        this.nextTerm = message.term;
        if (this.fork !== null || this.replica.sequence < message.floor) this.send?.({ type: 'snapshot-get' });
        this.goLive(); break;
      case 'operations': this.takeOperations(message.operations, message.head); break;
      case 'resend': this.transmit(this.outbox.filter(entry => (this.numbers.get(entry.operationId) ?? Infinity) >= message.deviceSequence)); break;
      case 'refused': {
        const entry = this.outbox.find(candidate => candidate.operationId === message.operationId);
        if (!entry) break;
        const visible = this.replica.drop(entry.operationId);
        this.outbox = this.outbox.filter(candidate => candidate !== entry); this.saveOutbox();
        this.events.refused?.(entry, message.code, visible); break;
      }
      case 'presence': this.events.presence?.(message.memberId, message.deviceId, message.state); break;
      case 'members':
        this.member = message.members.find(member => member.memberId === this.member?.memberId) ?? this.member;
        this.events.members?.(message.members); break;
      case 'invites': this.events.invites?.(message.invites); break;
      case 'snapshot': this.takeSnapshot(message.chunk); break;
      case 'snapshot-wanted': this.offerSnapshot(); break;
      case 'denied': this.send = null; this.setStatus({ state: 'denied', code: message.code }); break;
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
    const text = JSON.stringify([...this.replica.confirmedEntities()].map(([key, entity]) => [key, { ...entity, references: [] }]));
    const snapshotId = crypto.randomUUID(), count = Math.max(1, Math.ceil(text.length / SNAPSHOT_CHUNK_CHARS));
    return Array.from({ length: count }, (_, index) => ({ snapshotId, sequence: this.replica.sequence, digest: this.replica.digest(), index, count,
      data: text.slice(index * SNAPSHOT_CHUNK_CHARS, (index + 1) * SNAPSHOT_CHUNK_CHARS) }));
  }
  requestSnapshot(): void { this.send?.({ type: 'snapshot-get' }); }

  private takeSnapshot(chunk: SnapshotChunk): void {
    if (this.snapshot?.id !== chunk.snapshotId) this.snapshot = { id: chunk.snapshotId, chunks: new Map() };
    this.snapshot.chunks.set(chunk.index, chunk);
    if (this.snapshot.chunks.size < chunk.count) return;
    const text = [...this.snapshot.chunks.values()].toSorted((a, b) => a.index - b.index).map(part => part.data).join('');
    this.snapshot = null;
    const { fork } = this;
    if (fork === null && chunk.sequence < this.replica.sequence) return;
    if (fork !== null) {
      // The new order does not know these own operations: they wait for a place again, before newer ones.
      const again = this.retained.filter(entry => entry.sequence > fork);
      this.retained = this.retained.filter(entry => entry.sequence <= fork);
      const ids = new Set(this.outbox.map(entry => entry.operationId));
      this.outbox = [...again.filter(entry => !ids.has(entry.operationId)).map(({ sequence: _sequence, ...entry }) => entry), ...this.outbox]
        .map((entry, index) => ({ ...entry, ordinal: this.nextOrdinal + index }));
      this.nextOrdinal += this.outbox.length;
      this.fork = null; this.forked = true; this.setTerm(this.nextTerm);
    }
    const { visible, confirmed } = this.replica.reset(new Map(JSON.parse(text) as [EntityKey, EntityDTO][]), chunk.sequence, this.outbox);
    if (fork !== null) { this.saveOutbox(); this.events.retained?.(this.retained); }
    if (this.replica.digest() !== chunk.digest) throw new Error('The shared project snapshot is damaged');
    this.jumped = true; this.events.reset?.(chunk.sequence, visible, confirmed); this.goLive();
    this.send?.({ type: 'fetch', since: chunk.sequence });
  }

  private setTerm(term: number): void { this.currentTerm = term; this.events.term?.(term); }
  private takeOperations(operations: readonly SequencedOperation[], head: number): void {
    if (this.fork !== null) return; // numbers of another order
    for (const operation of operations) if (operation.sequence > this.replica.sequence) this.early.set(operation.sequence, operation);
    const ready: SequencedOperation[] = [];
    for (let next = this.replica.sequence + 1; this.early.has(next); next++) { ready.push(this.early.get(next)!); this.early.delete(next); }
    if (ready.length) {
      const { confirmed, visible } = this.replica.confirm(ready.map(operation => ({ operationId: operation.operationId, sequence: operation.sequence,
        acceptedAt: operation.acceptedAt, author: operation.author, body: readPayload(operation) })));
      // The outbox still lists them while the event runs: the host stores the history first, then the shorter outbox.
      this.events.confirmed?.(confirmed, visible);
      const done = new Set(ready.map(operation => operation.operationId)), count = this.outbox.length, own = this.outbox.filter(entry => done.has(entry.operationId));
      this.outbox = this.outbox.filter(entry => !done.has(entry.operationId));
      if (this.outbox.length !== count) {
        const places = new Map(ready.map(operation => [operation.operationId, operation.sequence]));
        this.retained = [...this.retained, ...own.map(entry => ({ ...entry, sequence: places.get(entry.operationId)! }))].slice(-RETAINED_OPERATIONS);
        this.saveOutbox(); this.events.retained?.(this.retained);
      }
    }
    this.goLive();
    if (this.early.size && head > this.replica.sequence) this.send?.({ type: 'fetch', since: this.replica.sequence });
  }
  private goLive(): void {
    if (this.catchUp === null || this.fork !== null || this.replica.sequence < this.catchUp) return;
    this.catchUp = null; this.dropAbsorbed(); this.setStatus({ state: 'live' }); this.transmit(this.outbox);
  }
  /** After a jump by snapshot the log no longer confirms what the snapshot contains; sending it again would repeat it. */
  private dropAbsorbed(): void {
    const index = this.jumped && this.lastOperation && !this.forked ? this.outbox.findIndex(entry => entry.operationId === this.lastOperation) : -1;
    if (index < 0) return;
    const entries = this.outbox.slice(0, index + 1), visible = entries.flatMap(entry => this.replica.drop(entry.operationId));
    this.outbox = this.outbox.slice(index + 1); this.saveOutbox(); this.events.absorbed?.(entries, visible);
  }
  private transmit(entries: readonly OutboxEntry[]): void {
    let batch: SubmittedOperation[] = [], chars = 0;
    const flush = () => { if (batch.length) this.send?.({ type: 'submit', operations: batch }); batch = []; chars = 0; };
    for (const { operationId, scope, payload } of entries) {
      let deviceSequence = this.numbers.get(operationId);
      if (deviceSequence === undefined) { deviceSequence = this.nextNumber++; this.numbers.set(operationId, deviceSequence); }
      const operation: SubmittedOperation = { operationId, deviceSequence, scope, payload };
      if (batch.length && chars + operation.payload.length > SUBMIT_BATCH_CHARS) flush();
      batch.push(operation); chars += operation.payload.length;
    }
    flush();
  }
  private saveOutbox(): void { this.events.outbox?.(this.outbox, this.nextOrdinal); }
  private setStatus(status: CollabClientStatus): void { this.status = status; this.events.status?.(status); }
}

/** Null for a payload no replica may apply: unreadable, or a comment that reaches into the project. */
function readPayload(operation: SequencedOperation): OperationBody | null {
  try {
    const body = JSON.parse(operation.payload) as OperationBody;
    if (!body || !Array.isArray(body.steps)) return null;
    if (operation.scope === 'comment' && !body.steps.every(step => typeof step?.entity === 'string' && step.entity.startsWith(COMMENT_ENTITY_PREFIX))) return null;
    return body;
  } catch { return null; }
}
