import type { EntityDTO, EntityKey, JsonValue } from '../../services/project/repository/contracts';
import { COLLAB_PROTOCOL_VERSION, COLLAB_RULES_VERSION, type CollabClientMessage, type CollabInvite, type CollabMember, type CollabServerMessage, type OperationBody, type SequencedOperation, type SnapshotChunk, type SubmitRefusal, type SubmittedOperation } from '../protocol';
import type { EntityWrite } from '../operations/aggregate';
import type { OperationOutcome } from '../operations/applyOperation';
import { Replica, type ConfirmedOperation } from '../replica/Replica';

/** Comment operations may only touch objects under this prefix; every replica checks it. */
export const COMMENT_ENTITY_PREFIX = 'comments/';
const SNAPSHOT_CHUNK_CHARS = 256 * 1024;
const SUBMIT_BATCH_CHARS = 512 * 1024;

/** The own unconfirmed operations. They survive a reload, so nothing typed offline is lost. */
export interface OutboxEntry extends SubmittedOperation { body: OperationBody }
export interface CollabClientState { sequence: number; entities: ReadonlyMap<EntityKey, EntityDTO>; outbox: readonly OutboxEntry[]; nextDeviceSequence: number }
export interface CollabClientEvents {
  /** Confirmed operations in shared order, and the net change of what is shown (empty for own edits). */
  confirmed?(operations: readonly ConfirmedOperation[], visible: readonly EntityWrite[]): void;
  /** The own edit was not allowed (role, size) and is taken back. */
  refused?(entry: OutboxEntry, code: SubmitRefusal, visible: readonly EntityWrite[]): void;
  /** The confirmed state was replaced by a snapshot. */
  reset?(sequence: number, visible: readonly EntityWrite[]): void;
  outbox?(entries: readonly OutboxEntry[], nextDeviceSequence: number): void;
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
  private nextDeviceSequence: number;
  private send: ((message: CollabClientMessage) => void) | null = null;
  /** Operations that arrived ahead of one still missing. */
  private readonly early = new Map<number, SequencedOperation>();
  private snapshot: { id: string; chunks: Map<number, SnapshotChunk> } | null = null;
  private status: CollabClientStatus = { state: 'offline' };
  constructor(deviceId: string, state: CollabClientState, events: CollabClientEvents = {}) {
    this.deviceId = deviceId; this.events = events; this.outbox = [...state.outbox]; this.nextDeviceSequence = state.nextDeviceSequence;
    this.replica = new Replica(state.entities, state.sequence, state.outbox);
  }
  get pending(): readonly OutboxEntry[] { return this.outbox; }
  getStatus(): CollabClientStatus { return this.status; }

  connect(send: (message: CollabClientMessage) => void): void {
    this.send = send; this.early.clear(); this.snapshot = null; this.setStatus({ state: 'joining' });
    send({ type: 'hello', protocol: COLLAB_PROTOCOL_VERSION, rules: COLLAB_RULES_VERSION, deviceId: this.deviceId, since: this.replica.sequence });
  }
  disconnect(): void { this.send = null; if (this.status.state !== 'denied') this.setStatus({ state: 'offline' }); }

  /** Applies an own edit at once and hands it to the sequencer, now or after the next connection. */
  submit(operationId: string, operation: OperationBody, scope: SubmittedOperation['scope'] = 'edit'): OperationOutcome {
    // Apply exactly what the others will read, not a value JSON would change on the way.
    const payload = JSON.stringify(operation), body = JSON.parse(payload) as OperationBody;
    const outcome = this.replica.submit({ operationId, body });
    const entry: OutboxEntry = { operationId, deviceSequence: this.nextDeviceSequence++, scope, payload, body };
    this.outbox.push(entry); this.saveOutbox();
    if (this.status.state === 'live') this.transmit([entry]);
    return outcome;
  }
  sendPresence(state: JsonValue): void { if (this.status.state === 'live') this.send?.({ type: 'presence', state }); }
  manage(message: Extract<CollabClientMessage, { type: 'invite-create' | 'invite-revoke' | 'member-role' }>): void { this.send?.(message); }

  receive(message: CollabServerMessage): void {
    switch (message.type) {
      case 'welcome':
        this.member = message.member; this.events.members?.(message.members); this.setStatus({ state: 'live' });
        if (this.replica.sequence < message.floor) this.send?.({ type: 'snapshot-get' });
        // The sequencer may have taken operations whose confirmation got lost; those arrive with the log.
        this.transmit(this.outbox.filter(entry => entry.deviceSequence >= message.deviceSequence));
        break;
      case 'operations': this.takeOperations(message.operations, message.head); break;
      case 'resend': this.transmit(this.outbox.filter(entry => entry.deviceSequence >= message.deviceSequence)); break;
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

  /** Sends the confirmed state, for members who join later. Only possible while nothing is unconfirmed. */
  offerSnapshot(): boolean {
    if (!this.send || this.replica.pendingCount) return false;
    const text = JSON.stringify([...this.replica.entities].map(([key, entity]) => [key, { ...entity, references: [] }]));
    const snapshotId = crypto.randomUUID(), count = Math.max(1, Math.ceil(text.length / SNAPSHOT_CHUNK_CHARS));
    for (let index = 0; index < count; index++) this.send({ type: 'snapshot-put', chunk: { snapshotId, sequence: this.replica.sequence, digest: this.replica.digest(), index, count,
      data: text.slice(index * SNAPSHOT_CHUNK_CHARS, (index + 1) * SNAPSHOT_CHUNK_CHARS) } });
    return true;
  }
  requestSnapshot(): void { this.send?.({ type: 'snapshot-get' }); }

  private takeSnapshot(chunk: SnapshotChunk): void {
    if (this.snapshot?.id !== chunk.snapshotId) this.snapshot = { id: chunk.snapshotId, chunks: new Map() };
    this.snapshot.chunks.set(chunk.index, chunk);
    if (this.snapshot.chunks.size < chunk.count) return;
    const text = [...this.snapshot.chunks.values()].toSorted((a, b) => a.index - b.index).map(part => part.data).join('');
    this.snapshot = null;
    if (chunk.sequence < this.replica.sequence) return;
    const visible = this.replica.reset(new Map(JSON.parse(text) as [EntityKey, EntityDTO][]), chunk.sequence);
    if (this.replica.digest() !== chunk.digest) throw new Error('The shared project snapshot is damaged');
    this.events.reset?.(chunk.sequence, visible);
    this.send?.({ type: 'fetch', since: chunk.sequence });
  }

  private takeOperations(operations: readonly SequencedOperation[], head: number): void {
    for (const operation of operations) if (operation.sequence > this.replica.sequence) this.early.set(operation.sequence, operation);
    const ready: SequencedOperation[] = [];
    for (let next = this.replica.sequence + 1; this.early.has(next); next++) { ready.push(this.early.get(next)!); this.early.delete(next); }
    if (ready.length) {
      const { confirmed, visible } = this.replica.confirm(ready.map(operation => ({ operationId: operation.operationId, sequence: operation.sequence,
        acceptedAt: operation.acceptedAt, author: operation.author, body: readPayload(operation) })));
      const done = new Set(ready.map(operation => operation.operationId)), count = this.outbox.length;
      this.outbox = this.outbox.filter(entry => !done.has(entry.operationId));
      this.events.confirmed?.(confirmed, visible);
      if (this.outbox.length !== count) this.saveOutbox();
    }
    if (this.early.size && head > this.replica.sequence) this.send?.({ type: 'fetch', since: this.replica.sequence });
  }
  private transmit(entries: readonly OutboxEntry[]): void {
    let batch: SubmittedOperation[] = [], chars = 0;
    const flush = () => { if (batch.length) this.send?.({ type: 'submit', operations: batch }); batch = []; chars = 0; };
    for (const { body: _body, ...operation } of entries) {
      if (batch.length && chars + operation.payload.length > SUBMIT_BATCH_CHARS) flush();
      batch.push(operation); chars += operation.payload.length;
    }
    flush();
  }
  private saveOutbox(): void { this.events.outbox?.(this.outbox, this.nextDeviceSequence); }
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
