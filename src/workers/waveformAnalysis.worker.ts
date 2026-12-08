import { aggregateChannelStats } from '../services/audio/waveformPyramid/bucketMath';
import { StreamingWaveformChannel } from '../services/audio/waveformPyramid/StreamingWaveformChannel';
import { DerivedWaveformWorkerJob } from '../services/audio/waveformPyramid/DerivedWaveformWorkerJob';
import { decodeWaveformPyramidPackedPayload, encodeWaveformPyramidPackedPayload } from '../services/audio/waveformPyramidManifest';
import type { WaveformLevelStats } from '../services/audio/waveformPyramid/waveformPyramidAnalysisTypes';
import type { WaveformWorkerRequest, WaveformWorkerResponse, WaveformWorkerResult } from '../services/audio/waveformPyramid/waveformWorkerProtocol';

const PCM_BLOCK_SAMPLES = 262_144;
/** Every picture redraws the clips that show it. */
const PICTURE_INTERVAL_MS = 250;
let config: Extract<WaveformWorkerRequest, { type: 'start' }>;
let channelIndex = 0;
let offset = 0;
/** Per channel, the levels computed from samples; the others are aggregated from the level before. */
let rawLevels: Array<Map<number, StreamingWaveformChannel>>;
let levels: WaveformLevelStats[];
let channelPeaks: number[][];
let combinedPeaks: number[];
let peakMax = 0;
let lastProgressAt = 0;
let derivedJob: DerivedWaveformWorkerJob | undefined;

const workerScope = self as unknown as {
  postMessage(message: WaveformWorkerResponse, transfer: Transferable[]): void;
  onmessage: ((event: MessageEvent<WaveformWorkerRequest>) => void) | null;
};
function send(message: WaveformWorkerResponse, transfer: Transferable[] = []): void { workerScope.postMessage(message, transfer); }
function normalize(value: number): number {
  const ratio = peakMax > 0 ? value / peakMax : 0;
  return Number.isFinite(ratio) ? Math.max(0, Math.min(1, Math.abs(ratio))) : 0;
}
function createRawLevels(channel: number): Map<number, StreamingWaveformChannel> {
  const result = new Map<number, StreamingWaveformChannel>();
  for (let index = 0; index < levels.length; index++) {
    const size = levels[index].samplesPerBucket;
    if (index === 0 || size % levels[index - 1].samplesPerBucket !== 0) {
      result.set(index, new StreamingWaveformChannel(config.length, size, channel));
    }
  }
  return result;
}
function readNext(): void {
  send({ type: 'read', channelIndex, offset, length: Math.min(PCM_BLOCK_SAMPLES, config.length - offset) });
}
function reportProgress(): void {
  const picture = config.reportPreviewProgress && config.includePartialPreview;
  if (performance.now() - lastProgressAt < (picture ? PICTURE_INTERVAL_MS : 100)) return;
  lastProgressAt = performance.now();
  const fraction = offset / config.length;
  if (config.reportPreviewProgress) {
    send({ type: 'preview-progress', percent: Math.round(fraction * 70), waveform: config.includePartialPreview ? combinedPeaks.map(normalize) : [] });
  } else if (levels.length > 0) {
    send({ type: 'analysis-progress', percent: 5 + fraction * 70, channelIndex, levelIndex: 0, samplesPerBucket: levels[0].samplesPerBucket });
  }
}
async function finish(): Promise<void> {
  for (let channel = 0; channel < config.channelCount; channel++) {
    for (let index = 0; index < levels.length; index++) {
      const level = levels[index];
      send({ type: 'analysis-progress', percent: 75, channelIndex: channel, levelIndex: index, samplesPerBucket: level.samplesPerBucket });
      level.channels.push(rawLevels[channel].get(index)?.stats ?? await aggregateChannelStats(
        levels[index - 1].channels[channel], levels[index - 1].samplesPerBucket,
        config.length, level.samplesPerBucket,
        { jobId: 'worker', mediaFileId: '', sourceFingerprint: '', cacheKey: '' }, () => undefined,
      ));
    }
  }
  const result: WaveformWorkerResult = { levels, ...(config.previewSamples === undefined ? {} : {
    preview: { waveform: combinedPeaks.map(normalize), ...(config.channelCount > 1 ? {
      waveformChannels: channelPeaks.map(peaks => peaks.map(normalize)),
    } : {}) },
  }) };
  const transfers = levels.flatMap(level => level.channels.flatMap(channel =>
    [channel.min.buffer, channel.max.buffer, channel.rms.buffer, channel.peak.buffer] as ArrayBuffer[]));
  if (levels.length > 0) {
    result.packedPayload = encodeWaveformPyramidPackedPayload({ sampleRate: config.sampleRate, duration: config.duration, levels });
    transfers.push(result.packedPayload);
  }
  send({ type: 'complete', result }, transfers);
}

workerScope.onmessage = (event: MessageEvent<WaveformWorkerRequest>) => {
  void (async () => {
    const message = event.data;
    if (message.type === 'derive-pyramid') {
      derivedJob = new DerivedWaveformWorkerJob(message, send);
      derivedJob.readNext();
      return;
    }
    if (message.type === 'pyramid-chunk') {
      if (!derivedJob) throw new Error('No derived waveform job is active');
      derivedJob.append(message);
      return;
    }
    if (message.type === 'decode-payload') {
      const decoded = decodeWaveformPyramidPackedPayload(message.bytes);
      const decodedLevels = decoded.levels as WaveformLevelStats[];
      const transfers = new Set(decodedLevels.flatMap(level => level.channels.flatMap(channel =>
        [channel.min.buffer, channel.max.buffer, channel.rms.buffer, channel.peak.buffer] as ArrayBuffer[])));
      send({ type: 'complete', result: { levels: decodedLevels } }, [...transfers]);
      return;
    }
    if (message.type === 'start') {
      config = message;
      channelIndex = 0;
      peakMax = 0;
      offset = 0;
      lastProgressAt = 0;
      levels = config.bucketSizes.map(samplesPerBucket => ({ samplesPerBucket,
        bucketDuration: samplesPerBucket / config.sampleRate, bucketCount: Math.ceil(config.length / samplesPerBucket), channels: [] }));
      combinedPeaks = new Array(config.previewSamples ?? 0).fill(0);
      channelPeaks = Array.from({ length: config.channelCount }, () => new Array(config.previewSamples ?? 0).fill(0));
      rawLevels = channelPeaks.map((_, channel) => createRawLevels(channel));
      if (config.length === 0) await finish(); else readNext();
      return;
    }
    if (!config || message.channelIndex !== channelIndex || message.offset !== offset || message.samples.length === 0
      || offset + message.samples.length > config.length) throw new Error('Invalid waveform PCM block');
    for (const channel of rawLevels[channelIndex].values()) channel.append(message.samples, offset);
    if (config.previewSamples !== undefined) {
      const blockSize = Math.max(1, Math.floor(config.length / config.previewSamples));
      const { samples } = message;
      for (let index = 0; index < samples.length;) {
        const bucket = Math.floor((offset + index) / blockSize);
        if (bucket >= config.previewSamples) break;
        const end = Math.min(samples.length, (bucket + 1) * blockSize - offset);
        let peak = 0;
        for (; index < end; index++) {
          const value = Math.abs(samples[index]);
          if (value > peak && value < Infinity) peak = value;
        }
        channelPeaks[channelIndex][bucket] = Math.max(channelPeaks[channelIndex][bucket], peak);
        combinedPeaks[bucket] = Math.max(combinedPeaks[bucket], peak);
        peakMax = Math.max(peakMax, peak);
      }
    }
    // All channels of a block come before the next block, so a streamed recording is decoded only once.
    channelIndex++;
    if (channelIndex === config.channelCount) {
      channelIndex = 0;
      offset += message.samples.length;
      reportProgress();
    }
    if (offset === config.length) await finish(); else readNext();
  })().catch(error => send({ type: 'error', message: error instanceof Error ? error.message : String(error) }));
};
