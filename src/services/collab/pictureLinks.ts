import type { IceServer } from '../../collab/room/roomProtocol';
import type { ProgramTapHandle } from '../liveStream/streamTypes';
import { Logger } from '../logger';
import type { JsonValue } from '../project/repository/contracts';

const log = Logger.create('PictureLinks');
type Part =
  | { want: true; missing?: string[] }
  | { offer: string }
  | { answer: string }
  | { candidate: RTCIceCandidateInit }
  | { bye: true }
  | { failed: true };
interface Line {
  connection: RTCPeerConnection;
  candidates: RTCIceCandidateInit[];
}
export interface PictureSource {
  open(): Promise<ProgramTapHandle>;
  /** Changes when the picture needs another size. */ shape(): string;
  /** Messages beside the picture. */ channel?(channel: RTCDataChannel): void;
  /** Who receives the picture now. */ watchers?(devices: string[]): void;
}
export type PictureState =
  | { state: 'connecting' }
  | { state: 'live'; stream: MediaStream }
  | { state: 'ended' }
  | /** The networks allow no direct line. */ { state: 'unreachable' };
/** Names of the signals, so that a device can send one picture and watch another on the same room. */
type Names = 'picture' | 'stage-host' | 'stage-view';
const CONNECT_MS = 15_000,
  STAGE_MS = 50_000,
  SHAPE_MS = 1000,
  MAX_BITRATE = 6_000_000;

/** The running programme picture, sent from one device to those who watch it. Always direct, never through the relay. */
export class PictureLinks {
  private readonly lines = new Map<string, Line>();
  private readonly sendSignal: (to: string, data: JsonValue) => void;
  private readonly source: PictureSource | null;
  private readonly names: { sends: Names; hears: Names };
  private iceServers: IceServer[] = [];
  private tap: { handle: ProgramTapHandle; shape: string } | null = null;
  private opening: Promise<ProgramTapHandle> | null = null;
  private timer: ReturnType<typeof setInterval> | null = null;
  private watched: {
    device: string;
    changed(state: PictureState): void;
    channel?(channel: RTCDataChannel): void;
    timer: ReturnType<typeof setTimeout>;
  } | null = null;
  constructor(
    signal: (to: string, data: JsonValue) => void,
    source: PictureSource | null = null,
    names: { sends: Names; hears: Names } = { sends: 'picture', hears: 'picture' },
  ) {
    this.sendSignal = signal;
    this.source = source;
    this.names = names;
  }
  static isSignal(data: JsonValue, name: Names = 'picture'): boolean {
    return !!data && typeof data === 'object' && name in data;
  }
  /** The media a device asks a picture for; null when this is another signal. */
  static wanted(data: JsonValue, name: Names): string[] | null {
    const part = (data as Record<string, Part>)[name]!;
    return 'want' in part ? (part.missing ?? []) : null;
  }
  configure(iceServers: readonly IceServer[]): void {
    this.iceServers = iceServers.flatMap(server => {
      const urls = [server.urls].flat().filter(url => !/^turns?:/i.test(url));
      return urls.length ? [{ urls }] : [];
    });
  }
  watch(
    device: string,
    changed: (state: PictureState) => void,
    stage?: { missing: string[]; channel(channel: RTCDataChannel): void },
  ): void {
    this.unwatch();
    this.watched = {
      device,
      changed,
      channel: stage?.channel,
      timer: setTimeout(() => this.failed(device), stage ? STAGE_MS : CONNECT_MS),
    };
    changed({ state: 'connecting' });
    this.send(device, { want: true, ...(stage ? { missing: stage.missing } : {}) });
  }
  unwatch(): void {
    const { watched } = this;
    if (!watched) return;
    this.watched = null;
    clearTimeout(watched.timer);
    this.send(watched.device, { bye: true });
    this.close(watched.device);
  }
  /** The other device left the room. */
  gone(device: string): void {
    if (this.watched?.device === device) {
      const { changed } = this.watched;
      this.watched = null;
      changed({ state: 'ended' });
    }
    this.close(device);
  }
  connected(): string[] {
    return [...this.lines.keys()];
  }
  dispose(): void {
    this.unwatch();
    for (const device of [...this.lines.keys()]) {
      this.send(device, { bye: true });
      this.close(device);
    }
  }

  signal(from: string, data: JsonValue): void {
    const picture = (data as unknown as Record<Names, Part>)[this.names.hears];
    void this.handle(from, picture).catch(error => {
      log.warn('The live picture could not be connected', error);
      this.close(from);
      this.send(from, { failed: true });
    });
  }
  private async handle(from: string, part: Part): Promise<void> {
    if ('want' in part) {
      if (this.source) await this.sendPicture(from);
      else this.send(from, { failed: true });
      return;
    }
    if ('bye' in part) {
      if (this.watched?.device === from) this.gone(from);
      else this.close(from);
      return;
    }
    if ('failed' in part) {
      this.failed(from);
      return;
    }
    if ('offer' in part) {
      if (this.watched?.device !== from) return;
      const line = this.line(from),
        { connection } = line;
      connection.ontrack = event => {
        const { watched } = this;
        if (watched?.device !== from) return;
        clearTimeout(watched.timer);
        watched.changed({ state: 'live', stream: event.streams[0] ?? new MediaStream([event.track]) });
      };
      connection.ondatachannel = ({ channel }) => {
        if (this.watched?.device === from) this.watched.channel?.(channel);
      };
      await this.describe(line, { type: 'offer', sdp: part.offer });
      const answer = await connection.createAnswer();
      await connection.setLocalDescription(answer);
      this.send(from, { answer: answer.sdp! });
      return;
    }
    const line = this.lines.get(from);
    if (!line) return;
    if ('answer' in part) await this.describe(line, { type: 'answer', sdp: part.answer });
    else if (line.connection.remoteDescription)
      await line.connection
        .addIceCandidate(part.candidate)
        .catch(error => log.debug('Connection candidate not usable', error));
    else line.candidates.push(part.candidate);
  }
  private async sendPicture(to: string): Promise<void> {
    const line = this.line(to),
      { connection } = line,
      { stream } = await this.openTap();
    if (this.lines.get(to) !== line) {
      this.closeUnused();
      return;
    }
    for (const track of stream.getTracks()) {
      const sender = connection.addTrack(track, stream);
      if (track.kind !== 'video') continue;
      const parameters = sender.getParameters();
      if (parameters.encodings?.[0]) {
        parameters.encodings[0].maxBitrate = MAX_BITRATE;
        await sender.setParameters(parameters).catch(() => {});
      }
    }
    if (this.source?.channel) this.source.channel(connection.createDataChannel('stage'));
    const offer = await connection.createOffer();
    await connection.setLocalDescription(offer);
    this.send(to, { offer: offer.sdp! });
  }
  private async openTap(): Promise<ProgramTapHandle> {
    if (this.tap) return this.tap.handle;
    const shape = this.source!.shape(),
      handle = await (this.opening ??= this.source!.open().finally(() => {
        this.opening = null;
      }));
    this.tap ??= { handle, shape };
    this.timer ??= setInterval(() => {
      if (!this.tap || this.tap.shape === this.source!.shape()) return;
      const watchers = this.connected();
      this.closeTap();
      for (const device of watchers)
        void this.sendPicture(device).catch(error => log.warn('The live picture could not change its size', error));
    }, SHAPE_MS);
    return this.tap.handle;
  }
  private closeTap(): void {
    this.tap?.handle.close();
    this.tap = null;
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
  }
  private closeUnused(): void {
    if (!this.lines.size) this.closeTap();
  }
  private failed(device: string): void {
    const { watched } = this;
    if (watched?.device === device) {
      this.watched = null;
      clearTimeout(watched.timer);
      watched.changed({ state: 'unreachable' });
    }
    this.close(device);
  }
  private line(device: string): Line {
    this.lines.get(device)?.connection.close();
    const connection = new RTCPeerConnection({ iceServers: this.iceServers }),
      line: Line = { connection, candidates: [] };
    this.lines.set(device, line);
    this.tellWatchers();
    connection.onicecandidate = event => {
      if (event.candidate) this.send(device, { candidate: event.candidate.toJSON() });
    };
    connection.onconnectionstatechange = () => {
      if (this.lines.get(device) === line && connection.connectionState === 'failed') this.failed(device);
    };
    return line;
  }
  private async describe(line: Line, description: RTCSessionDescriptionInit): Promise<void> {
    await line.connection.setRemoteDescription(description);
    for (const candidate of line.candidates.splice(0))
      await line.connection
        .addIceCandidate(candidate)
        .catch(error => log.debug('Connection candidate not usable', error));
  }
  private close(device: string): void {
    const line = this.lines.get(device);
    if (!line) return;
    this.lines.delete(device);
    line.connection.onconnectionstatechange = null;
    line.connection.close();
    this.closeUnused();
    this.tellWatchers();
  }
  private tellWatchers(): void {
    this.source?.watchers?.(this.connected());
  }
  private send(to: string, picture: Part): void {
    this.sendSignal(to, { [this.names.sends]: picture } as unknown as JsonValue);
  }
}
