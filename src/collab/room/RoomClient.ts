import type { CollabClient } from '../client/CollabClient';
import {
  COLLAB_RULES_VERSION,
  type CollabClientMessage,
  type CollabInvite,
  type CollabMember,
  type CollabServerMessage,
} from '../protocol';
import { orderHere } from '../sequencer/orderHere';
import type { Sequencer, SequencerConnection } from '../sequencer/Sequencer';
import type { JsonValue } from '../../services/project/repository/contracts';
import type { RoomSeal } from './seal';
import {
  ROOM_HOST,
  type IceServer,
  type RelayState,
  type ManageMessage,
  type OrderPosition,
  type RoomClientMessage,
  type RoomMode,
  type RoomPeer,
  type RoomServerMessage,
} from './roomProtocol';

/** An open, ordered and reliable line to another device. */
export interface PeerChannel {
  readonly deviceId: string;
  send(message: CollabClientMessage | CollabServerMessage): void;
  sendBytes?(
    bytes: Uint8Array,
    /** Called with the size of each part that left. */ sent?: (count: number) => void,
  ): void;
  close(): void;
}
export interface PeerEvents {
  opened(channel: PeerChannel): void;
  message(channel: PeerChannel, message: CollabClientMessage | CollabServerMessage): void;
  closed(channel: PeerChannel): void;
  bytes?(channel: PeerChannel, bytes: Uint8Array<ArrayBuffer>): void;
  /** A part of bytes that are still arriving. */ part?(channel: PeerChannel, part: Uint8Array, first: boolean): void;
}
/** Direct connections between devices. `signal` carries what the room passed on from the other side. */
export interface PeerNetwork {
  connect(deviceId: string): void;
  signal(deviceId: string, data: JsonValue): void;
  close(deviceId: string): void;
  /** `relay`: whether the servers include one. Lines through a relay that is no longer allowed end. */
  configure?(iceServers: IceServer[], relay: RelayState): void;
}
export interface RoomView {
  online: boolean;
  mode: RoomMode;
  host: string | null;
  members: CollabMember[];
  peers: RoomPeer[];
  invites: Omit<CollabInvite, 'secretHash'>[];
  relay: RelayState;
  /** The cloud room is read-only until its storage is paid. */
  locked: boolean;
}
export interface RoomClientEvents {
  changed?(view: RoomView): void;
  refused?(code: Extract<RoomServerMessage, { type: 'refused' }>['code']): void;
  /** Only takes part while its page is open and keeps nothing, so it must never put the edits in order. */ visitor?: boolean;
  /** Delays a new attempt to reach the ordering device. */ later?(action: () => void): void;
  /** For a room on someone else's computer. */ seal?: RoomSeal;
  /** Something from the room was not readable with the key of this project. */ unreadable?(type: string): void;
}
const REDIAL_MS = 1000;

/**
 * Connects this device's project with whoever orders the edits: another device, the always reachable room, or
 * this device itself. Losing the room does not interrupt people who are connected directly.
 */
export class RoomClient {
  private readonly client: CollabClient;
  private readonly peers: PeerNetwork;
  private readonly events: RoomClientEvents;
  private sendToRoom: ((message: RoomClientMessage) => void) | null = null;
  private hosted: { sequencer: Sequencer; term: string; connections: Map<PeerChannel, SequencerConnection> } | null =
    null;
  /** Where the own edits go: a device id, the room, or nobody yet. */
  private source: string | null = null;
  private line: PeerChannel | null = null;
  private view: RoomView = {
    online: false,
    mode: 'device',
    host: null,
    members: [],
    peers: [],
    invites: [],
    relay: 'unavailable',
    locked: false,
  };
  private iceExpiresAt: number | null = null;
  constructor(
    client: CollabClient,
    network: (events: PeerEvents, signal: (to: string, data: JsonValue) => void) => PeerNetwork,
    events: RoomClientEvents = {},
  ) {
    this.client = client;
    this.events = events;
    this.peers = network(
      {
        opened: channel => this.opened(channel),
        message: (channel, message) => this.peerMessage(channel, message),
        closed: channel => this.closed(channel),
      },
      (to, data) => this.sendToRoom?.({ type: 'signal', to, data }),
    );
  }
  getView(): RoomView {
    return this.view;
  }
  get hosting(): boolean {
    return this.hosted !== null;
  }

  /** The line to the room is open. */
  connected(send: (message: RoomClientMessage) => void): void {
    const { seal } = this.events;
    this.sendToRoom = seal ? message => send(seal.outgoing(message)) : send;
    send({
      type: 'join',
      deviceId: this.client.deviceId,
      position: this.position(),
      hosting: this.hosted?.term ?? null,
    });
  }
  disconnected(): void {
    this.sendToRoom = null;
    this.show({ online: false });
    if (this.source === ROOM_HOST) this.leave();
  }
  close(): void {
    this.sendToRoom = null;
    this.leave();
    this.stopHosting();
  }
  relayUsed(bytes: number): boolean {
    if (!this.sendToRoom) return false;
    this.sendToRoom({ type: 'relay-used', bytes });
    return true;
  }
  /** Before a new line after hours: the relay credentials end. */
  renewIce(): void {
    if (this.iceExpiresAt !== null && Date.now() > this.iceExpiresAt) this.sendToRoom?.({ type: 'ice-renew' });
  }
  /** Gives up a membership that this connection's invitation has just created. */
  withdraw(): void {
    this.sendToRoom?.({ type: 'withdraw' });
  }
  manage(message: ManageMessage): void {
    this.sendToRoom?.({ type: 'manage', message });
  }
  setMode(mode: RoomMode): void {
    this.sendToRoom?.({ type: 'mode', mode });
  }

  receive(received: RoomServerMessage): void {
    const { seal } = this.events,
      message = seal ? seal.incoming(received) : received;
    if (!message) {
      this.events.unreadable?.(received.type);
      return;
    }
    switch (message.type) {
      case 'room': {
        const { mode, host, members, peers } = message;
        this.show({ online: true, mode, host, members, peers, locked: message.locked === true });
        this.hosted?.sequencer.syncMembers(members);
        // Without a named successor the direct lines stay: the old one may only have lost the room.
        if (host !== null) this.follow(host);
        break;
      }
      case 'position-wanted':
        this.sendToRoom?.({ type: 'position', position: this.position() });
        break;
      case 'ice':
        this.iceExpiresAt = message.expiresAt;
        this.peers.configure?.(message.iceServers, message.relay);
        this.show({ relay: message.relay });
        break;
      case 'state-wanted': {
        const { lineage } = this.client.order;
        for (const chunk of this.client.createSnapshot())
          this.sendToRoom?.({ type: 'state', rules: COLLAB_RULES_VERSION, lineage, chunk });
        break;
      }
      case 'signal':
        this.peers.signal(message.from, message.data);
        break;
      case 'invites':
        this.show({ invites: message.invites });
        break;
      case 'order':
        if (this.source === ROOM_HOST) this.client.receive(message.message);
        break;
      case 'refused':
        if (message.code !== 'cloud' && message.code !== 'cloud-too-large') {
          this.disconnected();
          this.leave();
          this.stopHosting();
        }
        this.events.refused?.(message.code);
        break;
    }
  }

  private show(change: Partial<RoomView>): void {
    this.view = { ...this.view, ...change };
    this.events.changed?.(this.view);
  }
  private position(): OrderPosition {
    return this.events.visitor
      ? { term: null, sequence: 0 }
      : { term: this.client.order.lineage.at(-1)?.term ?? null, sequence: this.client.replica.sequence };
  }
  private leave(): void {
    const { line } = this;
    this.source = null;
    this.line = null;
    line?.close();
    this.client.disconnect();
  }
  private follow(host: string): void {
    const self = host === this.client.deviceId;
    if (!self) this.stopHosting();
    if (this.source === host && (self ? this.hosted : host === ROOM_HOST || this.line)) return;
    if (this.source !== host) this.leave();
    this.source = host;
    if (self) this.startHosting();
    else if (host === ROOM_HOST) this.client.connect(message => this.sendToRoom?.({ type: 'order', message }));
    else this.peers.connect(host);
  }
  private startHosting(): void {
    const own = this.view.peers.find(peer => peer.deviceId === this.client.deviceId)!,
      { sequencer, term, connect } = orderHere(this.client, this.view.members, own.memberId);
    this.hosted = { sequencer, term, connections: new Map() };
    connect();
    this.sendToRoom?.({ type: 'hosting', term });
  }
  private stopHosting(): void {
    if (!this.hosted) return;
    const { connections } = this.hosted;
    this.hosted = null;
    for (const channel of connections.keys()) channel.close();
  }

  /** The ordering device may just be starting or reloading. */
  private redial(): void {
    (
      this.events.later ??
      (action => {
        setTimeout(action, REDIAL_MS);
      })
    )(() => {
      if (
        this.source &&
        this.source === this.view.host &&
        this.view.online &&
        !this.hosted &&
        !this.line &&
        this.source !== ROOM_HOST
      ) {
        this.renewIce();
        this.peers.connect(this.source);
      }
    });
  }
  private opened(channel: PeerChannel): void {
    if (this.hosted) {
      const { sequencer, connections } = this.hosted,
        peer = this.view.peers.find(candidate => candidate.deviceId === channel.deviceId);
      if (!peer) {
        channel.close();
        return;
      } // the room vouches for everyone who connects
      const connection: SequencerConnection = { send: message => channel.send(message), close: () => channel.close() };
      connections.set(channel, connection);
      sequencer.connect(connection, peer.memberId);
    } else if (channel.deviceId === this.source) {
      this.line = channel;
      this.client.connect(message => channel.send(message));
    } else channel.close();
  }
  private peerMessage(channel: PeerChannel, message: CollabClientMessage | CollabServerMessage): void {
    const connection = this.hosted?.connections.get(channel);
    if (connection) this.hosted!.sequencer.receive(connection, message as CollabClientMessage);
    else if (channel === this.line) this.client.receive(message as CollabServerMessage);
  }
  private closed(channel: PeerChannel): void {
    const connection = this.hosted?.connections.get(channel);
    if (connection) {
      this.hosted!.connections.delete(channel);
      this.hosted!.sequencer.disconnect(connection);
      return;
    }
    if (channel.deviceId !== this.source || (this.line && channel !== this.line)) return;
    if (this.line) {
      this.line = null;
      this.client.disconnect();
    }
    this.redial();
  }
}
