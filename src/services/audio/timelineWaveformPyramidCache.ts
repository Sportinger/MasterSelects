import { sha256ArrayBuffer } from '../../artifacts';
import type { MediaFileAudioAnalysisRefs } from '../../types/audio';
import type { TimelineWaveformPyramid } from '../../components/timeline/utils/waveformLod';
import { Logger } from '../logger';
import type { AudioArtifactStore } from './AudioArtifactStore';
import { AudioDecodeService, BROWSER_AUDIO_DECODE_DECODER_ID } from './AudioDecodeService';
import { decodeSourceAudioShared } from './decode/sharedSourceAudioDecode';
import { withStreamedAudio } from './decode/withStreamedAudio';
import { readLongPcmWavInfo, readLongWavFingerprintBytes } from './longPcmWav';
import { buildPeakDecimatedAudioBuffer } from './longWavPeaksClient';

/** Share of the 0–70 preview progress range spent streaming a long WAV. */
const LONG_WAV_READ_PROGRESS = 60;
import { hashSourceContent } from './sourceContentHash';
import { analyzeSourceWaveform } from './sourceWaveformPreview';
import { sourceWaveformAnalysisCacheForFile, rememberSourceWaveformAnalysis, getSourceWaveformProjectScope } from './sourceWaveformAnalysisCache';
import { findSavedSourceWaveform, oneTabPerSource, sampleSourceContent, previewSavedSourceWaveform } from './sourceWaveformPersistence';
import { runBackgroundSourceWaveform, SOURCE_WAVEFORM_STALL_MS } from './sourceWaveformJobQueue';
import type { AudioChannelLayout } from './audioArtifactTypes';
import { isAudioAnalysisArtifactStaleForInput } from './audioAnalysisManifestKeys';
import {
  WaveformPyramidGenerator,
  createWaveformPyramidAnalyzerVersion,
  type WaveformPyramidGenerationProgress,
} from './WaveformPyramidGenerator';
import type { WaveformPcmSource } from './waveformPyramid/WaveformWorkerClient';
import { createPyramidDataFromLevelStats } from './waveformPyramid/pyramidAssembly';
import { DEFAULT_WAVEFORM_PYRAMID_BUCKET_SIZES, type WaveformPyramidManifest } from './waveformPyramidManifest';
import { createCurrentAudioArtifactStore } from './currentAudioArtifactStore';
import { readTimelineWaveformPyramid, primeTimelineWaveformPyramidCache } from './timelineWaveformPyramidLoading';
import {
  createMemoryAudioArtifactStore,
  currentPyramidStorageMode,
  isTransientArtifactStorageError,
  rememberDeferredPyramid,
  setDeferredPyramidPersister,
  type PyramidStorageMode,
} from './waveformPyramid/deferredPyramidPersistence';
import { noteFolderAccessFailure } from '../project/folderAccess/folderAccessPause';
export { createCurrentAudioArtifactStore } from './currentAudioArtifactStore';
export { primeTimelineWaveformPyramidCache, getCachedTimelineWaveformPyramid, evictTimelineWaveformPyramidRefs,
  readTimelineWaveformPyramid, loadTimelineWaveformPyramid, loadTimelineWaveformPyramidArtifact } from './timelineWaveformPyramidLoading';

export interface TimelineWaveformAnalysisResult {
  waveform: number[];
  waveformChannels?: number[][];
  pyramid?: TimelineWaveformPyramid;
  audioAnalysisRefs?: MediaFileAudioAnalysisRefs;
  /** 'memory': the pyramid could not be stored yet (read-only tab, folder access paused); it is saved later. */
  pyramidStorage?: PyramidStorageMode;
}

export interface GenerateTimelineWaveformAnalysisOptions {
  mediaFileId?: string;
  clipAudioStateHash?: string;
  includePyramid?: boolean;
  pyramidTimeoutMs?: number;
  samplesPerSecond?: number;
  maxPreviewSamples?: number;
  reuseCompleted?: boolean;
  reusePersisted?: boolean;
  includePartialPreview?: boolean;
  background?: boolean;
  isCurrent?: () => boolean;
  signal?: AbortSignal;
  onProgress?: (progress: number, partialWaveform: number[]) => void;
  onPyramidProgress?: (progress: WaveformPyramidGenerationProgress) => void;
}

const DEFAULT_LEGACY_SAMPLES_PER_SECOND = 50;
const DEFAULT_PYRAMID_TIMEOUT_MS = 120_000;
export const SOURCE_WAVEFORM_PREVIEW_SAMPLES_PER_SECOND = 160;
export const SOURCE_WAVEFORM_MAX_PREVIEW_SAMPLES = 32000;
/** Preview and pyramid come from the same read of the source; only hashing and storing follow. */
const SOURCE_WAVEFORM_PREVIEW_PROGRESS_MAX = 90;
interface TimelineWaveformAnalysisProgressListener {
  onProgress?: GenerateTimelineWaveformAnalysisOptions['onProgress'];
  onPyramidProgress?: GenerateTimelineWaveformAnalysisOptions['onPyramidProgress'];
}

interface ActiveTimelineWaveformAnalysisJob {
  promise: Promise<TimelineWaveformAnalysisResult>;
  listeners: Set<TimelineWaveformAnalysisProgressListener>;
  previewProgress?: number;
  previewWaveform?: number[];
  pyramidProgress?: WaveformPyramidGenerationProgress;
}

const jobsByProject: WeakMap<object, Map<string, ActiveTimelineWaveformAnalysisJob>> =
  import.meta.hot?.data?.waveformJobs ?? new WeakMap();
if (import.meta.hot) {
  import.meta.hot.dispose(data => { data.waveformJobs = jobsByProject; });
  import.meta.hot.accept();
}
const log = Logger.create('TimelineWaveformPyramid');

setDeferredPyramidPersister(async request => {
  const stored = await new WaveformPyramidGenerator({ artifactStore: createCurrentAudioArtifactStore() }).storePyramid(request);
  primeTimelineWaveformPyramidCache([
    stored.artifact.id,
    stored.artifact.manifestRef.artifactId,
    stored.analysisRef.artifactId,
    stored.manifest.packedPayload?.artifactId,
  ], stored.pyramid);
  return stored.artifact.manifestRef.artifactId;
});

/** Reads that fail only because storage is paused or read-only behave like a cache miss. */
function treatPausedStorageAsMiss<T>(error: unknown, what: string): T | null {
  if (!isTransientArtifactStorageError(error)) throw error;
  log.debug(`${what} unavailable while project storage is paused or read-only`, error);
  return null;
}

function describeSourceWaveformChannelLayout(channelCount: number): AudioChannelLayout {
  if (channelCount === 1) {
    return { kind: 'mono', channelCount, labels: ['M'] };
  }

  if (channelCount === 2) {
    return { kind: 'stereo', channelCount, labels: ['L', 'R'] };
  }

  if (channelCount > 2 && channelCount <= 8) {
    return { kind: 'surround', channelCount };
  }

  if (channelCount > 8) {
    return { kind: 'discrete', channelCount };
  }

  return { kind: 'unknown', channelCount: Math.max(0, channelCount) };
}

function throwIfAborted(signal: AbortSignal | undefined): void {
  if (signal?.aborted) {
    throw signal.reason ?? new DOMException('Audio waveform generation cancelled', 'AbortError');
  }
}

function assertCurrentAnalysis(options: GenerateTimelineWaveformAnalysisOptions): void {
  throwIfAborted(options.signal);
  if (options.isCurrent?.() === false) throw new DOMException('Waveform source is no longer active', 'AbortError');
}

function abortSignalPromise(signal: AbortSignal): Promise<never> {
  return new Promise((_, reject) => {
    if (signal.aborted) {
      reject(signal.reason ?? new DOMException('Audio waveform generation cancelled', 'AbortError'));
      return;
    }

    signal.addEventListener('abort', () => {
      reject(signal.reason ?? new DOMException('Audio waveform generation cancelled', 'AbortError'));
    }, { once: true });
  });
}

export function mapSourceWaveformPreviewProgress(progress: number): number {
  if (!Number.isFinite(progress)) return 0;
  const normalizedPreview = Math.max(0, Math.min(70, progress)) / 70;
  return Math.round(normalizedPreview * SOURCE_WAVEFORM_PREVIEW_PROGRESS_MAX);
}

export function mapSourceWaveformPyramidProgress(progress: WaveformPyramidGenerationProgress): number {
  if (progress.phase === 'complete') return 99;
  if (progress.phase === 'queued') return SOURCE_WAVEFORM_PREVIEW_PROGRESS_MAX;

  const normalizedPyramid = Math.max(0, Math.min(100, progress.percent)) / 100;
  const mapped = SOURCE_WAVEFORM_PREVIEW_PROGRESS_MAX
    + normalizedPyramid * (99 - SOURCE_WAVEFORM_PREVIEW_PROGRESS_MAX);
  return Math.max(SOURCE_WAVEFORM_PREVIEW_PROGRESS_MAX, Math.min(99, Math.round(mapped)));
}

function getTimelineWaveformAnalysisJobKey(
  file: File,
  options: GenerateTimelineWaveformAnalysisOptions,
): string {
  return [
    options.includePyramid === false ? 'preview' : 'pyramid',
    options.mediaFileId ?? 'no-media-id',
    options.clipAudioStateHash ?? 'source',
    file.name,
    file.size,
    file.lastModified,
    file.type,
    options.reusePersisted === false ? 'regenerate' : 'reuse',
    options.samplesPerSecond ?? DEFAULT_LEGACY_SAMPLES_PER_SECOND,
    options.maxPreviewSamples ?? 'default',
  ].join(':');
}

function replayTimelineWaveformAnalysisProgress(
  activeJob: ActiveTimelineWaveformAnalysisJob,
  listener: TimelineWaveformAnalysisProgressListener,
): void {
  if (activeJob.previewProgress !== undefined && activeJob.previewWaveform) {
    listener.onProgress?.(activeJob.previewProgress, activeJob.previewWaveform);
  }
  if (activeJob.pyramidProgress) {
    listener.onPyramidProgress?.(activeJob.pyramidProgress);
  }
}

function addTimelineWaveformAnalysisListener(
  activeJob: ActiveTimelineWaveformAnalysisJob,
  options: GenerateTimelineWaveformAnalysisOptions,
): () => void {
  const listener: TimelineWaveformAnalysisProgressListener = {
    onProgress: options.onProgress,
    onPyramidProgress: options.onPyramidProgress,
  };

  if (!listener.onProgress && !listener.onPyramidProgress) {
    return () => undefined;
  }

  activeJob.listeners.add(listener);
  replayTimelineWaveformAnalysisProgress(activeJob, listener);
  return () => {
    activeJob.listeners.delete(listener);
  };
}

function createPyramidTimeoutSignal(
  parent: AbortSignal | undefined,
  timeoutMs: number,
): { signal: AbortSignal; dispose: () => void } {
  const controller = new AbortController();
  let disposed = false;
  const timeout = globalThis.setTimeout(() => {
    if (!disposed && !controller.signal.aborted) {
      controller.abort(new DOMException('Audio waveform pyramid generation timed out', 'TimeoutError'));
    }
  }, Math.max(1000, timeoutMs));

  const abortFromParent = () => {
    if (!controller.signal.aborted) {
      controller.abort(parent?.reason ?? new DOMException('Audio waveform generation cancelled', 'AbortError'));
    }
  };
  parent?.addEventListener('abort', abortFromParent, { once: true });
  if (parent?.aborted) abortFromParent();

  return {
    signal: controller.signal,
    dispose: () => {
      disposed = true;
      globalThis.clearTimeout(timeout);
      parent?.removeEventListener('abort', abortFromParent);
    },
  };
}

export async function generateTimelineWaveformAnalysisForFile(
  file: File,
  options: GenerateTimelineWaveformAnalysisOptions = {},
): Promise<TimelineWaveformAnalysisResult> {
  const jobKey = getTimelineWaveformAnalysisJobKey(file, options);
  assertCurrentAnalysis(options);
  const scope = getSourceWaveformProjectScope();
  const activeTimelineWaveformAnalysisJobs = jobsByProject.get(scope) ?? new Map<string, ActiveTimelineWaveformAnalysisJob>();
  if (!jobsByProject.has(scope)) {
    jobsByProject.set(scope, activeTimelineWaveformAnalysisJobs);
  }
  const completedResults = sourceWaveformAnalysisCacheForFile(file, options.mediaFileId);
  const completed = options.reuseCompleted !== false ? completedResults.get(jobKey) : undefined;
  if (completed) {
    options.onProgress?.(100, completed.waveform);
    return completed;
  }
  const activeJob = activeTimelineWaveformAnalysisJobs.get(jobKey);
  if (activeJob) {
    const disposeListener = addTimelineWaveformAnalysisListener(activeJob, options);
    const result = await (options.signal
      ? Promise.race([activeJob.promise, abortSignalPromise(options.signal)])
      : activeJob.promise).finally(disposeListener);
    options.onProgress?.(100, result.waveform);
    return result;
  }

  const nextJob: ActiveTimelineWaveformAnalysisJob = {
    promise: Promise.resolve({ waveform: [] }),
    listeners: new Set(),
  };
  addTimelineWaveformAnalysisListener(nextJob, options);

  const wrappedOptions: GenerateTimelineWaveformAnalysisOptions = {
    ...options,
    isCurrent: () => getSourceWaveformProjectScope() === scope && options.isCurrent?.() !== false,
    onProgress: (progress, partialWaveform) => {
      nextJob.previewProgress = progress;
      nextJob.previewWaveform = partialWaveform;
      nextJob.listeners.forEach(listener => listener.onProgress?.(progress, partialWaveform));
    },
    onPyramidProgress: (progress) => {
      nextJob.pyramidProgress = progress;
      nextJob.listeners.forEach(listener => listener.onPyramidProgress?.(progress));
    },
  };

  nextJob.promise = generateTimelineWaveformAnalysisForFileUncached(file, wrappedOptions)
    .then(result => {
      // A pyramid failure must remain retryable, rather than caching fallback
      // previews as completed analysis forever.
      // A memory-only pyramid is saved later under another id; reusing it would keep stale refs.
      if ((result.pyramid && result.pyramidStorage !== 'memory') || options.includePyramid === false) {
        rememberSourceWaveformAnalysis(completedResults, jobKey, result);
      }
      return result;
    })
    .finally(() => {
      activeTimelineWaveformAnalysisJobs.delete(jobKey);
      nextJob.listeners.clear();
    });
  activeTimelineWaveformAnalysisJobs.set(jobKey, nextJob);
  return nextJob.promise;
}

async function findReusableSourceWaveformPyramid(input: {
  store: AudioArtifactStore;
  mediaFileId: string;
  sourceFingerprint: string;
  clipAudioStateHash?: string;
  sampleRate: number;
  channelLayout: AudioChannelLayout;
  duration: number;
}): Promise<{
  pyramid: TimelineWaveformPyramid;
  audioAnalysisRefs: MediaFileAudioAnalysisRefs;
} | null> {
  const analyzerVersion = createWaveformPyramidAnalyzerVersion();
  const candidates = await input.store.listAnalysisArtifacts(input.mediaFileId, 'waveform-pyramid');
  const expectedInput = {
    mediaFileId: input.mediaFileId,
    sourceFingerprint: input.sourceFingerprint,
    kind: 'waveform-pyramid' as const,
    analyzerVersion,
    channelLayout: input.channelLayout,
    sampleRate: input.sampleRate,
    duration: input.duration,
    clipAudioStateHash: input.clipAudioStateHash,
  };
  const artifact = candidates.find(candidate => (
    !isAudioAnalysisArtifactStaleForInput(candidate, expectedInput)
    && Boolean(candidate.metadata?.waveformManifest)
  ));

  const manifest = artifact?.metadata?.waveformManifest as WaveformPyramidManifest | undefined;
  if (!artifact || !manifest) return null;

  const pyramid = await readTimelineWaveformPyramid(manifest, input.store);
  primeTimelineWaveformPyramidCache([
    artifact.id,
    artifact.manifestRef.artifactId,
  ], pyramid);

  return {
    pyramid,
    audioAnalysisRefs: {
      waveformPyramidId: artifact.manifestRef.artifactId,
    },
  };
}

async function readSavedSourceWaveform(file: File, options: GenerateTimelineWaveformAnalysisOptions): Promise<TimelineWaveformAnalysisResult | null> {
  if (options.reusePersisted === false || !options.mediaFileId) return null;
  const store = createCurrentAudioArtifactStore();
  const saved = await findSavedSourceWaveform(file, options.mediaFileId, options.clipAudioStateHash, store)
    .catch(error => treatPausedStorageAsMiss<Awaited<ReturnType<typeof findSavedSourceWaveform>>>(error, 'Saved waveform lookup'));
  assertCurrentAnalysis(options);
  if (saved) {
    try {
      const pyramid = await readTimelineWaveformPyramid(saved.manifest, store);
      const preview = await previewSavedSourceWaveform(pyramid, {
        samplesPerSecond: options.samplesPerSecond ?? DEFAULT_LEGACY_SAMPLES_PER_SECOND,
        maxSamples: options.maxPreviewSamples, signal: options.signal,
      });
      assertCurrentAnalysis(options);
      primeTimelineWaveformPyramidCache([saved.artifact.id, saved.artifact.manifestRef.artifactId], pyramid);
      options.onProgress?.(100, preview.waveform);
      return { ...preview, ...(options.includePyramid === false ? {} : {
        pyramid, audioAnalysisRefs: { waveformPyramidId: saved.artifact.manifestRef.artifactId },
      }) };
    } catch (error) {
      assertCurrentAnalysis(options);
      log.debug('Saved waveform payload unavailable; regenerating source waveform', error);
    }
  }
  return null;
}

async function generateTimelineWaveformAnalysisForFileUncached(
  file: File,
  options: GenerateTimelineWaveformAnalysisOptions = {},
): Promise<TimelineWaveformAnalysisResult> {
  assertCurrentAnalysis(options);
  const saved = await readSavedSourceWaveform(file, options);
  if (saved) return saved;
  if (options.background === false) return decodeTimelineWaveformAnalysisForFile(file, options);
  // Progress of the decode and the pyramid tells the queue that this source has not hung.
  return runBackgroundSourceWaveform(progress => oneTabPerSource(options.mediaFileId, () => readSavedSourceWaveform(file, options), () => decodeTimelineWaveformAnalysisForFile(file, {
    ...options,
    onProgress: options.onProgress && ((value, preview) => { progress(); options.onProgress!(value, preview); }),
    onPyramidProgress: value => { progress(); options.onPyramidProgress?.(value); },
  }), options.signal), options.signal, {
    ms: SOURCE_WAVEFORM_STALL_MS,
    onStall: () => log.warn('Source waveform analysis made no progress; the next sources go on without it', {
      name: file.name, mediaFileId: options.mediaFileId, stalledAfterMs: SOURCE_WAVEFORM_STALL_MS,
    }),
  });
}

async function decodeTimelineWaveformAnalysisForFile(file: File, options: GenerateTimelineWaveformAnalysisOptions): Promise<TimelineWaveformAnalysisResult> {
  assertCurrentAnalysis(options);
  // One AudioContext per source waveform job, created synchronously when the
  // job starts: later callers join the active job and share this context,
  // and it is closed when the job settles (decode-service dispose below).
  const audioContext = new AudioContext();
  const decodeService = new AudioDecodeService({
    limits: {
      maxSourceBytes: Number.MAX_SAFE_INTEGER,
      maxDecodedPcmBytes: Number.MAX_SAFE_INTEGER,
    },
    createAudioContext: () => audioContext,
  });
  try {
    assertCurrentAnalysis(options);
    // Hour-long PCM stems: streamed peak decimation in a worker instead of a multi-GB whole-file decode.
    const longWav = await readLongPcmWavInfo(file);
    if (longWav) {
      const peaks = await buildPeakDecimatedAudioBuffer(file, longWav, {
        signal: options.signal,
        onProgress: (fraction, preview) => options.onProgress?.(Math.round(fraction * LONG_WAV_READ_PROGRESS), preview),
      });
      // Reading dominated; the analysis of the small peak source fills the rest of the preview range.
      return await generateTimelineWaveformAnalysisFromBuffer(file, async () => sha256ArrayBuffer(await readLongWavFingerprintBytes(file)), peaks, {
        ...options,
        onProgress: options.onProgress && ((progress, partial) => options.onProgress!(
          progress >= 100 ? 100 : LONG_WAV_READ_PROGRESS + Math.round((Math.min(70, progress) / 70) * (70 - LONG_WAV_READ_PROGRESS)),
          partial,
        )),
      });
    }
    // Long recordings are decoded while the worker reads them instead of into one AudioBuffer.
    const streamed = await withStreamedAudio(file, audio => generateTimelineWaveformAnalysisFromBuffer(
      file, () => hashSourceContent(file, { signal: options.signal }), audio, options,
    ), options.signal);
    if (streamed) return streamed;
    assertCurrentAnalysis(options);
    // Browser decodeAudioData first, then the container/WebCodecs and FFmpeg paths;
    // the whole chain is shared with the audio proxy of the same source.
    const { buffer: audioBuffer } = await decodeSourceAudioShared(file, {
      browserAttempt: {
        id: BROWSER_AUDIO_DECODE_DECODER_ID,
        decode: () => decodeService.decodeAudioBuffer(
          { kind: 'file', file },
          {
            mediaFileId: options.mediaFileId ?? `file:${file.name}:${file.size}:${file.lastModified}`,
            sourceFingerprint: `file:${file.name}:${file.size}:${file.lastModified}`,
            clipAudioStateHash: options.clipAudioStateHash,
            signal: options.signal,
            metadata: {
              source: 'timeline-waveform-pyramid',
              sourceFileName: file.name,
              sourceFileSize: file.size,
              sourceLastModified: file.lastModified,
            },
          },
        ),
      },
      signal: options.signal,
    });
    assertCurrentAnalysis(options);
    return await generateTimelineWaveformAnalysisFromBuffer(file, () => hashSourceContent(file, { signal: options.signal }), audioBuffer, options);
  } finally {
    decodeService.dispose();
  }
}

async function generateTimelineWaveformAnalysisFromBuffer(
  file: File,
  hashSource: () => Promise<string>,
  audioBuffer: WaveformPcmSource,
  options: GenerateTimelineWaveformAnalysisOptions,
): Promise<TimelineWaveformAnalysisResult> {
  const includePyramid = options.includePyramid !== false;
  // Hashing a large source takes longer than its audio, so it runs alongside; a failure counts when it is awaited.
  const sourceHash = includePyramid ? hashSource() : null;
  sourceHash?.catch(() => undefined);
  const { preview, levels, packedPayload } = await analyzeSourceWaveform(audioBuffer, {
    samplesPerSecond: options.samplesPerSecond ?? DEFAULT_LEGACY_SAMPLES_PER_SECOND,
    maxSamples: options.maxPreviewSamples,
    bucketSizes: includePyramid ? DEFAULT_WAVEFORM_PYRAMID_BUCKET_SIZES : undefined,
    onProgress: options.onProgress,
    signal: options.signal,
    includePartialPreview: options.includePartialPreview !== false,
  });
  assertCurrentAnalysis(options);
  if (!sourceHash) {
    options.onProgress?.(100, preview.waveform);
    return preview;
  }

  try {
    const hash = await sourceHash;
    assertCurrentAnalysis(options);
    const mediaFileId = options.mediaFileId ?? `file:${file.name}:${file.size}:${file.lastModified}`;
    const sourceFingerprint = `sha256:${hash}`;
    const store = createCurrentAudioArtifactStore();
    const reusable = options.reusePersisted !== false ? await findReusableSourceWaveformPyramid({
      store,
      mediaFileId,
      sourceFingerprint,
      clipAudioStateHash: options.clipAudioStateHash,
      sampleRate: audioBuffer.sampleRate,
      channelLayout: describeSourceWaveformChannelLayout(audioBuffer.numberOfChannels),
      duration: audioBuffer.duration,
    }).catch(error => treatPausedStorageAsMiss<Awaited<ReturnType<typeof findReusableSourceWaveformPyramid>>>(error, 'Saved waveform pyramid lookup')) : null;
    assertCurrentAnalysis(options);
    if (reusable) {
      options.onProgress?.(100, preview.waveform);
      return {
        ...preview,
        pyramid: reusable.pyramid,
        audioAnalysisRefs: reusable.audioAnalysisRefs,
      };
    }

    const pyramidMetadata = {
      sourceFileName: file.name,
      sourceFileSize: file.size,
      sourceLastModified: file.lastModified,
      sourceContentSample: await sampleSourceContent(file).catch(() => null),
    };
    assertCurrentAnalysis(options);
    const analyzed = createPyramidDataFromLevelStats(audioBuffer.sampleRate, audioBuffer.duration, levels);
    const storeInto = async (artifactStore: AudioArtifactStore, payload?: ArrayBuffer) => {
      const generator = new WaveformPyramidGenerator({ artifactStore });
      const pyramidSignal = createPyramidTimeoutSignal(
        options.signal,
        options.pyramidTimeoutMs ?? DEFAULT_PYRAMID_TIMEOUT_MS,
      );
      const generation = generator.storePyramid({
        mediaFileId,
        sourceFingerprint,
        pyramid: analyzed,
        packedPayload: payload,
        clipAudioStateHash: options.clipAudioStateHash,
        decoderId: 'browser-audio-context',
        decoderVersion: '1.0.0',
        metadata: pyramidMetadata,
      }, {
        signal: pyramidSignal.signal,
        onProgress: progress => { assertCurrentAnalysis(options); options.onPyramidProgress?.(progress); },
      });
      generation.catch(() => undefined);
      return await Promise.race([
        generation,
        abortSignalPromise(pyramidSignal.signal),
      ]).finally(() => {
        pyramidSignal.dispose();
      });
    };

    // Read-only tab or paused folder access: compute in memory now, save when writing resumes.
    let storage = currentPyramidStorageMode();
    let generated: Awaited<ReturnType<typeof storeInto>>;
    try {
      generated = await storeInto(storage === 'memory' ? createMemoryAudioArtifactStore() : store, packedPayload);
    } catch (error) {
      if (storage === 'memory' || !isTransientArtifactStorageError(error)) throw error;
      assertCurrentAnalysis(options);
      noteFolderAccessFailure(error);
      log.info('Waveform pyramid storage is unavailable; keeping the pyramid in memory until it can be saved', { mediaFileId });
      storage = 'memory';
      // The first attempt may have handed the payload to the storage worker; it is packed again.
      generated = await storeInto(createMemoryAudioArtifactStore());
    }

    const pyramid = generated.pyramid;
    assertCurrentAnalysis(options);

    primeTimelineWaveformPyramidCache([
      generated.artifact.id,
      generated.artifact.manifestRef.artifactId,
      generated.analysisRef.artifactId,
      generated.manifest.packedPayload?.artifactId,
    ], pyramid);
    if (storage === 'memory') {
      rememberDeferredPyramid({
        memoryRef: generated.artifact.manifestRef.artifactId,
        request: {
          mediaFileId,
          sourceFingerprint,
          pyramid,
          clipAudioStateHash: options.clipAudioStateHash,
          decoderId: 'browser-audio-context',
          decoderVersion: '1.0.0',
          metadata: pyramidMetadata,
        },
      });
    }

    return {
      ...preview,
      pyramid,
      audioAnalysisRefs: {
        waveformPyramidId: generated.artifact.manifestRef.artifactId,
      },
      ...(storage === 'memory' ? { pyramidStorage: 'memory' as const } : {}),
    };
  } catch (error) {
    assertCurrentAnalysis(options);
    log.warn('Waveform pyramid generation failed; using legacy waveform fallback.', error);
    return preview;
  }
}
