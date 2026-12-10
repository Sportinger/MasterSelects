import {
  COLLAB_PROTOCOL_VERSION,
  COLLAB_SUPPORTED_RULES,
  commonPosition,
  type OrderLineage,
  type CollabClientMessage,
  type CollabInvite,
  type CollabMember,
  type CollabRole,
  type CollabServerMessage,
  type SequencedOperation,
  type SnapshotChunk,
  type SubmitRefusal,
  type SubmittedOperation,
} from '../protocol';
import { ROLE_RANK } from '../room/roomProtocol';

/** Parts of a state sent before a paced sequencer lets the connection drain. */
const SNAPSHOT_PARTS_AT_ONCE = 4;
export const SEQUENCER_LIMITS = {
  payloadChars: 8 * 1024 * 1024,
  batchChars: 512 * 1024,
  snapshotEvery: 2000,
  keepBehindSnapshot: 10_000,
  presenceChars: 32 * 1024,
} as const;

export interface RoomState {
  rules: number;
  lineage: OrderLineage;
  head: number;
  floor: number;
  snapshot: { snapshotId: string; sequence: number } | null;
}
export interface DeviceState {
  memberId: string;
  lastSequence: number;
}
/** Durable room data. Writes of one `transact` call are stored together or not at all. */
export interface SequencerStore {
  transact<T>(action: () => T): T;
  room(): RoomState | null;
  saveRoom(room: RoomState): void;
  device(deviceId: string): DeviceState | null;
  saveDevice(deviceId: string, device: DeviceState): void;
  append(operation: SequencedOperation): void;
  /** Operations after `since` in order, at least one if any, up to about `maxChars` of payload. */
  operations(since: number, maxChars: number): SequencedOperation[];
  dropThrough(sequence: number): void;
  members(): CollabMember[];
  saveMember(member: CollabMember): void;
  removeMember(memberId: string): void;
  invites(): CollabInvite[];
  saveInvite(invite: CollabInvite): void;
  removeInvite(inviteId: string): void;
  saveSnapshotChunk(chunk: SnapshotChunk): void;
  snapshotChunk(snapshotId: string, index: number): SnapshotChunk | null;
  snapshotChunkCount(snapshotId: string): number;
  dropSnapshotsExcept(snapshotIds: readonly string[]): void;
}
export interface SequencerConnection {
  send(message: CollabServerMessage): void;
  close(reason: string): void;
}
interface Session {
  connection: SequencerConnection;
  memberId: string;
  deviceId: string | null;
}

const isRole = (value: unknown): value is CollabRole => typeof value === 'string' && Object.hasOwn(ROLE_RANK, value);

/**
 * Puts the operations of one room into one order and enforces membership and roles. It never reads an
 * operation's payload, so the same code serves the cloud, a computer in the local network and encrypted rooms;
 * the project rules are checked by every replica alike.
 */
export class Sequencer {
  private readonly sessions = new Map<SequencerConnection, Session>();
  private readonly store: SequencerStore;
  private readonly now: () => number;
  /**
   * `pace` lets a server send a large state a few parts at a time, so it never holds the whole state in its send
   * buffers (the cloud room has 128 MB). Without it the parts go out at once.
   */
  private readonly pace: ((next: () => void) => void) | undefined;
  /** True while the room takes nothing new: every operation is refused with `locked`, no snapshot is stored. */
  private readonly locked: () => boolean;
  constructor(store: SequencerStore, now: () => number = Date.now, pace?: (next: () => void) => void, locked: () => boolean = () => false) {
    this.store = store;
    this.now = now;
    this.pace = pace;
    this.locked = locked;
  }

  /** Creates the room once; its creator manages it. */
  create(owner: Omit<CollabMember, 'role'>, rules: number): boolean {
    return this.store.transact(() => {
      if (this.store.room()) return false;
      this.store.saveRoom({
        rules,
        lineage: [{ term: crypto.randomUUID(), at: 0 }],
        head: 0,
        floor: 0,
        snapshot: null,
      });
      this.store.saveMember({ ...owner, role: 'manage' });
      return true;
    });
  }
  /**
   * Continues an order that ran elsewhere (the sharing device left, or the room moves to or from the cloud) from
   * the state of one device, which is all it needs. Whoever had confirmed more than that puts the own part on top again.
   */
  takeOver(
    rules: number,
    lineage: OrderLineage,
    members: readonly CollabMember[],
    snapshot: readonly SnapshotChunk[],
  ): void {
    const first = snapshot[0];
    if (!first || snapshot.length !== first.count)
      throw new Error('Taking over a shared project needs its complete state');
    // Parts first; the switch to them is one transaction in `adoptSnapshot`. Parts left from a failed attempt are
    // dropped with the next snapshot.
    for (const chunk of snapshot) this.store.saveSnapshotChunk(chunk);
    if (!this.adoptSnapshot(rules, lineage, members, first))
      throw new Error('Taking over a shared project needs its complete state');
  }
  /**
   * One part of a state this sequencer will take over, stored right away so a large project never sits in memory
   * as a whole. It counts only once `adoptSnapshot` finds all parts.
   */
  storeIncomingChunk(chunk: SnapshotChunk): void {
    this.store.saveSnapshotChunk(chunk);
  }
  /** Takes over a state whose parts are all stored (`storeIncomingChunk`). False when parts are missing. */
  adoptSnapshot(
    rules: number,
    lineage: OrderLineage,
    members: readonly CollabMember[],
    { snapshotId, sequence, count }: Pick<SnapshotChunk, 'snapshotId' | 'sequence' | 'count'>,
  ): boolean {
    if (this.store.snapshotChunkCount(snapshotId) !== count) return false;
    this.store.transact(() => {
      for (const member of members) this.store.saveMember(member);
      this.store.dropSnapshotsExcept([snapshotId]);
      this.store.dropThrough(Number.MAX_SAFE_INTEGER);
      this.store.saveRoom({
        rules,
        lineage: [...lineage, { term: crypto.randomUUID(), at: sequence }],
        head: sequence,
        floor: sequence,
        snapshot: { snapshotId, sequence },
      });
    });
    return true;
  }
  /**
   * Drops the project content this room keeps (snapshots and operations); members, invitations and the order's
   * numbers stay, so the room goes on as a room between devices and can take a state again later.
   */
  discardContent(): void {
    this.store.transact(() => {
      const room = this.store.room();
      this.store.dropSnapshotsExcept([]);
      this.store.dropThrough(Number.MAX_SAFE_INTEGER);
      if (room) this.store.saveRoom({ ...room, floor: room.head, snapshot: null });
    });
  }
  members(): CollabMember[] {
    return this.store.members();
  }
  /** Replaces the member list by the one the room directory keeps. */
  syncMembers(members: readonly CollabMember[]): void {
    const kept = new Set(members.map(member => member.memberId));
    this.store.transact(() => {
      for (const member of this.store.members())
        if (!kept.has(member.memberId)) this.store.removeMember(member.memberId);
      for (const member of members) this.store.saveMember(member);
    });
    this.announceMembers();
    for (const session of [...this.sessions.values()])
      if (!kept.has(session.memberId)) this.deny(session, 'membership');
  }
  member(memberId: string): CollabMember | null {
    return this.store.members().find(member => member.memberId === memberId) ?? null;
  }

  /** Adds `identity` through an invitation. An existing member keeps a higher role. `guestsEdit`: a guest may get up to the edit role. */
  redeem(identity: Omit<CollabMember, 'role'>, secretHash: string, guestsEdit = false): CollabMember | null {
    const member = this.store.transact(() => {
      const invite = this.store.invites().find(candidate => candidate.secretHash === secretHash);
      if (!invite || invite.expiresAt <= this.now() || invite.usesLeft < 1) return null;
      if (identity.guest && !guestsEdit && ROLE_RANK[invite.role] > ROLE_RANK.comment) return null;
      const role = identity.guest && invite.role === 'manage' ? 'edit' : invite.role; // managing needs an account
      const existing = this.member(identity.memberId);
      if (existing && ROLE_RANK[existing.role] >= ROLE_RANK[role]) return existing;
      const joined: CollabMember = { ...identity, role };
      this.store.saveMember(joined);
      if (invite.usesLeft === 1) this.store.removeInvite(invite.inviteId);
      else this.store.saveInvite({ ...invite, usesLeft: invite.usesLeft - 1 });
      return joined;
    });
    if (member) this.announceMembers();
    return member;
  }

  /** `memberId` must already be authenticated by the host. */
  connect(connection: SequencerConnection, memberId: string, deviceId: string | null = null): void {
    this.sessions.set(connection, { connection, memberId, deviceId });
  }
  disconnect(connection: SequencerConnection): void {
    const session = this.sessions.get(connection);
    if (!this.sessions.delete(connection) || !session?.deviceId) return;
    if ([...this.sessions.values()].some(other => other.deviceId === session.deviceId)) return;
    this.broadcast({ type: 'presence', memberId: session.memberId, deviceId: session.deviceId, state: null });
  }

  receive(connection: SequencerConnection, message: CollabClientMessage): void {
    const session = this.sessions.get(connection),
      room = this.store.room();
    if (!session) return;
    const member = this.member(session.memberId);
    if (!room || !member) {
      this.deny(session, 'membership');
      return;
    }
    if (message.type === 'hello') {
      this.hello(session, member, room, message);
      return;
    }
    if (!session.deviceId) {
      this.deny(session, 'device');
      return;
    }
    switch (message.type) {
      case 'submit':
        this.submit(session, session.deviceId, member, message.operations);
        break;
      case 'fetch':
        this.sendOperations(session, message.since);
        break;
      case 'presence':
        if (JSON.stringify(message.state).length <= SEQUENCER_LIMITS.presenceChars)
          this.broadcast(
            { type: 'presence', memberId: member.memberId, deviceId: session.deviceId, state: message.state },
            session,
          );
        break;
      case 'snapshot-put':
        if (ROLE_RANK[member.role] >= ROLE_RANK.edit && !this.locked()) this.putSnapshot(room, message.chunk);
        break;
      case 'snapshot-get':
        this.sendSnapshot(session, room);
        break;
      case 'raise-rules':
        if (ROLE_RANK[member.role] >= ROLE_RANK.edit && !this.locked()) this.raiseRules(room, message.rules);
        break;
      default:
        if (member.role === 'manage') {
          this.manage(message);
          this.sendInvites(session);
        }
    }
  }

  private hello(
    session: Session,
    member: CollabMember,
    room: RoomState,
    message: Extract<CollabClientMessage, { type: 'hello' }>,
  ): void {
    if (message.protocol !== COLLAB_PROTOCOL_VERSION) {
      this.deny(session, 'protocol');
      return;
    }
    if (message.rules !== room.rules) {
      this.deny(session, 'rules');
      return;
    }
    const device = this.store.device(message.deviceId);
    if (device && device.memberId !== member.memberId && this.member(device.memberId)) {
      this.deny(session, 'device');
      return;
    }
    // Its earlier member is gone, for example a guest who signed in: the numbering goes on.
    if (device?.memberId !== member.memberId)
      this.store.saveDevice(message.deviceId, { memberId: member.memberId, lastSequence: device?.lastSequence ?? 0 });
    // One live connection per device: a late message of a dead one must not take a number of the new one.
    for (const other of [...this.sessions.values()])
      if (other !== session && other.deviceId === message.deviceId) {
        this.sessions.delete(other.connection);
        other.connection.close('replaced');
      }
    const history = message.lineage.length ? commonPosition(message.lineage, room.lineage) : Infinity;
    if (history === null) {
      this.deny(session, 'room');
      return;
    }
    session.deviceId = message.deviceId;
    const common = Math.min(history, room.head),
      fork = message.since > common ? common : null;
    session.connection.send({
      type: 'welcome',
      lineage: room.lineage,
      fork,
      member,
      members: this.store.members(),
      head: room.head,
      floor: room.floor,
      snapshot: room.snapshot?.sequence ?? null,
      deviceSequence: (device?.lastSequence ?? 0) + 1,
    });
    if (fork === null && message.since >= room.floor) this.sendOperations(session, message.since);
    if (member.role === 'manage') this.sendInvites(session);
  }

  private submit(
    session: Session,
    deviceId: string,
    member: CollabMember,
    operations: readonly SubmittedOperation[],
  ): void {
    const accepted: SequencedOperation[] = [],
      refused: { operation: SubmittedOperation; code: SubmitRefusal }[] = [];
    let expected = 0,
      gap = false;
    this.store.transact(() => {
      const room = { ...this.store.room()! },
        device = { ...this.store.device(deviceId)! };
      for (const operation of operations.toSorted((a, b) => a.deviceSequence - b.deviceSequence)) {
        if (operation.deviceSequence <= device.lastSequence) continue; // resent after a lost connection
        if (operation.deviceSequence !== device.lastSequence + 1) {
          gap = true;
          break;
        }
        device.lastSequence++;
        const code = this.refusal(member, operation);
        if (code) {
          refused.push({ operation, code });
          continue;
        }
        room.head++;
        const sequenced: SequencedOperation = {
          operationId: operation.operationId,
          deviceSequence: operation.deviceSequence,
          scope: operation.scope,
          payload: operation.payload,
          sequence: room.head,
          acceptedAt: this.now(),
          author: { memberId: member.memberId, deviceId, kind: member.kind, name: member.name },
        };
        this.store.append(sequenced);
        accepted.push(sequenced);
      }
      this.store.saveDevice(deviceId, device);
      this.store.saveRoom(room);
      expected = device.lastSequence + 1;
    });
    for (const { operation, code } of refused)
      session.connection.send({
        type: 'refused',
        operationId: operation.operationId,
        deviceSequence: operation.deviceSequence,
        code,
      });
    if (gap) session.connection.send({ type: 'resend', deviceSequence: expected });
    if (!accepted.length) return;
    const room = this.store.room()!;
    this.broadcast({ type: 'operations', operations: accepted, head: room.head });
    const since = room.snapshot?.sequence ?? 0;
    if (
      Math.floor((room.head - since) / SEQUENCER_LIMITS.snapshotEvery) >
        Math.floor((room.head - accepted.length - since) / SEQUENCER_LIMITS.snapshotEvery) &&
      ROLE_RANK[member.role] >= ROLE_RANK.edit
    )
      session.connection.send({ type: 'snapshot-wanted' });
  }
  private refusal(member: CollabMember, operation: SubmittedOperation): SubmitRefusal | null {
    if (operation.scope !== 'edit' && operation.scope !== 'comment') return 'protocol';
    if (this.locked()) return 'locked';
    if (ROLE_RANK[member.role] < ROLE_RANK[operation.scope]) return 'role';
    return operation.payload.length > SEQUENCER_LIMITS.payloadChars ? 'size' : null;
  }
  private sendOperations(session: Session, since: number): void {
    const head = this.store.room()!.head;
    for (let from = since; from < head;) {
      const operations = this.store.operations(from, SEQUENCER_LIMITS.batchChars);
      if (!operations.length) return;
      session.connection.send({ type: 'operations', operations, head });
      from = operations.at(-1)!.sequence;
    }
  }

  private putSnapshot(room: RoomState, chunk: SnapshotChunk): void {
    const current = room.snapshot?.sequence ?? -1;
    if (
      chunk.sequence <= current ||
      chunk.sequence > room.head ||
      chunk.index < 0 ||
      chunk.index >= chunk.count ||
      chunk.data.length > SEQUENCER_LIMITS.batchChars * 2
    )
      return;
    this.store.transact(() => {
      this.store.saveSnapshotChunk(chunk);
      if (this.store.snapshotChunkCount(chunk.snapshotId) < chunk.count) return;
      const floor = Math.max(room.floor, chunk.sequence - SEQUENCER_LIMITS.keepBehindSnapshot);
      this.store.saveRoom({ ...room, floor, snapshot: { snapshotId: chunk.snapshotId, sequence: chunk.sequence } });
      this.store.dropSnapshotsExcept([chunk.snapshotId]);
      if (floor > room.floor) this.store.dropThrough(floor);
    });
  }
  private sendSnapshot(session: Session, room: RoomState, from = 0): void {
    const snapshotId = room.snapshot?.snapshotId;
    if (!snapshotId) return;
    for (let index = from, count = from + 1; index < count; index++) {
      if (this.pace && index > from && index % SNAPSHOT_PARTS_AT_ONCE === 0) {
        // Later parts after the earlier ones left; the snapshot may have been replaced, then the device asks again.
        this.pace(() => {
          const current = this.store.room();
          if (this.sessions.get(session.connection) === session && current?.snapshot?.snapshotId === snapshotId)
            this.sendSnapshot(session, current, index);
        });
        return;
      }
      const chunk = this.store.snapshotChunk(snapshotId, index);
      if (!chunk) return;
      count = chunk.count;
      session.connection.send({ type: 'snapshot', chunk });
    }
  }

  /** The caller has checked that a manager asks. */
  manage(message: Extract<CollabClientMessage, { type: 'invite-create' | 'invite-revoke' | 'member-role' }>): void {
    if (message.type === 'member-role') {
      const target = this.member(message.memberId);
      if (!target || (message.role !== null && !isRole(message.role))) return;
      if (target.guest && message.role === 'manage') return;
      const managers = this.store.members().filter(member => member.role === 'manage');
      // A room always keeps someone who can manage it.
      if (target.role === 'manage' && message.role !== 'manage' && managers.length === 1) return;
      if (message.role) this.store.saveMember({ ...target, role: message.role });
      else this.store.removeMember(target.memberId);
      // With an open link the person could take the access back, as a guest even under another name.
      if (!message.role || ROLE_RANK[message.role] < ROLE_RANK[target.role])
        for (const invite of this.store.invites())
          if (!message.role || ROLE_RANK[invite.role] > ROLE_RANK[message.role])
            this.store.removeInvite(invite.inviteId);
      this.announceMembers();
      if (!message.role)
        for (const other of [...this.sessions.values()])
          if (other.memberId === target.memberId) this.deny(other, 'membership');
      return;
    }
    if (message.type === 'invite-revoke') this.store.removeInvite(message.inviteId);
    else if (message.type === 'invite-create' && isRole(message.invite.role) && message.invite.usesLeft >= 1)
      this.store.saveInvite(message.invite);
  }
  openInvites(): Omit<CollabInvite, 'secretHash'>[] {
    return this.store
      .invites()
      .filter(invite => invite.expiresAt > this.now())
      .map(({ secretHash: _hash, ...invite }) => invite);
  }
  private sendInvites(session: Session): void {
    session.connection.send({ type: 'invites', invites: this.openInvites() });
  }
  private announceMembers(): void {
    this.broadcast({ type: 'members', members: this.store.members() });
  }
  private broadcast(message: CollabServerMessage, except?: Session): void {
    for (const session of this.sessions.values())
      if (session !== except && session.deviceId) session.connection.send(message);
  }
  /** Newer rules for the whole room (see 'raise-rules'); every replica reconnects with them, none keeps the old ones. */
  private raiseRules(room: RoomState, rules: number): void {
    if (rules <= room.rules || !COLLAB_SUPPORTED_RULES.includes(rules)) return;
    this.store.transact(() => this.store.saveRoom({ ...room, rules }));
    for (const session of [...this.sessions.values()]) this.deny(session, 'rules');
  }
  private deny(session: Session, code: Extract<CollabServerMessage, { type: 'denied' }>['code']): void {
    session.connection.send({ type: 'denied', code });
    this.disconnect(session.connection);
    session.connection.close(code);
  }
}
