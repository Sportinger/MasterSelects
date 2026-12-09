import type { CollabClientMessage, CollabServerMessage } from '../../collab/protocol';
import type { PeerChannel, PeerEvents, PeerNetwork } from '../../collab/room/RoomClient';
import type { IceServer, RelayState } from '../../collab/room/roomProtocol';
import type { JsonValue } from '../project/repository/contracts';
import { join } from '../../collab/media/streamFile';
import { Logger } from '../logger';

const log = Logger.create('PeerLinks');
/** Data channels carry small messages everywhere; longer ones travel in parts. */
const PART_CHARS = 16 * 1024,
  PART_BYTES = 60 * 1024,
  HIGH_WATER = 4 * 1024 * 1024,
  LOW_WATER = 1024 * 1024;
/** An attempt whose signals got lost never fails by itself. */
const CONNECT_MS = 10_000,
  RELAY_CHECK_MS = 10_000;
type Signal = { offer: string } | { answer: string } | { candidate: RTCIceCandidateInit } | { bye: true };
interface Link {
  connection: RTCPeerConnection;
  channel: RTCDataChannel | null;
  peer: PeerChannel | null;
  candidates: RTCIceCandidateInit[];
  queue: { part: string | Uint8Array<ArrayBuffer>; sent?: ((count: number) => void) | undefined }[];
  parts: string[];
  bytes: Uint8Array[];
  done: boolean;
  /** This side reports the relay traffic. */ caller: boolean;
  relayed: boolean;
  counted: number;
  /** Characters carried since the last count, for a line that ends in between. */ carried: number;
}

export interface RelayEvents {
  /** Some line runs through the relay, or none does any more. */ relayed?(relayed: boolean): void;
  /** False: try again later. */ used?(bytes: number): boolean;
}

/** WebRTC lines to other devices: direct where the networks allow it, otherwise encrypted through a relay. */
export class PeerLinks implements PeerNetwork {
  private readonly links = new Map<string, Link>();
  private readonly events: PeerEvents;
  private readonly sendSignal: (to: string, data: JsonValue) => void;
  private readonly relay: RelayEvents;
  private configuration: RTCConfiguration = { iceServers: [] };
  private readonly timer: ReturnType<typeof setInterval>;
  constructor(events: PeerEvents, sendSignal: (to: string, data: JsonValue) => void, relay: RelayEvents = {}) {
    this.events = events;
    this.sendSignal = sendSignal;
    this.relay = relay;
    this.timer = setInterval(() => {
      for (const link of this.links.values()) void this.checkRelay(link);
    }, RELAY_CHECK_MS);
  }
  configure(iceServers: IceServer[], relay: RelayState): void {
    this.configuration = { iceServers };
    if (relay === 'limit') for (const [deviceId, link] of [...this.links]) if (link.relayed) this.end(deviceId, link);
  }
  /** True when edits to this device pass through the relay. Original media with a preview version must not use such a line. */
  isRelayed(deviceId: string): boolean {
    return this.links.get(deviceId)?.relayed ?? false;
  }
  /** Looked up now. A line whose path is not known yet counts as relayed. */
  async usesRelay(deviceId: string): Promise<boolean> {
    const link = this.links.get(deviceId);
    if (!link) return true;
    return !(await this.checkRelay(link)) || link.relayed;
  }
  has(deviceId: string): boolean {
    return this.links.has(deviceId);
  }
  dispose(): void {
    clearInterval(this.timer);
    this.closeAll();
  }
  connect(deviceId: string): void {
    this.drop(deviceId);
    const link = this.create(deviceId, true);
    this.bind(deviceId, link, link.connection.createDataChannel('collab', { ordered: true }));
    void link.connection
      .createOffer()
      .then(async offer => {
        await link.connection.setLocalDescription(offer);
        this.signalTo(deviceId, { offer: offer.sdp! });
      })
      .catch(error => this.failed(deviceId, link, error));
  }
  signal(deviceId: string, data: JsonValue): void {
    const signal = data as unknown as Signal;
    if ('offer' in signal) {
      this.drop(deviceId);
      const link = this.create(deviceId, false);
      link.connection.ondatachannel = event => this.bind(deviceId, link, event.channel);
      void (async () => {
        await this.describe(link, { type: 'offer', sdp: signal.offer });
        const answer = await link.connection.createAnswer();
        await link.connection.setLocalDescription(answer);
        this.signalTo(deviceId, { answer: answer.sdp! });
      })().catch(error => this.failed(deviceId, link, error));
      return;
    }
    const link = this.links.get(deviceId);
    if (!link) return;
    if ('answer' in signal)
      void this.describe(link, { type: 'answer', sdp: signal.answer }).catch(error =>
        this.failed(deviceId, link, error),
      );
    else if ('bye' in signal) this.end(deviceId, link);
    else if (link.connection.remoteDescription)
      void link.connection
        .addIceCandidate(signal.candidate)
        .catch(error => log.debug('Connection candidate not usable', error));
    else link.candidates.push(signal.candidate);
  }
  close(deviceId: string): void {
    const link = this.links.get(deviceId);
    if (link) {
      this.signalTo(deviceId, { bye: true });
      this.end(deviceId, link);
    }
  }
  closeAll(): void {
    for (const deviceId of [...this.links.keys()]) this.close(deviceId);
  }

  private signalTo(deviceId: string, signal: Signal): void {
    this.sendSignal(deviceId, signal as unknown as JsonValue);
  }
  private create(deviceId: string, caller: boolean): Link {
    const connection = new RTCPeerConnection(this.configuration);
    const link: Link = {
      connection,
      channel: null,
      peer: null,
      candidates: [],
      queue: [],
      parts: [],
      bytes: [],
      done: false,
      caller,
      relayed: false,
      counted: 0,
      carried: 0,
    };
    this.links.set(deviceId, link);
    connection.onicecandidate = event => {
      if (event.candidate) this.signalTo(deviceId, { candidate: event.candidate.toJSON() });
    };
    connection.onconnectionstatechange = () => {
      if (connection.connectionState === 'failed' || connection.connectionState === 'closed') this.end(deviceId, link);
    };
    setTimeout(() => {
      if (!link.done && link.channel?.readyState !== 'open') {
        log.info('Direct connection attempt timed out');
        this.end(deviceId, link);
      }
    }, CONNECT_MS);
    return link;
  }
  private async describe(link: Link, description: RTCSessionDescriptionInit): Promise<void> {
    await link.connection.setRemoteDescription(description);
    for (const candidate of link.candidates.splice(0))
      await link.connection
        .addIceCandidate(candidate)
        .catch(error => log.debug('Connection candidate not usable', error));
  }
  private bind(deviceId: string, link: Link, channel: RTCDataChannel): void {
    link.channel = channel;
    channel.binaryType = 'arraybuffer';
    channel.bufferedAmountLowThreshold = LOW_WATER;
    const peer: PeerChannel = {
      deviceId,
      send: message => this.send(link, message),
      sendBytes: (bytes, sent) => this.sendBytes(link, bytes, sent),
      close: () => this.end(deviceId, link),
    };
    link.peer = peer;
    channel.onopen = () => {
      if (link.done) return;
      this.events.opened(peer);
      void this.checkRelay(link);
    };
    channel.onbufferedamountlow = () => this.pump(link);
    channel.onclose = () => this.end(deviceId, link);
    channel.onmessage = event => {
      if (event.data instanceof ArrayBuffer) {
        const bytes = new Uint8Array(event.data);
        link.carried += bytes.length;
        link.bytes.push(bytes.subarray(1));
        this.events.part?.(peer, bytes.subarray(1), link.bytes.length === 1);
        if (bytes[0]) return;
        const whole = join(link.bytes);
        link.bytes = [];
        this.events.bytes?.(peer, whole);
        return;
      }
      const part = event.data as string;
      link.carried += part.length;
      link.parts.push(part.slice(1));
      if (part[0] === '+') return;
      const text = link.parts.join('');
      link.parts = [];
      let message: CollabClientMessage | CollabServerMessage;
      try {
        message = JSON.parse(text) as typeof message;
      } catch {
        log.warn('Unreadable message from another device');
        this.end(deviceId, link);
        return;
      }
      this.events.message(peer, message);
    };
  }
  /** `+` marks a part that continues, `.` the last one. */
  private send(link: Link, message: CollabClientMessage | CollabServerMessage): void {
    if (link.done) return;
    const text = JSON.stringify(message);
    for (let at = 0; at < text.length; at += PART_CHARS)
      link.queue.push({ part: (at + PART_CHARS < text.length ? '+' : '.') + text.slice(at, at + PART_CHARS) });
    this.pump(link);
  }
  /** The first byte says whether more parts follow. */
  private sendBytes(link: Link, bytes: Uint8Array, sent?: (count: number) => void): void {
    if (link.done) return;
    for (let at = 0; at === 0 || at < bytes.length; at += PART_BYTES) {
      const part = new Uint8Array(Math.min(PART_BYTES, bytes.length - at) + 1);
      part[0] = at + PART_BYTES < bytes.length ? 1 : 0;
      part.set(bytes.subarray(at, at + PART_BYTES), 1);
      link.queue.push({ part, sent });
    }
    this.pump(link);
  }
  private pump(link: Link): void {
    let sent = 0;
    while (
      sent < link.queue.length &&
      link.channel?.readyState === 'open' &&
      link.channel.bufferedAmount < HIGH_WATER
    ) {
      const { part, sent: tell } = link.queue[sent++]!;
      link.carried += part.length;
      if (typeof part === 'string') link.channel.send(part);
      else link.channel.send(part);
      tell?.(part.length - 1);
    }
    if (sent) link.queue.splice(0, sent);
  }
  /** False: the path is not known. */
  private async checkRelay(link: Link): Promise<boolean> {
    if (link.done || link.channel?.readyState !== 'open') return false;
    const stats = await link.connection.getStats(),
      reports = new Map<string, Record<string, unknown>>();
    stats.forEach((report: Record<string, unknown>) => {
      reports.set(report.id as string, report);
    });
    const transport = [...reports.values()].find(report => report.type === 'transport'),
      pair = reports.get(transport?.selectedCandidatePairId as string);
    if (!pair || link.done) return false;
    const was = link.relayed;
    link.relayed = [pair.localCandidateId, pair.remoteCandidateId].some(
      id => reports.get(id as string)?.candidateType === 'relay',
    );
    const total = (pair.bytesSent as number) + (pair.bytesReceived as number);
    if (link.relayed && link.caller && total > link.counted && this.relay.used?.(total - link.counted)) {
      link.counted = total;
      link.carried = 0;
    }
    if (was !== link.relayed) this.showRelay();
    return true;
  }
  private showRelay(): void {
    this.relay.relayed?.([...this.links.values()].some(link => link.relayed));
  }
  private failed(deviceId: string, link: Link, error: unknown): void {
    log.warn('Direct connection to another device failed', error);
    this.end(deviceId, link);
  }
  private drop(deviceId: string): void {
    const link = this.links.get(deviceId);
    if (link) this.end(deviceId, link);
  }
  private end(deviceId: string, link: Link): void {
    if (link.done) return;
    link.done = true;
    link.queue = [];
    if (link.relayed && link.caller && link.carried) this.relay.used?.(link.carried);
    if (this.links.get(deviceId) === link) this.links.delete(deviceId);
    if (link.relayed) this.showRelay();
    link.connection.onconnectionstatechange = null;
    link.connection.close();
    this.events.closed(link.peer ?? { deviceId, send: () => {}, close: () => {} });
  }
}
