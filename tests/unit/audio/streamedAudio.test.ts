import { Blob as NodeBlob, File as NodeFile } from 'node:buffer';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { installInProcessWaveformWorker } from '../../helpers/inProcessWaveformWorker';
import { encodeAudioBufferToWavBlob, encodeAudioBufferToWavBytes, encodeAudioSectionsToWavBlob } from '../../../src/engine/audio/AudioFileEncoder';
import { AAC_FRAME, readAacTrack } from '../../../src/services/audio/decode/aacTrack';
import { readAudioOnlyContainer } from '../../../src/services/audio/decode/audioOnlyContainer';
import { readMp4Movie } from '../../../src/services/audio/decode/mp4AudioTables';
import { openStreamedAudio } from '../../../src/services/audio/decode/streamedAudio';
import { withStreamedAudio } from '../../../src/services/audio/decode/withStreamedAudio';
import { dismissWholeDecodeNotice, getWholeDecodeNotice, reportWholeDecodeMemory } from '../../../src/services/audio/decode/wholeDecodeMemory';
import { analyzeSourceWaveform } from '../../../src/services/audio/sourceWaveformPreview';
import { hashSourceContent } from '../../../src/services/audio/sourceContentHash';

// 36 s of H.264 video with a mono AAC-LC track, 48 kHz (FFmpeg: sine 440 Hz, testsrc2 64x64).
const bytes = readFileSync('tests/fixtures/audio/video-with-aac.mp4');
// jsdom's Blob cannot be read.
const Blob = NodeBlob as unknown as typeof globalThis.Blob;
const File = NodeFile as unknown as typeof globalThis.File;
const file = new File([bytes], 'video-with-aac.mp4', { type: 'video/mp4' });
const RATE = 48_000;
const LENGTH = 36 * RATE; // more than two decoder batches

/** Stands in for the AAC decoder: what a packet sounds like also depends on how many came before it. */
function fakePcm(packet: Uint8Array, index: number): Float32Array<ArrayBuffer> {
  const seed = packet.reduce((sum, byte) => (sum * 31 + byte) % 65_521, index + 1);
  return Float32Array.from({ length: AAC_FRAME }, (_, sample) => ((seed * (sample + 7)) % 2001) / 1000 - 1);
}

async function trackOf(source: globalThis.Blob) {
  const track = readAacTrack((await readMp4Movie(source))!)!;
  const data = new Uint8Array(await source.arrayBuffer());
  return { track, packets: track.packets.map(({ offset, size }) => data.subarray(offset, offset + size)) };
}

function bufferOf(samples: Float32Array<ArrayBuffer>, sampleRate = RATE): AudioBuffer {
  return { length: samples.length, numberOfChannels: 1, sampleRate, duration: samples.length / sampleRate, getChannelData: () => samples } as unknown as AudioBuffer;
}

async function decodeAudioData(data: ArrayBuffer): Promise<AudioBuffer> {
  const { track, packets } = await trackOf(new Blob([data]));
  const all = new Float32Array(packets.length * AAC_FRAME);
  packets.forEach((packet, index) => all.set(fakePcm(packet, index), index * AAC_FRAME));
  return bufferOf(all.slice(track.editStart, track.editEnd));
}

const mocks = vi.hoisted(() => ({ audioSize: { duration: 0, numberOfChannels: 2 } }));
vi.mock('mediabunny', async original => ({
  ...await original<object>(),
  Input: class {
    getPrimaryAudioTrack = async () => ({ ...mocks.audioSize, computeDuration: async () => mocks.audioSize.duration });
    dispose() {}
  },
}));
// The product streams from 20 minutes on; the fixture is shorter.
vi.mock('../../../src/services/audio/decode/streamedAudio', async original => {
  const actual = await original<typeof import('../../../src/services/audio/decode/streamedAudio')>();
  return { ...actual, openStreamedAudio: (source: globalThis.Blob, options: Parameters<typeof actual.openStreamedAudio>[1]) =>
    actual.openStreamedAudio(source, { minSeconds: 1, sectionSeconds: 0.7, ...options }) };
});

let decoders = 0;
class FakeAudioDecoder extends EventTarget {
  state = 'unconfigured';
  decodeQueueSize = 0;
  private index = 0;
  private readonly init: AudioDecoderInit;
  constructor(init: AudioDecoderInit) { super(); this.init = init; decoders += 1; }
  configure() { this.state = 'configured'; }
  close() { this.state = 'closed'; }
  async flush() { /* output is synchronous */ }
  decode(chunk: { data: Uint8Array }) {
    const samples = fakePcm(chunk.data, this.index++);
    this.init.output({
      numberOfFrames: AAC_FRAME, numberOfChannels: 1, sampleRate: RATE, close() {},
      copyTo: (target: Float32Array) => target.set(samples),
    } as unknown as AudioData);
  }
}

beforeEach(() => {
  decoders = 0;
  installInProcessWaveformWorker();
  vi.stubGlobal('Blob', NodeBlob);
  vi.stubGlobal('AudioDecoder', FakeAudioDecoder);
  vi.stubGlobal('EncodedAudioChunk', class { data: Uint8Array; constructor(init: { data: Uint8Array }) { this.data = init.data.slice(); } });
});
afterEach(() => vi.unstubAllGlobals());

const open = (decode = decodeAudioData, source: globalThis.Blob = file) => openStreamedAudio(source, {
  context: { sampleRate: RATE, decodeAudioData: decode }, minSeconds: 1, sectionSeconds: 0.7,
});

describe('audio of large and long recordings', () => {
  it('keeps every audio packet and the presentation range when the video is left out', async () => {
    const whole = await trackOf(file);
    const audioOnly = await readAudioOnlyContainer(file);
    const reduced = await trackOf(new Blob([audioOnly!]));
    expect(audioOnly!.byteLength).toBeLessThan(file.size);
    expect(reduced.packets.map(packet => [...packet])).toEqual(whole.packets.map(packet => [...packet]));
    expect([reduced.track.editStart, reduced.track.editEnd, reduced.track.sampleRate]).toEqual([1024, 1024 + LENGTH, RATE]);
    // Nothing is left to leave out, and other files are not touched.
    expect(await readAudioOnlyContainer(new Blob([audioOnly!]))).toBeNull();
    expect(await readAudioOnlyContainer(new Blob(['RIFF0000WAVEfmt ']))).toBeNull();
  });

  it('streams the same samples as the whole decode, in sections, at any offset and again from the start', async () => {
    const whole = (await decodeAudioData(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer)).getChannelData(0);
    const audio = (await open())!;
    expect([audio.length, audio.numberOfChannels, audio.sampleRate, audio.duration]).toEqual([LENGTH, 1, RATE, 36]);
    expect(audio.sectionCount).toBe(52);
    for (const [offset, length] of [[0, LENGTH], [30 * RATE + 11, 5000], [17, 40_000]] as const) {
      const part = new Float32Array(length);
      await audio.copyFromChannel(part, 0, offset);
      expect(Buffer.from(part.buffer).equals(Buffer.from(whole.slice(offset, offset + length).buffer))).toBe(true);
    }
    // Going back starts a new decoder at the first packet instead of in the middle.
    expect(decoders).toBeGreaterThan(1);
    const sections = await encodeAudioSectionsToWavBlob(audio);
    const expected = encodeAudioBufferToWavBlob(bufferOf(whole as Float32Array<ArrayBuffer>));
    expect(Buffer.from(await sections.arrayBuffer()).equals(Buffer.from(await expected.arrayBuffer()))).toBe(true);
    audio.dispose();
  });

  it('refuses to stream when decodeAudioData hears or measures something else', async () => {
    await expect(open(async data => bufferOf((await decodeAudioData(data)).getChannelData(0).map(sample => sample * 0.999) as Float32Array<ArrayBuffer>)))
      .rejects.toThrow(/first seconds differ/);
    let calls = 0;
    await expect(open(async data => {
      const decoded = (await decodeAudioData(data)).getChannelData(0);
      return bufferOf((++calls === 2 ? decoded.slice(1) : decoded) as Float32Array<ArrayBuffer>);
    })).rejects.toThrow(/ends -1 samples away/);
    await expect(open(async data => bufferOf(new Float32Array((await decodeAudioData(data)).length)))).rejects.toThrow(/differ/);
  });

  it('leaves short recordings, other containers and browsers without WebCodecs to the whole decode', async () => {
    expect(await openStreamedAudio(file, { context: { sampleRate: RATE, decodeAudioData }, minSeconds: undefined })).toBeNull();
    expect(await open(decodeAudioData, new Blob(['OggS0000000000000000']))).toBeNull();
    vi.stubGlobal('AudioDecoder', undefined);
    expect(await open()).toBeNull();
  });

  it('lets the proxy and the waveform of one import share a single decoder', async () => {
    vi.stubGlobal('AudioContext', class { sampleRate = RATE; decodeAudioData = decodeAudioData; close = async () => undefined; });
    const whole = await decodeAudioData(await file.arrayBuffer());
    const waveformOf = (audio: Parameters<typeof analyzeSourceWaveform>[0]) => analyzeSourceWaveform(audio, { samplesPerSecond: 50, bucketSizes: [256, 1024] });
    const expected = await waveformOf(Object.assign(whole, {
      copyFromChannel: (target: Float32Array, _channel: number, offset: number) => target.set(whole.getChannelData(0).subarray(offset, offset + target.length)),
    }));
    const [wav, waveform] = await Promise.all([
      withStreamedAudio(file, audio => encodeAudioSectionsToWavBlob(audio)),
      withStreamedAudio(file, waveformOf),
    ]);
    expect(decoders).toBe(1);
    expect(waveform).toEqual(expected);
    expect(Buffer.from(await wav!.arrayBuffer()).equals(Buffer.from(await encodeAudioBufferToWavBlob(whole).arrayBuffer()))).toBe(true);
    // A reader that gives up does not hold back the other one.
    const [failed, finished] = await Promise.all([
      withStreamedAudio(file, async audio => { await audio.readSection(0); throw new Error('stopped'); }),
      withStreamedAudio(file, audio => encodeAudioSectionsToWavBlob(audio)),
    ]);
    expect([failed, finished?.size]).toEqual([null, wav!.size]);
  });

  it('reads a stereo source once, block by block for both channels', async () => {
    const length = 600_000;
    const reads: string[] = [];
    await analyzeSourceWaveform({ sampleRate: RATE, duration: length / RATE, length, numberOfChannels: 2,
      copyFromChannel: (_target, channel, offset) => { reads.push(`${offset}/${channel}`); } }, { samplesPerSecond: 50, bucketSizes: [256] });
    expect(reads).toEqual(['0/0', '0/1', '262144/0', '262144/1', '524288/0', '524288/1']);
  });

  it('writes the same 16-bit samples as the sample-by-sample encoder, also outside the range', async () => {
    const samples = Float32Array.from([0, -0, 1, -1, 1.5, -1.5, NaN, Infinity, -Infinity, 0.5 / 32767, -0.5 / 32768, 1e-30, -1e-30,
      ...Array.from({ length: 5000 }, (_, index) => Math.sin(index * 1.7) * 1.01)]);
    expect(Buffer.from(await encodeAudioBufferToWavBlob(bufferOf(samples)).arrayBuffer()).equals(Buffer.from(encodeAudioBufferToWavBytes(bufferOf(samples))))).toBe(true);
  });

  it('says when long audio that cannot be streamed may need more memory than the tab gets', async () => {
    const audio = (name: string) => new File([new Uint8Array(9 * 1024 * 1024)], name, { lastModified: 1 });
    vi.stubGlobal('navigator', { deviceMemory: 8 });
    mocks.audioSize.duration = 10 * 60;
    await reportWholeDecodeMemory(audio('short.mp3'));
    expect(getWholeDecodeNotice()).toBeNull();
    mocks.audioSize.duration = 60 * 60;
    await reportWholeDecodeMemory(audio('long.mp3'));
    expect(getWholeDecodeNotice()).toMatchObject({ name: 'long.mp3', durationSeconds: 3600 });
    // The second decode of the same import does not repeat it.
    dismissWholeDecodeNotice();
    await reportWholeDecodeMemory(audio('long.mp3'));
    expect(getWholeDecodeNotice()).toBeNull();
  });

  it('hashes a source to its plain SHA-256', async () => {
    const large = Buffer.alloc(33 * 1024 * 1024, bytes);
    for (const data of [bytes, large]) {
      expect(await hashSourceContent(new File([data], 'a.mp4'))).toBe(createHash('sha256').update(data).digest('hex'));
    }
  });
});
