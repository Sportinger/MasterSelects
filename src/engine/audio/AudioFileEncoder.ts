export type AudioOnlyExportFormat = 'wav' | 'mp3' | 'browser';

export type WavBitDepth = 16;

export interface AudioBufferLike {
  sampleRate: number;
  numberOfChannels: number;
  length: number;
  getChannelData(channel: number): Float32Array;
}

export interface WavEncodeOptions {
  bitDepth?: WavBitDepth;
}

export interface Mp3EncodeOptions {
  bitrate?: number;
}

export interface Float32PcmChunk {
  channels: readonly Float32Array[];
  frameCount?: number;
}

export interface Float32PcmWavEncodeInput {
  sampleRate: number;
  channelCount: number;
  chunks: readonly Float32PcmChunk[];
  frameCount?: number;
}

const WAV_HEADER_BYTES = 44;
const WAV_FORMAT_PCM = 1;
const DEFAULT_MP3_BITRATE = 256_000;

function writeAscii(view: DataView, offset: number, value: string): void {
  for (let i = 0; i < value.length; i++) {
    view.setUint8(offset + i, value.charCodeAt(i));
  }
}

function floatToPcm16(sample: number): number {
  const clamped = Math.max(-1, Math.min(1, Number.isFinite(sample) ? sample : 0));
  return clamped < 0
    ? Math.round(clamped * 0x8000)
    : Math.round(clamped * 0x7fff);
}

function validateWavParams(sampleRate: number, channelCount: number, sampleCount: number): void {
  if (!Number.isFinite(sampleRate) || sampleRate <= 0) {
    throw new Error('Cannot encode WAV with an invalid sample rate');
  }
  if (!Number.isFinite(channelCount) || channelCount < 1) {
    throw new Error('Cannot encode WAV without audio channels');
  }
  if (!Number.isFinite(sampleCount) || sampleCount < 0) {
    throw new Error('Cannot encode WAV with an invalid sample count');
  }
}

function getWavByteSize(sampleCount: number, channelCount: number, bitDepth: WavBitDepth): number {
  const bytesPerSample = bitDepth / 8;
  const dataSize = sampleCount * channelCount * bytesPerSample;
  const fileSize = WAV_HEADER_BYTES + dataSize;
  const riffChunkSize = fileSize - 8;

  if (riffChunkSize > 0xffffffff) {
    throw new Error('WAV export is limited to 4 GB RIFF files');
  }

  return fileSize;
}

function writeWavHeader(
  view: DataView,
  sampleRate: number,
  channelCount: number,
  sampleCount: number,
  bitDepth: WavBitDepth,
): number {
  const bytesPerSample = bitDepth / 8;
  const blockAlign = channelCount * bytesPerSample;
  const dataSize = sampleCount * blockAlign;
  const fileSize = getWavByteSize(sampleCount, channelCount, bitDepth);
  const riffChunkSize = fileSize - 8;

  writeAscii(view, 0, 'RIFF');
  view.setUint32(4, riffChunkSize, true);
  writeAscii(view, 8, 'WAVE');

  writeAscii(view, 12, 'fmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, WAV_FORMAT_PCM, true);
  view.setUint16(22, channelCount, true);
  view.setUint32(24, Math.round(sampleRate), true);
  view.setUint32(28, Math.round(sampleRate) * blockAlign, true);
  view.setUint16(32, blockAlign, true);
  view.setUint16(34, bitDepth, true);

  writeAscii(view, 36, 'data');
  view.setUint32(40, dataSize, true);

  return bytesPerSample;
}

function getPcmChunkFrameCount(chunk: Float32PcmChunk): number {
  if (chunk.frameCount !== undefined) {
    return Math.max(0, Math.floor(chunk.frameCount));
  }
  return chunk.channels.reduce((frameCount, channel) => Math.max(frameCount, channel.length), 0);
}

export function estimateWavByteSize(buffer: AudioBufferLike, options?: WavEncodeOptions): number {
  const bitDepth = options?.bitDepth ?? 16;
  if (bitDepth !== 16) {
    throw new Error(`Unsupported WAV bit depth: ${bitDepth}`);
  }
  const channelCount = Math.floor(buffer.numberOfChannels);
  const sampleCount = Math.floor(buffer.length);
  validateWavParams(buffer.sampleRate, channelCount, sampleCount);
  return getWavByteSize(sampleCount, channelCount, bitDepth);
}

export function encodeAudioBufferToWavBytes(buffer: AudioBufferLike, options?: WavEncodeOptions): Uint8Array {
  const bitDepth = options?.bitDepth ?? 16;
  if (bitDepth !== 16) {
    throw new Error(`Unsupported WAV bit depth: ${bitDepth}`);
  }

  const channelCount = Math.floor(buffer.numberOfChannels);
  const sampleCount = Math.floor(buffer.length);
  validateWavParams(buffer.sampleRate, channelCount, sampleCount);

  const bytesPerSample = bitDepth / 8;
  const fileSize = getWavByteSize(sampleCount, channelCount, bitDepth);
  const bytes = new Uint8Array(fileSize);
  const view = new DataView(bytes.buffer);
  writeWavHeader(view, buffer.sampleRate, channelCount, sampleCount, bitDepth);

  const channelData = Array.from({ length: channelCount }, (_, channel) => buffer.getChannelData(channel));
  let offset = WAV_HEADER_BYTES;

  for (let sampleIndex = 0; sampleIndex < sampleCount; sampleIndex++) {
    for (let channel = 0; channel < channelCount; channel++) {
      const pcm = floatToPcm16(channelData[channel]?.[sampleIndex] ?? 0);
      view.setInt16(offset, pcm, true);
      offset += bytesPerSample;
    }
  }

  return bytes;
}

export function estimateFloat32PcmWavByteSize(input: Float32PcmWavEncodeInput, options?: WavEncodeOptions): number {
  const bitDepth = options?.bitDepth ?? 16;
  if (bitDepth !== 16) {
    throw new Error(`Unsupported WAV bit depth: ${bitDepth}`);
  }
  const channelCount = Math.floor(input.channelCount);
  const sampleCount = Math.floor(input.frameCount ?? input.chunks.reduce(
    (total, chunk) => total + getPcmChunkFrameCount(chunk),
    0,
  ));
  validateWavParams(input.sampleRate, channelCount, sampleCount);
  return getWavByteSize(sampleCount, channelCount, bitDepth);
}

export function encodeFloat32PcmChunksToWavBytes(
  input: Float32PcmWavEncodeInput,
  options?: WavEncodeOptions,
): Uint8Array {
  const bitDepth = options?.bitDepth ?? 16;
  if (bitDepth !== 16) {
    throw new Error(`Unsupported WAV bit depth: ${bitDepth}`);
  }

  const channelCount = Math.floor(input.channelCount);
  const sampleCount = Math.floor(input.frameCount ?? input.chunks.reduce(
    (total, chunk) => total + getPcmChunkFrameCount(chunk),
    0,
  ));
  validateWavParams(input.sampleRate, channelCount, sampleCount);

  const bytesPerSample = bitDepth / 8;
  const bytes = new Uint8Array(getWavByteSize(sampleCount, channelCount, bitDepth));
  const view = new DataView(bytes.buffer);
  writeWavHeader(view, input.sampleRate, channelCount, sampleCount, bitDepth);

  let offset = WAV_HEADER_BYTES;
  let writtenFrames = 0;
  for (const chunk of input.chunks) {
    if (writtenFrames >= sampleCount) break;

    const chunkFrameCount = Math.min(getPcmChunkFrameCount(chunk), sampleCount - writtenFrames);
    for (let frameIndex = 0; frameIndex < chunkFrameCount; frameIndex++) {
      for (let channel = 0; channel < channelCount; channel++) {
        const pcm = floatToPcm16(chunk.channels[channel]?.[frameIndex] ?? 0);
        view.setInt16(offset, pcm, true);
        offset += bytesPerSample;
      }
    }
    writtenFrames += chunkFrameCount;
  }

  return bytes;
}

/** floatToPcm16 for a whole channel: about twice as fast, which counts for hours of audio on the UI thread. */
function writePcm16(target: Int16Array, samples: Float32Array, first: number, step: number): void {
  for (let index = 0, at = first; index < samples.length; index += 1, at += step) {
    const sample = samples[index]!;
    if (sample >= -1 && sample <= 1) target[at] = Math.round(sample < 0 ? sample * 32768 : sample * 32767);
    else target[at] = floatToPcm16(sample);
  }
}

/** Frames per Blob part: the browser keeps finished parts outside the JS heap, on disk when they are many. */
const WAV_BLOB_PART_FRAMES = 2 ** 20;

function wavHeaderPart(sampleRate: number, channelCount: number, sampleCount: number): Blob {
  validateWavParams(sampleRate, channelCount, sampleCount);
  getWavByteSize(sampleCount, channelCount, 16);
  const header = new ArrayBuffer(WAV_HEADER_BYTES);
  writeWavHeader(new DataView(header), sampleRate, channelCount, sampleCount, 16);
  return new Blob([header]);
}

function appendWavParts(parts: Blob[], channels: readonly Float32Array[], channelCount: number, sampleCount: number): void {
  for (let start = 0; start < sampleCount; start += WAV_BLOB_PART_FRAMES) {
    const frames = Math.min(WAV_BLOB_PART_FRAMES, sampleCount - start);
    // Browsers only run on little-endian machines, so the samples are already in WAV order.
    const part = new Int16Array(frames * channelCount);
    for (let channel = 0; channel < channelCount; channel += 1) {
      const samples = channels[channel]?.subarray(start, start + frames);
      if (samples) writePcm16(part, samples, channel, channelCount);
    }
    parts.push(new Blob([part.buffer]));
  }
}

/** Same bytes as `encodeAudioBufferToWavBytes`, without holding the whole WAV in memory. */
export function encodeAudioBufferToWavBlob(buffer: AudioBufferLike, options?: WavEncodeOptions): Blob {
  estimateWavByteSize(buffer, options);
  const channelCount = Math.floor(buffer.numberOfChannels);
  const sampleCount = Math.floor(buffer.length);
  const parts = [wavHeaderPart(buffer.sampleRate, channelCount, sampleCount)];
  appendWavParts(parts, Array.from({ length: channelCount }, (_, channel) => buffer.getChannelData(channel)), channelCount, sampleCount);
  return new Blob(parts, { type: 'audio/wav' });
}

export interface AudioSectionSource {
  sampleRate: number;
  numberOfChannels: number;
  length: number;
  sectionCount: number;
  readSection(index: number): Promise<{ channels: readonly Float32Array[] }>;
}

/** The WAV of a recording that is decoded section by section; same bytes as for its whole AudioBuffer. */
export async function encodeAudioSectionsToWavBlob(source: AudioSectionSource, onProgress?: (fraction: number) => void): Promise<Blob> {
  const parts = [wavHeaderPart(source.sampleRate, source.numberOfChannels, source.length)];
  let written = 0;
  for (let index = 0; index < source.sectionCount; index += 1) {
    const { channels } = await source.readSection(index);
    const frames = channels[0]?.length ?? 0;
    appendWavParts(parts, channels, source.numberOfChannels, frames);
    written += frames;
    onProgress?.(written / source.length);
  }
  if (written !== source.length) throw new Error(`Audio sections hold ${written} of ${source.length} samples`);
  return new Blob(parts, { type: 'audio/wav' });
}

export async function encodeAudioBufferToMp3Blob(buffer: AudioBuffer, options?: Mp3EncodeOptions): Promise<Blob> {
  const bitrate = options?.bitrate ?? DEFAULT_MP3_BITRATE;
  if (!Number.isFinite(bitrate) || bitrate <= 0) {
    throw new Error('Cannot encode MP3 with an invalid bitrate');
  }
  validateWavParams(buffer.sampleRate, buffer.numberOfChannels, buffer.length);

  const [
    {
      AudioBufferSource,
      BufferTarget,
      Mp3OutputFormat,
      Output,
      canEncodeAudio,
    },
    { registerMp3Encoder },
  ] = await Promise.all([
    import('mediabunny'),
    import('@mediabunny/mp3-encoder'),
  ]);

  if (!(await canEncodeAudio('mp3', {
    numberOfChannels: buffer.numberOfChannels,
    sampleRate: buffer.sampleRate,
    bitrate,
    bitrateMode: 'constant',
  }))) {
    registerMp3Encoder();
  }

  const target = new BufferTarget();
  const output = new Output({
    format: new Mp3OutputFormat(),
    target,
  });
  const source = new AudioBufferSource({
    codec: 'mp3',
    bitrate,
    bitrateMode: 'constant',
  });

  output.addAudioTrack(source);
  await output.start();
  await source.add(buffer);
  source.close();
  await output.finalize();

  if (!target.buffer) {
    throw new Error('MP3 encoder finalized without output data');
  }

  return new Blob([target.buffer], { type: 'audio/mpeg' });
}

export function encodeFloat32PcmChunksToWavBlob(
  input: Float32PcmWavEncodeInput,
  options?: WavEncodeOptions,
): Blob {
  const bytes = encodeFloat32PcmChunksToWavBytes(input, options);
  const arrayBuffer = new ArrayBuffer(bytes.byteLength);
  new Uint8Array(arrayBuffer).set(bytes);
  return new Blob([arrayBuffer], { type: 'audio/wav' });
}
