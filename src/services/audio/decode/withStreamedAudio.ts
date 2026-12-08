// An import needs the audio of a long recording twice at the same time, for the audio proxy and for the
// waveform. Both read one decoded stream: the faster reader waits for the slower one, so no section has to
// be decoded again. A reader that comes too late for the beginning gets a stream of its own.

import { Logger } from '../../logger';
import { isCancellationError } from './errors';
import { sourceAudioDecodeIdentity } from './sourceAudioIdentity';
import { CACHED_SECTIONS, openStreamedAudio, type AudioSection, type StreamedAudio } from './streamedAudio';

const log = Logger.create('StreamedAudio');

/** The stream keeps the sections from the one before the slowest reader (blocks overlap) to the one after the fastest. */
const MAX_SECTIONS_AHEAD = CACHED_SECTIONS - 3;

interface SharedStream {
  opened: Promise<StreamedAudio | null>;
  readers: Set<StreamedAudioReader>;
  wake: Set<() => void>;
  abort: AbortController;
}

const streams = new Map<string, SharedStream>();

/** One consumer's walk through a shared stream, described like the AudioBuffer of the whole recording. */
export class StreamedAudioReader {
  /** The furthest section this reader asked for. */
  position = 0;
  private closed = false;
  private audio: StreamedAudio | null = null;
  readonly stream: SharedStream;

  constructor(stream: SharedStream) {
    this.stream = stream;
    stream.readers.add(this);
  }

  attach(audio: StreamedAudio): void { this.audio = audio; }
  get sampleRate(): number { return this.audio!.sampleRate; }
  get numberOfChannels(): number { return this.audio!.numberOfChannels; }
  get length(): number { return this.audio!.length; }
  get duration(): number { return this.audio!.duration; }
  get sectionCount(): number { return this.audio!.sectionCount; }

  async readSection(index: number): Promise<AudioSection> {
    if (index > this.position) {
      this.position = index;
      this.wakeAll();
    }
    while (!this.closed && [...this.stream.readers].some(reader => index - reader.position > MAX_SECTIONS_AHEAD)) {
      await new Promise<void>(resolve => { this.stream.wake.add(resolve); });
    }
    if (this.closed) throw new DOMException('Audio reader closed', 'AbortError');
    return this.audio!.readSection(index);
  }

  copyFromChannel(destination: Float32Array<ArrayBuffer>, channel: number, offset: number): Promise<void> {
    return this.audio!.copyFromChannel(destination, channel, offset, index => this.readSection(index));
  }

  close(): void {
    this.closed = true;
    this.stream.readers.delete(this);
    this.wakeAll();
    if (this.stream.readers.size === 0) this.stream.abort.abort();
  }

  private wakeAll(): void {
    const waiting = [...this.stream.wake];
    this.stream.wake.clear();
    waiting.forEach(resolve => resolve());
  }
}

function openStream(file: File): SharedStream {
  const abort = new AbortController();
  const context = new AudioContext();
  const opened = openStreamedAudio(file, { context, signal: abort.signal });
  // The last reader to leave ends the stream.
  abort.signal.addEventListener('abort', () => {
    void opened.then(audio => audio?.dispose(), () => undefined).then(() => context.close()).catch(() => undefined);
  }, { once: true });
  return { opened, readers: new Set(), wake: new Set(), abort };
}

function joinStream(file: File, key: string | null): StreamedAudioReader {
  const current = key ? streams.get(key) : undefined;
  if (current && !current.abort.signal.aborted && [...current.readers].every(reader => reader.position < CACHED_SECTIONS - 1)) {
    return new StreamedAudioReader(current);
  }
  const stream = openStream(file);
  if (key) {
    streams.set(key, stream);
    stream.abort.signal.addEventListener('abort', () => { if (streams.get(key) === stream) streams.delete(key); }, { once: true });
  }
  return new StreamedAudioReader(stream);
}

/**
 * Runs `work` with the audio of a long recording decoded while it is read. Null when the recording
 * does not qualify or streaming failed on the way; the caller then decodes it whole.
 */
export async function withStreamedAudio<T>(
  file: File,
  work: (audio: StreamedAudioReader) => Promise<T>,
  signal?: AbortSignal,
): Promise<T | null> {
  if (typeof AudioDecoder === 'undefined' || typeof AudioContext === 'undefined') return null;
  const key = await sourceAudioDecodeIdentity(file);
  signal?.throwIfAborted();
  let reader: StreamedAudioReader | null = null;
  try {
    reader = joinStream(file, key);
    const audio = await reader.stream.opened;
    signal?.throwIfAborted();
    if (!audio) return null;
    reader.attach(audio);
    const result = await work(reader);
    // The waveform keeps its preview when the pyramid fails; a decode failure still needs the whole decode.
    if (audio.failure) throw audio.failure;
    return result;
  } catch (error) {
    signal?.throwIfAborted();
    if (isCancellationError(error)) throw error;
    log.info('Could not decode the recording while reading it; decoding it whole', { file: file.name, error });
    return null;
  } finally {
    reader?.close();
  }
}
