import type { CollabMember, CollabServerMessage, OrderLineage } from '../protocol';
import { Sequencer, type SequencerConnection, type SequencerStore } from '../sequencer/Sequencer';
import {
  CLOUD_ROOM_STATE_PARTS,
  ROLE_RANK,
  ROOM_HOST,
  type OrderPosition,
  type RoomClientMessage,
  type RoomIdentity,
  type RoomMode,
  type RoomPeer,
  type RoomServerMessage,
} from './roomProtocol';

/** Time for a reload or a short network gap before another device takes over. */
export const HOST_GRACE_MS = 5000;
/**
 * `stateChunks`: the largest state the room takes over (`CLOUD_ROOM_STATE_PARTS` parts of up to 256K characters
 * of project text); `stateChunkChars` leaves room for the sealing (base64 of the encrypted part).
 */
export const ROOM_LIMITS = { signalChars: 64 * 1024, stateChunks: CLOUD_ROOM_STATE_PARTS, stateChunkChars: 512 * 1024 } as const;
/** `host` orders the edits, `term` is the one it opened. `vacantSince`: when the last host left. */
export interface RoomRecord {
  mode: RoomMode;
  host: string | null;
  term: string | null;
  vacantSince: number | null;
  /** The host that left. */ left?: string | null;
  /** The cloud storage of this room is paid (functions/lib/cloudStorage.ts): managers may move it into the cloud. */
  cloud?: boolean;
  /** Not paid for too long (functions/lib/cloudEnforcement.ts): read-only, it serves its state and takes nothing new. */
  locked?: boolean;
  /** Switched off while the room kept the project: watching whether a device reports having all of it. */
  discardWhenSynced?: boolean;
  /** A device has everything the switched-off room keeps: the server may remove it sooner (after telling the operator). */
  synced?: boolean;
}
export interface RoomStorage {
  read(): RoomRecord | null;
  save(record: RoomRecord): void;
}
export interface RoomConnection {
  send(message: RoomServerMessage): void;
  close(reason: string): void;
  /** Survives hibernation of the room. */ remember?(session: RoomSession): void;
}
export interface RoomSession {
  identity: RoomIdentity;
  deviceId: string | null;
  position: OrderPosition;
  /** The invitation of this connection created the membership. */ admitted?: true;
}
interface Link extends RoomSession {
  connection: RoomConnection;
  order: SequencerConnection;
}

/**
 * Where the participants of one shared project meet. It keeps members and invitations, passes connection data
 * between devices and decides who orders the edits. The cloud and a computer in a network without internet run the same class.
 */
export class Room {
  private readonly links = new Map<RoomConnection, Link>();
  private readonly sequencer: Sequencer;
  private readonly storage: RoomStorage;
  private readonly store: SequencerStore;
  private readonly now: () => number;
  private readonly wake: (at: number) => void;
  private incoming: {
    from: string;
    id: string;
    rules: number;
    lineage: OrderLineage;
    count: number;
    /** Indices already stored; the parts themselves go straight to the store. */
    received: Set<number>;
  } | null = null;
  /** `wake` must call `elect` at the given time. */
  constructor(
    storage: RoomStorage,
    store: SequencerStore,
    wake: (at: number) => void,
    now: () => number = Date.now,
    pace?: (next: () => void) => void,
  ) {
    this.storage = storage;
    this.store = store;
    this.wake = wake;
    this.now = now;
    this.sequencer = new Sequencer(store, now, pace, () => this.storage.read()?.locked === true);
  }
  /** The person who shares the project opens the room and manages it. */
  create(owner: RoomIdentity): boolean {
    if (this.storage.read() || owner.guest) return false;
    this.store.transact(() => {
      this.store.saveMember({ memberId: owner.memberId, name: owner.name, kind: owner.kind, role: 'manage' });
      this.storage.save({ mode: 'device', host: null, term: null, vacantSince: null });
    });
    return true;
  }
  /** False when the person is no member and has no valid invitation. */
  connect(connection: RoomConnection, identity: RoomIdentity, secretHash: string | null): boolean {
    if (!this.storage.read()) return false;
    const { memberId, name, kind, guest } = identity,
      person = { memberId, name, kind, ...(guest ? { guest } : {}) };
    if (identity.formerly) this.adopt(identity, identity.formerly);
    const known = this.sequencer.member(memberId);
    if (secretHash) this.sequencer.redeem(person, secretHash, identity.edits);
    const member = this.sequencer.member(memberId);
    if (!member || (guest && !identity.edits && ROLE_RANK[member.role] > ROLE_RANK.comment)) return false;
    if (member.name !== name) this.store.saveMember({ ...member, name });
    this.restore(connection, {
      identity,
      deviceId: null,
      position: { term: null, sequence: 0 },
      ...(known ? {} : { admitted: true as const }),
    });
    return true;
  }
  /** A guest signed in: the account takes over the place, so the project on that device stays connected. */
  private adopt({ memberId, name, kind }: RoomIdentity, formerly: string): void {
    const guest = this.sequencer.member(formerly),
      member = this.sequencer.member(memberId);
    if (!guest?.guest) return;
    this.store.transact(() => {
      if (!member || ROLE_RANK[member.role] < ROLE_RANK[guest.role])
        this.store.saveMember({ ...member, memberId, name, kind, role: guest.role });
      this.store.removeMember(formerly);
    });
    for (const link of [...this.links.values()])
      if (link.identity.memberId === formerly) this.refuse(link, 'membership');
  }
  /** Brings a connection back that outlived the room object. */
  restore(connection: RoomConnection, session: RoomSession): void {
    const order: SequencerConnection = {
      send: (message: CollabServerMessage) => connection.send({ type: 'order', message }),
      close: reason => connection.close(reason),
    };
    this.links.set(connection, { ...session, connection, order });
    if (session.deviceId && this.storage.read()?.mode === 'room')
      this.sequencer.connect(order, session.identity.memberId, session.deviceId);
    connection.remember?.(session);
  }
  disconnect(connection: RoomConnection): void {
    const link = this.links.get(connection);
    if (!link) return;
    this.links.delete(connection);
    this.sequencer.disconnect(link.order);
    if (!link.deviceId || this.link(link.deviceId)) return;
    if (this.record.host === link.deviceId) this.vacate();
    this.announce();
  }

  receive(connection: RoomConnection, message: RoomClientMessage): void {
    const link = this.links.get(connection);
    if (!link) return;
    const member = this.sequencer.member(link.identity.memberId);
    if (!member) {
      this.refuse(link, 'membership');
      return;
    }
    if (message.type === 'join') {
      this.join(link, message);
      return;
    }
    if (message.type === 'withdraw') {
      // The same person may have joined in another tab meanwhile.
      if (
        !link.admitted ||
        [...this.links.values()].some(other => other !== link && other.identity.memberId === member.memberId)
      )
        return;
      this.store.removeMember(member.memberId);
      this.refuse(link, 'membership');
      return;
    }
    if (!link.deviceId) {
      this.refuse(link, 'device');
      return;
    }
    switch (message.type) {
      case 'position':
        link.position = message.position;
        this.remember(link);
        this.discardIfSynced(message.position);
        this.elect();
        break;
      case 'hosting':
        if (this.record.host !== link.deviceId) break;
        link.position = { ...link.position, term: message.term };
        this.remember(link);
        this.storage.save({ ...this.record, term: message.term });
        break;
      case 'signal':
        if (JSON.stringify(message.data).length <= ROOM_LIMITS.signalChars)
          this.link(message.to)?.connection.send({
            type: 'signal',
            from: link.deviceId,
            memberId: member.memberId,
            data: message.data,
          });
        break;
      case 'manage':
        if (member.role !== 'manage') break;
        this.sequencer.manage(message.message);
        for (const other of [...this.links.values()])
          if (!this.sequencer.member(other.identity.memberId)) this.refuse(other, 'membership');
        this.announce();
        break;
      case 'mode':
        if (member.role === 'manage') this.setMode(link, message.mode);
        break;
      case 'state':
        if (link.deviceId === this.record.host) this.takeState(link.deviceId, message);
        break;
      case 'order':
        if (this.record.host === ROOM_HOST) this.sequencer.receive(link.order, message.message);
        break;
    }
  }

  private get record(): RoomRecord {
    return this.storage.read()!;
  }
  /** Cloud storage was paid or switched off (only the server's Pages function says so). */
  setCloud(cloud: boolean): boolean {
    const record = this.storage.read();
    if (!record) return false;
    if (record.cloud !== cloud) this.storage.save({ ...record, cloud });
    // Switched off: the room itself goes back to the devices, whether or not a browser is open to ask for it.
    if (!cloud && record.mode === 'room') {
      this.toDevices();
      this.storage.save({ ...this.record, discardWhenSynced: true });
    } else if (cloud && record.discardWhenSynced) this.storage.save({ ...this.record, discardWhenSynced: false, synced: false });
    return true;
  }
  /**
   * Whether the room still keeps project content (a state or operations), and whether a device has all of it. The
   * room never drops it by itself: the server removes it only after the operator was told (cloudEnforcement.ts).
   */
  contentState(): { content: boolean; synced: boolean } {
    const room = this.store.room();
    return { content: !!room && (room.snapshot !== null || room.head > room.floor), synced: this.storage.read()?.synced === true };
  }
  hasContent(): boolean {
    return this.contentState().content;
  }
  /** A device reported its place: once one has everything the switched-off room kept, the room notes it. */
  private discardIfSynced(position: OrderPosition): void {
    const record = this.record, room = this.store.room();
    if (!record.discardWhenSynced || record.synced || record.mode !== 'device' || !room) return;
    if (position.term !== room.lineage.at(-1)?.term || position.sequence < room.head) return;
    this.storage.save({ ...this.record, synced: true });
  }
  /** Read-only while the cloud storage is not paid (only the server says so); devices stay connected and are told. */
  setLocked(locked: boolean): boolean {
    const record = this.storage.read();
    if (!record) return false;
    if ((record.locked === true) !== locked) {
      this.storage.save({ ...record, locked });
      this.announce();
    }
    return true;
  }
  /** Deletes the project content kept in the cloud: back to the devices first, members and invitations stay. */
  deleteCloud(): boolean {
    const record = this.storage.read();
    if (!record) return false;
    if (record.mode === 'room') this.toDevices();
    this.sequencer.discardContent();
    this.storage.save({ ...this.record, cloud: false, locked: false, discardWhenSynced: false, synced: false });
    this.announce();
    return true;
  }
  /** The access of a member, for the server's own checks (who may switch cloud storage). */
  roleOf(memberId: string): CollabMember['role'] | null {
    return this.sequencer.member(memberId)?.role ?? null;
  }
  /** How many people and assistants belong to the room, for the project overview of an account. */
  memberCount(): number {
    return this.sequencer.members().length;
  }
  private link(deviceId: string): Link | undefined {
    return [...this.links.values()].find(link => link.deviceId === deviceId);
  }
  private remember(link: Link): void {
    link.connection.remember?.({
      identity: link.identity,
      deviceId: link.deviceId,
      position: link.position,
      ...(link.admitted ? { admitted: link.admitted } : {}),
    });
  }
  private join(link: Link, message: Extract<RoomClientMessage, { type: 'join' }>): void {
    const other = this.link(message.deviceId);
    if (other && other !== link) {
      if (other.identity.memberId !== link.identity.memberId) {
        this.refuse(link, 'device');
        return;
      }
      this.links.delete(other.connection);
      this.sequencer.disconnect(other.order);
      other.connection.close('replaced');
    }
    link.deviceId = message.deviceId;
    link.position = message.position;
    this.remember(link);
    this.discardIfSynced(message.position);
    const { record } = this;
    if (record.mode === 'room') this.sequencer.connect(link.order, link.identity.memberId, link.deviceId);
    else if (
      message.hosting &&
      this.mayHost(link) &&
      message.hosting === record.term &&
      (record.host === null || record.host === link.deviceId)
    )
      this.storage.save({ ...record, host: link.deviceId, vacantSince: null });
    else if (record.host === link.deviceId) this.vacate(); // it started again and no longer holds the order
    this.announce();
    // The device everybody is waiting for is back: nobody else could know more.
    this.elect(message.position.term === record.term && this.record.left === link.deviceId);
  }
  private vacate(): void {
    this.storage.save({
      ...this.record,
      host: null,
      left: this.record.host ?? this.record.left,
      vacantSince: this.now(),
    });
    for (const link of this.links.values()) if (link.deviceId) link.connection.send({ type: 'position-wanted' });
    this.wake(this.now() + HOST_GRACE_MS);
  }
  private mayHost(link: Link): boolean {
    const member = this.sequencer.member(link.identity.memberId);
    return !!link.deviceId && !!member && !member.guest && ROLE_RANK[member.role] >= ROLE_RANK.edit;
  }
  /** Gives the order to the device that knows most of it. */
  elect(now = false): void {
    const record = this.storage.read();
    if (!record || record.mode !== 'device' || record.host !== null) return;
    if (!now && record.vacantSince !== null && this.now() < record.vacantSince + HOST_GRACE_MS) return;
    // Someone who is still joining has no project state to continue from.
    const [next] = [...this.links.values()]
      .filter(link => this.mayHost(link) && link.position.term !== null)
      .toSorted(
        (a, b) =>
          Number(b.position.term === record.term) - Number(a.position.term === record.term) ||
          b.position.sequence - a.position.sequence,
      );
    if (!next) return;
    this.storage.save({ ...record, host: next.deviceId, vacantSince: null });
    this.announce();
  }

  private setMode(link: Link, mode: RoomMode): void {
    if (mode === this.record.mode) return;
    if (mode === 'device') {
      this.toDevices();
      return;
    }
    const host = this.record.host === null ? undefined : this.link(this.record.host);
    const allowed = (link.identity.cloud === true || this.record.cloud === true) && this.record.locked !== true;
    if (!allowed || !host) link.connection.send({ type: 'refused', code: 'cloud' });
    else host.connection.send({ type: 'state-wanted' });
    if (allowed && host)
      this.incoming = { from: host.deviceId!, id: '', rules: 0, lineage: [], count: 0, received: new Set() };
  }
  /** The order goes back to the devices; the one that knows most takes it after the grace time. */
  private toDevices(): void {
    for (const other of this.links.values()) this.sequencer.disconnect(other.order);
    this.storage.save({ ...this.record, mode: 'device', host: null, vacantSince: null });
    this.vacate();
    this.announce();
  }
  private takeState(from: string, { rules, lineage, chunk }: Extract<RoomClientMessage, { type: 'state' }>): void {
    if (this.incoming?.from !== from) return; // only after a manager asked for it
    if (chunk.count > ROOM_LIMITS.stateChunks) {
      // Too large for the room: refused before anything is stored, the state stays on the devices.
      this.incoming = null;
      this.link(from)?.connection.send({ type: 'refused', code: 'cloud-too-large' });
      return;
    }
    if (this.incoming.id !== chunk.snapshotId)
      this.incoming = { from, id: chunk.snapshotId, rules, lineage, count: chunk.count, received: new Set() };
    const { incoming } = this;
    if (chunk.count !== incoming.count || chunk.index < 0 || chunk.index >= chunk.count || chunk.data.length > ROOM_LIMITS.stateChunkChars)
      return;
    this.sequencer.storeIncomingChunk(chunk);
    incoming.received.add(chunk.index);
    if (incoming.received.size < incoming.count) return;
    this.incoming = null;
    if (!this.sequencer.adoptSnapshot(incoming.rules, incoming.lineage, this.sequencer.members(), chunk)) return;
    this.storage.save({
      ...this.record,
      mode: 'room',
      host: ROOM_HOST,
      term: this.store.room()!.lineage.at(-1)!.term,
      vacantSince: null,
      left: null,
    });
    for (const link of this.links.values())
      if (link.deviceId) this.sequencer.connect(link.order, link.identity.memberId, link.deviceId);
    this.announce();
  }

  private announce(): void {
    const { mode, host, locked } = this.record,
      members = this.sequencer.members(),
      online = [...this.links.values()].filter(link => link.deviceId);
    const peers: RoomPeer[] = online.map(link => ({ deviceId: link.deviceId!, memberId: link.identity.memberId }));
    for (const link of online) {
      const member = members.find(candidate => candidate.memberId === link.identity.memberId);
      if (!member) continue;
      link.connection.send({ type: 'room', mode, host, member, members, peers, ...(locked ? { locked: true as const } : {}) });
      if (member.role === 'manage') link.connection.send({ type: 'invites', invites: this.sequencer.openInvites() });
    }
  }
  private refuse(link: Link, code: 'membership' | 'device'): void {
    link.connection.send({ type: 'refused', code });
    this.disconnect(link.connection);
    link.connection.close(code);
  }
}
