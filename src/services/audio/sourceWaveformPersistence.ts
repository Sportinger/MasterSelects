import type { TimelineWaveformPyramid } from '../../components/timeline/utils/waveformLod';
import type { AudioArtifactStore } from './AudioArtifactStore';
import { isAudioAnalysisArtifactStaleForInput } from './audioAnalysisManifestKeys';
import { createWaveformPyramidAnalyzerVersion } from './WaveformPyramidGenerator';
import { generateSourceWaveformPreview } from './sourceWaveformPreview';
import { runWaveformCacheWork } from './sourceWaveformJobQueue';
import type { WaveformPyramidManifest } from './waveformPyramidManifest';

const WHOLE_BYTES = 32 * 1024 * 1024, SAMPLES = 64, SAMPLE_BYTES = 64 * 1024;
/**
 * Recognizes a copy of the same source by its content: a copy in the project folder has another date. Null for long
 * uncompressed audio, where an edit can keep the size and change only bytes between the samples.
 */
export async function sampleSourceContent(file: File): Promise<string | null> {
  if (file.size > WHOLE_BYTES && /\.(wav|w64|bwf|aiff?|caf|pcm|raw)$/iu.test(file.name)) return null;
  const parts = file.size <= WHOLE_BYTES ? [file.slice()] : Array.from({ length: SAMPLES }, (_, index) => {
    const start = Math.floor((file.size - SAMPLE_BYTES) * index / (SAMPLES - 1));
    return file.slice(start, start + SAMPLE_BYTES);
  });
  const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', await new Blob(parts).arrayBuffer()));
  return `${file.size}:${Array.from(digest, byte => byte.toString(16).padStart(2, '0')).join('')}`;
}

/**
 * Runs `work` in one tab of this browser at a time. A tab that had to wait first looks at what the other one saved.
 * A tab that hangs holds the others up for `patienceMs` at most.
 */
export async function oneTabPerSource<T>(mediaFileId: string | undefined, saved: () => Promise<T | null>, work: () => Promise<T>, signal?: AbortSignal, patienceMs = 300_000): Promise<T> {
  const locks = typeof navigator === 'undefined' ? undefined : navigator.locks;
  if (!locks || !mediaFileId) return work();
  const name = `ms.source-waveform:${mediaFileId}`;
  const first = await locks.request(name, { ifAvailable: true }, async lock => lock ? { result: await work() } : null);
  if (first) return first.result;
  const patience = new AbortController(), timer = setTimeout(() => patience.abort(), patienceMs);
  let started = false;
  try {
    return await locks.request(name, { signal: signal ? AbortSignal.any([signal, patience.signal]) : patience.signal }, async () => { started = true; clearTimeout(timer); return await saved() ?? work(); }) as T;
  } catch (error) {
    if (started || signal?.aborted || !patience.signal.aborted) throw error;
    return work();
  } finally { clearTimeout(timer); }
}

/** Locate durable results before reading/decoding the entire source again.
 * The source ID and recorded file metadata must still identify the same input.
 */
export async function findSavedSourceWaveform(file: File, mediaFileId: string, clipAudioStateHash: string | undefined, store: AudioArtifactStore) {
  const candidates = await store.listAnalysisArtifacts(mediaFileId, 'waveform-pyramid');
  const analyzerVersion = createWaveformPyramidAnalyzerVersion();
  let content: Promise<string | null> | null = null;
  for (const artifact of candidates.toSorted((left, right) => right.createdAt - left.createdAt)) {
    if (artifact.metadata?.sourceFileSize !== file.size) continue;
    if (artifact.metadata.sourceFileName !== file.name || artifact.metadata.sourceLastModified !== file.lastModified) {
      const recorded = artifact.metadata.sourceContentSample;
      if (!recorded || recorded !== await (content ??= sampleSourceContent(file))) continue;
    }
    if (isAudioAnalysisArtifactStaleForInput(artifact, {
      mediaFileId, kind: 'waveform-pyramid', sourceFingerprint: artifact.sourceFingerprint,
      clipAudioStateHash, analyzerVersion, sampleRate: artifact.sampleRate,
      channelLayout: artifact.channelLayout, duration: artifact.duration,
    })) continue;
    const manifest = artifact.metadata?.waveformManifest as unknown as WaveformPyramidManifest | undefined;
    if (manifest) return { artifact, manifest };
  }
  return null;
}

/** A small preview can be reconstructed from saved peak buckets in the worker;
 * no source File read, PCM decode, or new analysis artifact is required.
 */
export async function previewSavedSourceWaveform(pyramid: TimelineWaveformPyramid, options: {
  samplesPerSecond: number; maxSamples?: number; signal?: AbortSignal;
}) {
  const sampleCount = Math.max(200, Math.min(options.maxSamples ?? 10000, Math.floor(pyramid.duration * options.samplesPerSecond)));
  const eligible = pyramid.levels.filter(level => level.bucketCount >= sampleCount);
  const level = eligible.at(-1) ?? pyramid.levels[0];
  if (!level?.channels.length) throw new Error('Saved waveform has no channel data');
  const peaks = level.channels.map(channel => channel.peak instanceof Float32Array
    ? channel.peak : Float32Array.from(channel.peak));
  return runWaveformCacheWork(() => generateSourceWaveformPreview({
    length: level.bucketCount, numberOfChannels: level.channels.length,
    sampleRate: level.bucketCount / Math.max(pyramid.duration, 1), duration: pyramid.duration,
    copyFromChannel: (destination, channel, offset) => destination.set(peaks[channel].subarray(offset, offset + destination.length)),
  }, options.samplesPerSecond, undefined, options.maxSamples, options.signal), options.signal);
}
