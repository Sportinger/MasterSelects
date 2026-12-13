import type { JsonValue } from '../../project/repository/contracts';
import type { IceServer, RelayState } from '../../../collab/room/roomProtocol';
import type { PeerChannel } from '../../../collab/room/RoomClient';
import type { ExportAsk } from '../stage/sharedExport';
import type { TransferMeter } from './transferMeter';
import { PeerLinks, type RelayEvents } from '../peerLinks';

/** `info`: what a device can offer. `piece`: a preview piece. `original`: bytes of the file itself; through the relay only small files without a preview version. */
export type MediaAsk =
  | { kind: 'info'; media: string }
  | { kind: 'piece'; media: string; version: string; index: number }
  | {
      kind: 'original';
      media: string;
      start: number;
      end: number;
      /** Of the whole file, so both sides can show how far it is. */ size?: number;
      /** Of a numbered 3D sequence. */ frame?: number;
      /** Bytes of the frames before this one. */ before?: number;
    }
  | { kind: 'artifact'; id: string }
  | ExportAsk;
export const isExportAsk = (ask: MediaAsk): ask is ExportAsk => ask.kind.startsWith('export');
export interface MediaReply {
  data?: JsonValue;
  bytes?: Uint8Array<ArrayBuffer>;
}
/** `direct` is false when the line runs through the relay. */
export type MediaAnswerer = (ask: MediaAsk, direct: boolean, device?: string) => Promise<MediaReply | null>;
type Message = { id: number; ask: MediaAsk } | { id: number; data: JsonValue | null; bytes: boolean };
type Signal = { media: JsonValue } | { media: 'call' };
interface Waiting {
  device: string;
  ask: MediaAsk;
  done(reply: MediaReply | null): void;
  data?: JsonValue | undefined;
}
const DIRECT = new Set<MediaAsk['kind']>(['original', 'info', 'export', 'export-part']);
const ID_BYTES = 4;
const ASK_MS = 60_000,
  OPEN_MS = 12_000;

/** Media lines between the devices of a room. Separate from the edits, so a large file never delays a cut. */
export class MediaExchange {
  private readonly links: PeerLinks;
  private readonly self: string;
  private readonly answer: MediaAnswerer;
  private readonly sendSignal: (to: string, signal: JsonValue) => void;
  private readonly open = new Map<string, PeerChannel>();
  private readonly opening = new Map<string, Set<(channel: PeerChannel | null) => void>>();
  private readonly waiting = new Map<number, Waiting>();
  /** The answer whose bytes are arriving, by device. */
  private readonly arriving = new Map<string, { ask: MediaAsk; got: number }>();
  private readonly meter: TransferMeter;
  private readonly mediaAllowed: () => Promise<boolean>;
  private next = 1;
  constructor(
    self: string,
    answer: MediaAnswerer,
    signal: (to: string, data: JsonValue) => void,
    relay: RelayEvents,
    meter: TransferMeter,
    mediaAllowed: () => Promise<boolean>,
  ) {
    this.meter = meter;
    this.mediaAllowed = mediaAllowed;
    this.self = self;
    this.answer = answer;
    this.sendSignal = (to, media) => signal(to, { media });
    this.links = new PeerLinks(
      {
        opened: channel => {
          this.open.set(channel.deviceId, channel);
          this.settle(channel.deviceId, channel);
        },
        closed: channel => {
          if (this.open.get(channel.deviceId) === channel) this.open.delete(channel.deviceId);
          else if (this.open.has(channel.deviceId)) return;
          if (!this.links.has(channel.deviceId)) this.settle(channel.deviceId, null);
          for (const [id, waiting] of this.waiting)
            if (waiting.device === channel.deviceId) {
              this.waiting.delete(id);
              waiting.done(null);
            }
        },
        message: (channel, message) => this.message(channel, message as unknown as Message),
        part: ({ deviceId }, part, first) => {
          if (first) {
            const ask = this.waiting.get(new DataView(part.buffer, part.byteOffset).getUint32(0))?.ask;
            if (ask) this.arriving.set(deviceId, { ask, got: 0 });
            else this.arriving.delete(deviceId);
          }
          const answer = this.arriving.get(deviceId),
            count = part.length - (first ? ID_BYTES : 0);
          if (answer) {
            answer.got += count;
            meter.moved('in', deviceId, answer.ask, count, answer.got, this.links.isRelayed(deviceId));
          }
        },
        bytes: (_channel, bytes) => {
          const id = new DataView(bytes.buffer, bytes.byteOffset).getUint32(0),
            waiting = this.waiting.get(id);
          this.waiting.delete(id);
          waiting?.done({ data: waiting.data, bytes: bytes.slice(ID_BYTES) });
        },
      },
      this.sendSignal,
      relay,
    );
  }
  static isSignal(data: JsonValue): data is Signal {
    return !!data && typeof data === 'object' && 'media' in data;
  }
  signal(from: string, { media }: Signal): void {
    if (media === 'call') {
      if (!this.links.has(from)) this.links.connect(from);
    } else this.links.signal(from, media);
  }
  configure(iceServers: IceServer[], relay: RelayState): void {
    this.links.configure(iceServers, relay);
  }
  hangUp(): void {
    this.links.closeAll();
  }
  dispose(): void {
    this.links.dispose();
    for (const { done } of this.waiting.values()) done(null);
    this.waiting.clear();
    this.meter.dispose();
  }

  async ask(device: string, ask: MediaAsk): Promise<MediaReply | null> {
    if (!isExportAsk(ask) && !(await this.mediaAllowed())) return null;
    const channel = await this.line(device);
    if (!channel) return null;
    const id = this.next++,
      answered = this.meter.waiting(device, ask);
    return new Promise(resolve => {
      const timer = setTimeout(() => {
        this.waiting.delete(id);
        answered();
        resolve(null);
      }, ASK_MS);
      this.waiting.set(id, {
        device,
        ask,
        done: reply => {
          clearTimeout(timer);
          answered();
          resolve(reply);
        },
      });
      this.send(channel, { id, ask });
    });
  }
  /** A line to this device is open. */
  reaches(device: string): boolean {
    return this.open.has(device);
  }
  /** True when the line to this device runs through the relay. */
  relayed(device: string): boolean {
    return this.links.isRelayed(device);
  }
  private send(channel: PeerChannel, message: Message): void {
    channel.send(message as never);
  }
  private settle(device: string, channel: PeerChannel | null): void {
    const calls = this.opening.get(device);
    this.opening.delete(device);
    for (const call of calls ?? []) call(channel);
  }
  private line(device: string): Promise<PeerChannel | null> {
    const open = this.open.get(device);
    if (open) return Promise.resolve(open);
    return new Promise(resolve => {
      const calls = this.opening.get(device);
      if (calls) {
        calls.add(resolve);
        return;
      }
      this.opening.set(device, new Set([resolve]));
      setTimeout(() => {
        if (this.opening.get(device)?.has(resolve)) this.settle(device, null);
      }, OPEN_MS);
      // Always the same side calls, so two devices that need each other do not call at cross purposes.
      if (this.links.has(device)) return;
      if (this.self < device) this.links.connect(device);
      else this.sendSignal(device, 'call');
    });
  }
  private message(channel: PeerChannel, message: Message): void {
    if (!('ask' in message)) {
      const waiting = this.waiting.get(message.id);
      if (!waiting) return;
      if (message.bytes) {
        waiting.data = message.data ?? undefined;
        return;
      }
      this.waiting.delete(message.id);
      waiting.done(message.data === null ? null : { data: message.data });
      return;
    }
    const { id, ask } = message;
    void (async () => {
      if (!isExportAsk(ask) && !(await this.mediaAllowed())) {
        this.send(channel, { id, data: null, bytes: false });
        return;
      }
      const reply = await this.answer(
        ask,
        !DIRECT.has(ask.kind) || !(await this.links.usesRelay(channel.deviceId)),
        channel.deviceId,
      ).catch(() => null);
      this.send(channel, { id, data: reply?.data ?? null, bytes: !!reply?.bytes });
      if (!reply?.bytes) return;
      const bytes = new Uint8Array(reply.bytes.length + ID_BYTES);
      new DataView(bytes.buffer).setUint32(0, id);
      bytes.set(reply.bytes, ID_BYTES);
      let sent = -ID_BYTES;
      channel.sendBytes!(bytes, count => {
        const before = Math.max(0, sent);
        sent += count;
        this.meter.moved('out', channel.deviceId, ask, sent - before, sent, this.links.isRelayed(channel.deviceId));
      });
    })();
  }
}
