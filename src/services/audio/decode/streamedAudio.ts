// The audio of a long MP4/MOV/M4A recording, decoded while it is read.
//
// decodeAudioData returns the whole recording as 32-bit float PCM: 1.4 GB for one hour of stereo.
// The audio proxy and the waveform only walk through it, so this decodes the packets in one
// continuous pass (WebCodecs) and hands out the same samples a minute at a time. The pass always
// starts at the first packet: AAC fills some bands with pseudo-random noise, and a decoder that
// starts in the middle would draw other noise than decodeAudioData does.
//
// When the AudioContext has another sample rate, each section is converted by decodeAudioData
// itself, with some audio around it and a start where input and output samples coincide.
//
// Before anything is handed out, the first seconds and the length are compared with what
// decodeAudioData makes of the same packets. If they differ, the caller decodes the recording whole.

import { AAC_FRAME, buildAacExcerpt, readAacTrack, type AacTrack } from './aacTrack';
import { copyChunks, readMp4Movie } from './mp4AudioTables';

/** Shorter recordings are decoded whole; 20 minutes of stereo are 460 MB of PCM. */
export const STREAMED_AUDIO_MIN_SECONDS = 20 * 60;
const SECTION_SECONDS = 60;
/** Audio given to the sample-rate converter around a section; it looks at 32 samples at most. */
const MARGIN_SECONDS = 0.1;
const HEAD_CHECK_SECONDS = 20;
const TAIL_CHECK_PACKETS = 64;
/** A cut-off file ends abruptly for the converter; the head check stops this many samples earlier. */
const CHECK_EDGE_FRAMES = 1024;
/** A third of a step of 16-bit audio; rounding in the converter stays a hundred times below. */
const MAX_DIFFERENCE = 1e-5;
const BATCH_PACKETS = 512;
/** Enough for two readers that stay close together (withStreamedAudio). */
export const CACHED_SECTIONS = 5;

export class AudioStreamError extends Error {
  constructor(message: string, options?: ErrorOptions) {
    super(message, options);
    this.name = 'AudioStreamError';
  }
}

type DecodeContext = Pick<BaseAudioContext, 'decodeAudioData' | 'sampleRate'>;
type Planes = Float32Array<ArrayBuffer>[];
interface Block { start: number; filled: number; planes: Planes }

/** Decoded media samples in order. Reading backwards starts again at the first packet. */
class AacPacketStream {
  private readonly file: Blob;
  private readonly track: AacTrack;
  private readonly signal: AbortSignal | undefined;
  private decoder: AudioDecoder | null = null;
  private failure: unknown = null;
  private blocks: Block[] = [];
  private nextPacket = 0;
  private decodedEnd = 0;

  constructor(file: Blob, track: AacTrack, signal?: AbortSignal) {
    this.file = file;
    this.track = track;
    this.signal = signal;
  }

  async read(from: number, to: number): Promise<Planes> {
    if (!this.decoder || from < (this.blocks[0]?.start ?? this.decodedEnd)) this.restart();
    while (this.decodedEnd < to) {
      this.signal?.throwIfAborted();
      if (this.failure) throw new AudioStreamError('the audio decoder stopped', { cause: this.failure });
      this.blocks = this.blocks.filter(block => block.filled < block.planes[0]!.length || block.start + block.filled > from);
      if (this.nextPacket < this.track.packets.length) await this.feed();
      else {
        await this.decoder!.flush();
        if (this.decodedEnd < to) throw new AudioStreamError(`the audio ends at sample ${this.decodedEnd} instead of ${to}`);
      }
    }
    const planes = Array.from({ length: this.track.channels }, () => new Float32Array(to - from));
    for (const block of this.blocks) {
      const start = Math.max(from, block.start);
      const end = Math.min(to, block.start + block.filled);
      if (start < end) planes.forEach((plane, channel) => plane.set(block.planes[channel]!.subarray(start - block.start, end - block.start), start - from));
    }
    return planes;
  }

  dispose(): void {
    if (this.decoder && this.decoder.state !== 'closed') this.decoder.close();
    this.decoder = null;
    this.blocks = [];
  }

  private restart(): void {
    this.dispose();
    this.failure = null;
    this.nextPacket = 0;
    this.decodedEnd = 0;
    const decoder = new AudioDecoder({
      output: frame => {
        try {
          if (this.decoder === decoder) this.store(frame);
        } catch (error) {
          this.failure ??= error;
        } finally {
          frame.close();
        }
      },
      error: error => { if (this.decoder === decoder) this.failure ??= error; },
    });
    this.decoder = decoder;
    const { sampleRate, channels, config } = this.track;
    decoder.configure({ codec: 'mp4a.40.2', sampleRate, numberOfChannels: channels, description: config });
  }

  private store(frame: AudioData): void {
    const { channels, sampleRate } = this.track;
    const frames = frame.numberOfFrames;
    if (frame.numberOfChannels !== channels || frame.sampleRate !== sampleRate || frames > AAC_FRAME) {
      throw new AudioStreamError(`unexpected audio: ${frame.numberOfChannels} channels, ${frame.sampleRate} Hz, ${frames} samples`);
    }
    let block = this.blocks.at(-1);
    if (!block || block.filled + frames > block.planes[0]!.length) {
      if (block) block.planes = block.planes.map(plane => plane.subarray(0, block!.filled));
      block = { start: this.decodedEnd, filled: 0, planes: Array.from({ length: channels }, () => new Float32Array(BATCH_PACKETS * AAC_FRAME)) };
      this.blocks.push(block);
    }
    block.planes.forEach((plane, planeIndex) => {
      frame.copyTo(plane.subarray(block.filled, block.filled + frames), { planeIndex, format: 'f32-planar' });
    });
    block.filled += frames;
    this.decodedEnd += frames;
  }

  private async feed(): Promise<void> {
    const decoder = this.decoder!;
    const packets = this.track.packets.slice(this.nextPacket, this.nextPacket + BATCH_PACKETS);
    const bytes = new Uint8Array(packets.reduce((sum, packet) => sum + packet.size, 0));
    await copyChunks(this.file, packets, bytes, 0, this.signal);
    if (this.failure || decoder.state !== 'configured') throw new AudioStreamError('the audio decoder stopped', { cause: this.failure });
    let at = 0;
    for (const packet of packets) {
      const timestamp = Math.round(this.nextPacket * AAC_FRAME * 1e6 / this.track.sampleRate);
      decoder.decode(new EncodedAudioChunk({ type: 'key', timestamp, data: bytes.subarray(at, at + packet.size) }));
      at += packet.size;
      this.nextPacket += 1;
    }
    while (decoder.decodeQueueSize > 0 && !this.failure && decoder.state === 'configured') {
      // The timer covers a decoder that failed and therefore never reports progress.
      await new Promise<void>(resolve => {
        const timer = setTimeout(resolve, 250);
        decoder.addEventListener('dequeue', () => { clearTimeout(timer); resolve(); }, { once: true });
      });
    }
  }
}

/** The samples as a 32-bit float WAV, which decodeAudioData only has to convert to its rate. */
function floatWav(planes: Planes, sampleRate: number): ArrayBuffer {
  const channels = planes.length;
  const frames = planes[0]!.length;
  const dataBytes = frames * channels * 4;
  const view = new DataView(new ArrayBuffer(44 + dataBytes));
  const text = (at: number, value: string) => { for (let index = 0; index < 4; index += 1) view.setUint8(at + index, value.charCodeAt(index)); };
  text(0, 'RIFF'); view.setUint32(4, 36 + dataBytes, true); text(8, 'WAVE');
  text(12, 'fmt '); view.setUint32(16, 16, true);
  view.setUint16(20, 3, true);
  view.setUint16(22, channels, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * channels * 4, true);
  view.setUint16(32, channels * 4, true);
  view.setUint16(34, 32, true);
  text(36, 'data'); view.setUint32(40, dataBytes, true);
  const samples = new Float32Array(view.buffer, 44);
  planes.forEach((plane, channel) => {
    for (let frame = 0, at = channel; frame < frames; frame += 1, at += channels) samples[at] = plane[frame]!;
  });
  return view.buffer as ArrayBuffer;
}

function greatestCommonDivisor(left: number, right: number): number {
  return right === 0 ? left : greatestCommonDivisor(right, left % right);
}

export interface AudioSection { start: number; channels: Planes }

export interface StreamedAudioOptions {
  context: DecodeContext;
  signal?: AbortSignal;
  minSeconds?: number;
  sectionSeconds?: number;
}

/** Described like the AudioBuffer of the whole recording, but read asynchronously. */
export class StreamedAudio {
  readonly sampleRate: number;
  readonly numberOfChannels: number;
  readonly length: number;
  readonly duration: number;
  readonly sectionCount: number;
  /** Set when a section could not be decoded, also if the reader handled the error itself. */
  failure: unknown = null;
  private readonly track: AacTrack;
  private readonly context: DecodeContext;
  private readonly stream: AacPacketStream;
  /** Input and output samples after which both rates coincide again. */
  private readonly inputGrid: number;
  private readonly outputGrid: number;
  private readonly sectionUnits: number;
  private readonly marginUnits: number;
  private readonly cache = new Map<number, Promise<AudioSection>>();
  private queue: Promise<unknown> = Promise.resolve();
  private disposed = false;

  constructor(file: Blob, track: AacTrack, options: StreamedAudioOptions) {
    this.track = track;
    this.context = options.context;
    this.stream = new AacPacketStream(file, track, options.signal);
    this.sampleRate = options.context.sampleRate;
    this.numberOfChannels = track.channels;
    const divisor = greatestCommonDivisor(track.sampleRate, this.sampleRate);
    this.inputGrid = track.sampleRate / divisor;
    this.outputGrid = this.sampleRate / divisor;
    this.sectionUnits = Math.ceil((options.sectionSeconds ?? SECTION_SECONDS) * divisor);
    this.marginUnits = Math.ceil(MARGIN_SECONDS * divisor);
    this.length = this.convertedLength(track.editEnd - track.editStart);
    this.duration = this.length / this.sampleRate;
    this.sectionCount = Math.ceil(this.length / (this.sectionUnits * this.outputGrid));
  }

  /** Sections come in order without extra work; an earlier one decodes the recording from its start again. */
  readSection(index: number): Promise<AudioSection> {
    const section = this.loadSection(index);
    // The next section is decoded while the reader works on this one.
    void section.then(() => { if (!this.disposed && index + 1 < this.sectionCount) void this.loadSection(index + 1); }, () => undefined);
    return section;
  }

  private loadSection(index: number): Promise<AudioSection> {
    const cached = this.cache.get(index);
    if (cached) return cached;
    const section = this.queue.then(() => {
      if (this.disposed) throw new AudioStreamError('the recording is no longer read');
      return this.decodeSection(index);
    });
    this.queue = section.catch(() => undefined);
    this.cache.set(index, section);
    section.catch((error: unknown) => {
      this.failure ??= error;
      if (this.cache.get(index) === section) this.cache.delete(index);
    });
    while (this.cache.size > CACHED_SECTIONS) this.cache.delete(this.cache.keys().next().value!);
    return section;
  }

  async copyFromChannel(
    destination: Float32Array<ArrayBuffer>, channel: number, offset: number,
    readSection = (index: number) => this.readSection(index),
  ): Promise<void> {
    for (let done = 0; done < destination.length && offset + done < this.length;) {
      const position = offset + done;
      const section = await readSection(Math.floor(position / (this.sectionUnits * this.outputGrid)));
      const from = position - section.start;
      const samples = section.channels[channel]!.subarray(from, from + destination.length - done);
      destination.set(samples, done);
      done += samples.length;
    }
  }

  dispose(): void {
    this.disposed = true;
    this.stream.dispose();
    this.cache.clear();
  }

  /** Throws AudioStreamError unless decodeAudioData agrees on the first seconds and on the end. */
  async verify(file: Blob, signal?: AbortSignal): Promise<void> {
    const { track } = this;
    const headEnd = Math.min(track.editEnd, track.editStart + HEAD_CHECK_SECONDS * track.sampleRate);
    const lastHeadPacket = Math.min(track.packets.length, Math.ceil(headEnd / AAC_FRAME) + 1);
    const head = await this.context.decodeAudioData(await buildAacExcerpt(file, track, 0, lastHeadPacket, track.editStart, headEnd, signal));
    if (head.numberOfChannels !== this.numberOfChannels) throw new AudioStreamError(`decodeAudioData returns ${head.numberOfChannels} channels instead of ${this.numberOfChannels}`);
    const { channels } = await this.readSection(0);
    let difference = 0;
    let peak = 0;
    channels.forEach((samples, channel) => {
      const expected = head.getChannelData(channel);
      const length = Math.min(samples.length, expected.length - CHECK_EDGE_FRAMES);
      for (let index = 0; index < length; index += 1) {
        difference = Math.max(difference, Math.abs(samples[index]! - expected[index]!));
        peak = Math.max(peak, Math.abs(expected[index]!));
      }
    });
    if (!(difference <= MAX_DIFFERENCE)) throw new AudioStreamError(`the first seconds differ from decodeAudioData by ${difference}`);
    if (peak <= MAX_DIFFERENCE) throw new AudioStreamError('the recording starts silent, so its position cannot be compared');

    const firstTailPacket = Math.max(0, Math.min(Math.floor(track.editEnd / AAC_FRAME), track.packets.length) - TAIL_CHECK_PACKETS);
    const tailStart = Math.max(track.editStart, (firstTailPacket + 4) * AAC_FRAME);
    const tail = await this.context.decodeAudioData(await buildAacExcerpt(file, track, firstTailPacket, track.packets.length, tailStart, track.editEnd, signal));
    const expected = this.convertedLength(track.editEnd - tailStart);
    if (tail.length !== expected) throw new AudioStreamError(`the recording ends ${tail.length - expected} samples away from its header`);
  }

  /** Chromium's own arithmetic: the division may land just below a whole number and lose a sample. */
  private convertedLength(frames: number): number {
    return Math.floor(frames / (this.track.sampleRate / this.sampleRate));
  }

  private async decodeSection(index: number): Promise<AudioSection> {
    const { track, inputGrid, outputGrid } = this;
    const start = index * this.sectionUnits * outputGrid;
    const length = Math.min(this.sectionUnits * outputGrid, this.length - start);
    const sourceStart = track.editStart + index * this.sectionUnits * inputGrid;
    const sourceEnd = sourceStart + this.sectionUnits * inputGrid;
    if (this.sampleRate === track.sampleRate) {
      return { start, channels: await this.stream.read(sourceStart, sourceStart + length) };
    }
    const before = index === 0 ? 0 : this.marginUnits;
    const from = sourceStart - before * inputGrid;
    const to = sourceEnd + this.marginUnits * inputGrid;
    const planes = await this.stream.read(from, Math.min(to, track.editEnd));
    // Behind the end the converter sees silence, as it does for the whole recording.
    const padded = to <= track.editEnd ? planes : planes.map(plane => {
      const result = new Float32Array(to - from);
      result.set(plane);
      return result;
    });
    const converted = await this.context.decodeAudioData(floatWav(padded, track.sampleRate));
    const skip = before * outputGrid;
    if (converted.numberOfChannels !== track.channels || converted.length < skip + length) {
      throw new AudioStreamError(`section ${index + 1} has ${converted.length} samples in ${converted.numberOfChannels} channels`);
    }
    return { start, channels: planes.map((_, channel) => converted.getChannelData(channel).slice(skip, skip + length)) };
  }
}

/** The recording as a stream; null when it is short, not plain AAC-LC in an MP4/MOV, or WebCodecs is missing. */
export async function openStreamedAudio(file: Blob, options: StreamedAudioOptions): Promise<StreamedAudio | null> {
  if (typeof AudioDecoder === 'undefined' || typeof EncodedAudioChunk === 'undefined') return null;
  const movie = await readMp4Movie(file, options.signal);
  const track = movie && readAacTrack(movie);
  if (!track || track.packets.some(packet => packet.offset + packet.size > file.size)) return null;
  if (track.editEnd - track.editStart < (options.minSeconds ?? STREAMED_AUDIO_MIN_SECONDS) * track.sampleRate) return null;
  const audio = new StreamedAudio(file, track, options);
  try {
    await audio.verify(file, options.signal);
    return audio;
  } catch (error) {
    audio.dispose();
    throw error;
  }
}
