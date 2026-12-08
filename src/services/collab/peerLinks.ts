import type { CollabClientMessage, CollabServerMessage } from '../../collab/protocol';
import type { PeerChannel, PeerEvents, PeerNetwork } from '../../collab/room/RoomClient';
import type { JsonValue } from '../project/repository/contracts';
import { Logger } from '../logger';

const log = Logger.create('PeerLinks');
/** Data channels carry small messages everywhere; longer ones travel in parts. */
const PART_CHARS = 16 * 1024, HIGH_WATER = 4 * 1024 * 1024, LOW_WATER = 1024 * 1024;
/** An attempt whose signals got lost never fails by itself. */
const CONNECT_MS = 10_000;
type Signal = { offer: string } | { answer: string } | { candidate: RTCIceCandidateInit } | { bye: true };
interface Link { connection: RTCPeerConnection; channel: RTCDataChannel | null; peer: PeerChannel | null; candidates: RTCIceCandidateInit[]; queue: string[]; parts: string[]; done: boolean }

/** Direct WebRTC lines to other devices; edits never pass through a server on this way. */
export class PeerLinks implements PeerNetwork {
  private readonly links = new Map<string, Link>();
  private readonly events: PeerEvents;
  private readonly sendSignal: (to: string, data: JsonValue) => void;
  private readonly configuration: RTCConfiguration;
  constructor(events: PeerEvents, sendSignal: (to: string, data: JsonValue) => void, iceServers: RTCIceServer[]) {
    this.events = events; this.sendSignal = sendSignal; this.configuration = { iceServers };
  }
  connect(deviceId: string): void {
    this.drop(deviceId);
    const link = this.create(deviceId);
    this.bind(deviceId, link, link.connection.createDataChannel('collab', { ordered: true }));
    void link.connection.createOffer().then(async offer => { await link.connection.setLocalDescription(offer); this.signalTo(deviceId, { offer: offer.sdp! }); }).catch(error => this.failed(deviceId, link, error));
  }
  signal(deviceId: string, data: JsonValue): void {
    const signal = data as unknown as Signal;
    if ('offer' in signal) {
      this.drop(deviceId);
      const link = this.create(deviceId);
      link.connection.ondatachannel = event => this.bind(deviceId, link, event.channel);
      void (async () => {
        await this.describe(link, { type: 'offer', sdp: signal.offer });
        const answer = await link.connection.createAnswer(); await link.connection.setLocalDescription(answer); this.signalTo(deviceId, { answer: answer.sdp! });
      })().catch(error => this.failed(deviceId, link, error));
      return;
    }
    const link = this.links.get(deviceId);
    if (!link) return;
    if ('answer' in signal) void this.describe(link, { type: 'answer', sdp: signal.answer }).catch(error => this.failed(deviceId, link, error));
    else if ('bye' in signal) this.end(deviceId, link);
    else if (link.connection.remoteDescription) void link.connection.addIceCandidate(signal.candidate).catch(error => log.debug('Connection candidate not usable', error));
    else link.candidates.push(signal.candidate);
  }
  close(deviceId: string): void { const link = this.links.get(deviceId); if (link) { this.signalTo(deviceId, { bye: true }); this.end(deviceId, link); } }
  closeAll(): void { for (const deviceId of [...this.links.keys()]) this.close(deviceId); }

  private signalTo(deviceId: string, signal: Signal): void { this.sendSignal(deviceId, signal as unknown as JsonValue); }
  private create(deviceId: string): Link {
    const connection = new RTCPeerConnection(this.configuration);
    const link: Link = { connection, channel: null, peer: null, candidates: [], queue: [], parts: [], done: false };
    this.links.set(deviceId, link);
    connection.onicecandidate = event => { if (event.candidate) this.signalTo(deviceId, { candidate: event.candidate.toJSON() }); };
    connection.onconnectionstatechange = () => { if (connection.connectionState === 'failed' || connection.connectionState === 'closed') this.end(deviceId, link); };
    setTimeout(() => { if (!link.done && link.channel?.readyState !== 'open') { log.info('Direct connection attempt timed out'); this.end(deviceId, link); } }, CONNECT_MS);
    return link;
  }
  private async describe(link: Link, description: RTCSessionDescriptionInit): Promise<void> {
    await link.connection.setRemoteDescription(description);
    for (const candidate of link.candidates.splice(0)) await link.connection.addIceCandidate(candidate).catch(error => log.debug('Connection candidate not usable', error));
  }
  private bind(deviceId: string, link: Link, channel: RTCDataChannel): void {
    link.channel = channel; channel.bufferedAmountLowThreshold = LOW_WATER;
    const peer: PeerChannel = { deviceId, send: message => this.send(link, message), close: () => this.end(deviceId, link) };
    link.peer = peer;
    channel.onopen = () => { if (!link.done) this.events.opened(peer); };
    channel.onbufferedamountlow = () => this.pump(link);
    channel.onclose = () => this.end(deviceId, link);
    channel.onmessage = event => {
      const part = event.data as string;
      link.parts.push(part.slice(1));
      if (part[0] === '+') return;
      const text = link.parts.join(''); link.parts = [];
      let message: CollabClientMessage | CollabServerMessage;
      try { message = JSON.parse(text) as typeof message; } catch { log.warn('Unreadable message from another device'); this.end(deviceId, link); return; }
      this.events.message(peer, message);
    };
  }
  /** `+` marks a part that continues, `.` the last one. */
  private send(link: Link, message: CollabClientMessage | CollabServerMessage): void {
    if (link.done) return;
    const text = JSON.stringify(message);
    for (let at = 0; at < text.length; at += PART_CHARS) link.queue.push((at + PART_CHARS < text.length ? '+' : '.') + text.slice(at, at + PART_CHARS));
    this.pump(link);
  }
  private pump(link: Link): void {
    let sent = 0;
    while (sent < link.queue.length && link.channel?.readyState === 'open' && link.channel.bufferedAmount < HIGH_WATER) link.channel.send(link.queue[sent++]!);
    if (sent) link.queue.splice(0, sent);
  }
  private failed(deviceId: string, link: Link, error: unknown): void { log.warn('Direct connection to another device failed', error); this.end(deviceId, link); }
  private drop(deviceId: string): void { const link = this.links.get(deviceId); if (link) this.end(deviceId, link); }
  private end(deviceId: string, link: Link): void {
    if (link.done) return;
    link.done = true; link.queue = [];
    if (this.links.get(deviceId) === link) this.links.delete(deviceId);
    link.connection.onconnectionstatechange = null; link.connection.close();
    this.events.closed(link.peer ?? { deviceId, send: () => {}, close: () => {} });
  }
}
