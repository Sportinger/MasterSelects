import { Logger } from '../logger';

const log = Logger.create('RemoteFile');
/** Bytes that live on another device. `read` may return less than asked for, but at least one byte. */
export interface RemoteBytes { id: string; name: string; type: string; size: number; read(start: number, end: number): Promise<Uint8Array<ArrayBuffer>> }

async function readAll(source: RemoteBytes, start: number, end: number): Promise<Uint8Array<ArrayBuffer>> {
  const result = new Uint8Array(end - start);
  for (let at = start; at < end;) { const part = await source.read(at, end); if (!part.length) throw new Error('The other device sent no data'); result.set(part, at - start); at += part.length; }
  return result;
}
class RemoteSlice extends Blob {
  private readonly source: RemoteBytes; private readonly from: number; private readonly to: number;
  constructor(source: RemoteBytes, from: number, to: number, type: string) { super([], { type }); this.source = source; this.from = from; this.to = to; }
  override get size(): number { return this.to - this.from; }
  override arrayBuffer(): Promise<ArrayBuffer> { return readAll(this.source, this.from, this.to).then(bytes => bytes.buffer); }
  override async text(): Promise<string> { return new TextDecoder().decode(await this.arrayBuffer()); }
  override stream(): ReadableStream<Uint8Array<ArrayBuffer>> {
    const { source, to } = this; let at = this.from;
    return new ReadableStream({ async pull(controller) { if (at >= to) { controller.close(); return; } const part = await source.read(at, to); at += part.length; controller.enqueue(part); } }, { highWaterMark: 0 });
  }
  override slice(start = 0, end = this.size, type = ''): Blob { const at = (value: number) => Math.min(this.to, Math.max(this.from, (value < 0 ? this.to : this.from) + value)); return new RemoteSlice(this.source, at(start), Math.max(at(start), at(end)), type); }
}
/**
 * A file on another device that can be read and played like a local one. It cannot be handed to a worker: a copy
 * of it there is empty. Work that reads whole files (hashing, waveforms, copies) leaves it alone.
 */
export class RemoteFile extends File {
  readonly remote: RemoteBytes;
  constructor(remote: RemoteBytes) { super([], remote.name, { type: remote.type }); this.remote = remote; }
  override get size(): number { return this.remote.size; }
  private all(): Blob { return new RemoteSlice(this.remote, 0, this.remote.size, this.remote.type); }
  override slice(start?: number, end?: number, type?: string): Blob { return this.all().slice(start, end, type); }
  override arrayBuffer(): Promise<ArrayBuffer> { return this.all().arrayBuffer(); }
  override text(): Promise<string> { return this.all().text(); }
  override stream(): ReadableStream<Uint8Array<ArrayBuffer>> { return this.all().stream(); }
}
const isRemoteFile = (file: unknown): file is RemoteFile => file instanceof RemoteFile;
const copies = new WeakSet<File>();
/** A smaller copy that only shows what the original on another device looks like. */
export function markStandIn(file: File): File { copies.add(file); return file; }
/** Not the original: never hash, copy, analyse or export it as if it were. */
export const isStandIn = (file: unknown): boolean => isRemoteFile(file) || file instanceof File && copies.has(file);

const PAGE = crypto.randomUUID(), served = new Map<string, RemoteBytes>();
let ready: Promise<boolean> | null = null;
/** Makes URLs of remote files work. False: this browser or page offers no way to do that. */
export function prepareRemoteFiles(): Promise<boolean> {
  return ready ??= (async () => {
    if (!('serviceWorker' in navigator)) return false;
    try {
      await navigator.serviceWorker.register('/collab-media-sw.js');
      await navigator.serviceWorker.ready;
      if (!navigator.serviceWorker.controller) await new Promise<void>((resolve, reject) => { const timer = setTimeout(() => reject(new Error('The media worker did not start')), 10_000); navigator.serviceWorker.addEventListener('controllerchange', () => { clearTimeout(timer); resolve(); }, { once: true }); });
    } catch (error) { log.warn('Media of other devices cannot be played here', error); ready = null; return false; }
    const line = new BroadcastChannel(`collab-media:${PAGE}`);
    line.onmessage = ({ data }: MessageEvent<{ ask?: string; id: string; start: number; end: number | null; whole: boolean }>) => {
      if (!data.ask) return;
      const source = served.get(data.id), { ask } = data;
      if (!source || data.start >= source.size) { line.postMessage({ answer: ask }); return; }
      const end = Math.min(data.end ?? source.size, source.size);
      (data.whole ? readAll(source, 0, source.size) : source.read(data.start, end)).then(bytes => line.postMessage({ answer: ask, bytes, size: source.size, type: source.type }),
        error => { log.debug('A piece of remote media is missing', error); line.postMessage({ answer: ask }); });
    };
    // Every place that turns a file into a URL gets one that works for remote files too.
    const create = URL.createObjectURL.bind(URL);
    URL.createObjectURL = object => {
      if (!isRemoteFile(object)) return create(object);
      served.set(object.remote.id, object.remote);
      return `${location.origin}/collab-media/${PAGE}/${object.remote.id}`;
    };
    return true;
  })();
}
