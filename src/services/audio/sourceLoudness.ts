import type { SerializableClip, TimelineClip } from '../../types/timeline';
import type { MediaFile } from '../../stores/mediaStore/types';
import { useMediaStore } from '../../stores/mediaStore';
import { useTimelineStore } from '../../stores/timeline';
import { Logger } from '../logger';
import { renderHostPort } from '../render/renderHostPort';
import { runEditorBackgroundWrite } from '../project/repository/transaction/editorTransactionBinding';
import { readMediaRuntimeState, readTimelineRuntimeState } from '../timeline/timelineRuntimeCoordinator';
import {
  getCachedTimelineLoudnessEnvelope,
  loadTimelineLoudnessEnvelope,
  primeTimelineLoudnessEnvelopeCache,
  readTimelineLoudnessEnvelope,
  type TimelineLoudnessEnvelope,
} from './timelineLoudnessEnvelopeCache';
import { msg } from '../../i18n';

/**
 * Loudness of the unprocessed source, in source seconds: the one place Audio Envelope and the flock
 * Audio Level read it from. It belongs to the media file (`audioAnalysisRefs.loudnessEnvelopeId`), so
 * every clip of that file shares it and trims only change where it is sampled. A clip's processed
 * loudness runs in clip time and is never used here. A missing analysis is started on its own.
 */

const log = Logger.create('SourceLoudness');

/** Decoding reads the whole file into memory, so a very large file waits for an explicit request. */
const MAX_AUTOMATIC_BYTES = 1024 ** 3;

export type SourceLoudnessClip = Pick<SerializableClip, 'id' | 'name'>
  & Partial<Pick<TimelineClip, 'mediaFileId' | 'source' | 'isComposition' | 'audioState'>>;

export type SourceLoudness =
  | { status: 'ready'; key: string; refId: string; envelope: TimelineLoudnessEnvelope }
  | { status: 'busy' | 'failed' | 'missing'; message: string };

interface Target {
  key: string;
  name: string;
  refId?: string;
  file?: MediaFile;
}
interface Failure { message: string; refId?: string; file?: File; url?: string; projectPath?: string }

const jobs = new Map<string, Promise<void>>();
const failures = new Map<string, Failure>();
const wanted = new Set<string>();
const listeners = new Set<() => void>();
let revision = 0;
let changes = 0;
let analysisQueue: Promise<unknown> = Promise.resolve();

/** Counts analyses that became available. */
export function getSourceLoudnessRevision(): number { return revision; }
/** Counts every status change, failures included. */
export function getSourceLoudnessChanges(): number { return changes; }
export function subscribeSourceLoudness(listener: () => void): () => void {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}

function changed(): void {
  changes += 1;
  for (const listener of listeners) listener();
  renderHostPort.requestRender();
}

function findTarget(clip: SourceLoudnessClip): Target | null {
  const name = clip.name;
  if (clip.isComposition) {
    // A composition has no media file; its clip keeps the loudness of the mixdown.
    return { key: `clip:${clip.id}`, name, refId: clip.audioState?.sourceAnalysisRefs?.loudnessEnvelopeId };
  }
  const mediaId = clip.source?.mediaFileId ?? clip.mediaFileId;
  const file = mediaId ? readMediaRuntimeState(useMediaStore).files.find(item => item.id === mediaId) : undefined;
  return file ? { key: file.id, name: file.name ?? name, file, refId: file.audioAnalysisRefs?.loudnessEnvelopeId } : null;
}

/** A failure counts until the file is relinked or another analysis is stored. */
function currentFailure(target: Target): Failure | undefined {
  const failure = failures.get(target.key);
  return failure && failure.refId === target.refId && failure.file === target.file?.file
    && failure.url === target.file?.url && failure.projectPath === target.file?.projectPath ? failure : undefined;
}

/** An undecodable file yields one silent second (AudioExtractor); that is not its loudness. */
function coversFile(duration: number, file: MediaFile): boolean {
  return duration > 1.001 || !(file.duration && file.duration > 1.5);
}

function storeRef(file: MediaFile, refId: string): void {
  failures.delete(file.id);
  revision += 1;
  if (file.audioAnalysisRefs?.loudnessEnvelopeId !== refId) {
    runEditorBackgroundWrite('Loudness analysis', () => useMediaStore.setState(state => ({
      files: state.files.map(item => item.id === file.id
        ? { ...item, audioAnalysisRefs: { ...item.audioAnalysisRefs, loudnessEnvelopeId: refId } } : item),
    })));
  }
  // Frames rendered without the analysis are stale once a node has asked for it.
  const timeline = readTimelineRuntimeState(useTimelineStore);
  if (wanted.has(file.id) && !timeline.isExporting) timeline.invalidateCache();
}

async function analyze(target: Target, automatic: boolean): Promise<void> {
  const file = target.file;
  if (!file) throw new Error(`Loudness of "${target.name}" is missing. Select that clip and run Loudness > Generate in its Source inspector.`);
  const [{ mediaFileCanHaveAudio, resolveMediaFileSourceFile }, { audioExtractor }, { LoudnessEnvelopeGenerator },
    { createCurrentAudioArtifactStore }, { createFileAudioSourceFingerprint }, orchestrator] = await Promise.all([
    import('../../stores/mediaStore/slices/fileManage/sourceResolution'),
    import('../../engine/audio/AudioExtractor'),
    import('./LoudnessEnvelopeGenerator'),
    import('./timelineWaveformPyramidCache'),
    import('./ProcessedWaveformPyramidService'),
    import('./ClipAudioAnalysisOrchestrator'),
  ]);
  if (!mediaFileCanHaveAudio(file)) throw new Error(`"${target.name}" has no audio.`);
  const source = await resolveMediaFileSourceFile(file);
  if (!source) throw new Error(`"${target.name}" is offline. Relink it to analyze its loudness.`);
  if (automatic && source.size > MAX_AUTOMATIC_BYTES) {
    throw new Error(`"${target.name}" is ${(source.size / 1024 ** 3).toFixed(1)} GB, too large to analyze automatically. Use Analyze loudness in the Audio Envelope inspector.`);
  }
  const sourceFingerprint = await createFileAudioSourceFingerprint(source);
  const buffer = await audioExtractor.extractAudio(source, file.id);
  if (!coversFile(buffer.duration, file)) throw new Error(`The audio of "${target.name}" could not be decoded.`);
  const store = createCurrentAudioArtifactStore();
  const generated = await new LoudnessEnvelopeGenerator({ artifactStore: store }).generate({
    mediaFileId: file.id, sourceFingerprint, buffer,
    decoderId: orchestrator.SOURCE_AUDIO_ANALYSIS_DECODER_ID,
    decoderVersion: orchestrator.CLIP_AUDIO_ANALYSIS_DECODER_VERSION,
    metadata: { mediaFileName: file.name },
  });
  const envelope = await readTimelineLoudnessEnvelope(generated.manifest, store);
  const refId = generated.artifact.manifestRef.artifactId;
  primeTimelineLoudnessEnvelopeCache([generated.artifact.id, refId, generated.analysisRef.artifactId], envelope);
  const current = readMediaRuntimeState(useMediaStore).files.find(item => item.id === file.id);
  // Removed, or replaced by other content, while the analysis ran.
  if (current && current.fileHash === file.fileHash) storeRef(current, refId);
}

function start(target: Target, automatic: boolean): Promise<void> {
  const running = jobs.get(target.key);
  if (running) return running;
  const job = (async () => {
    try {
      if (target.refId) {
        const stored = await loadTimelineLoudnessEnvelope(target.refId).catch(error => {
          log.warn('Stored loudness analysis could not be read', { name: target.name, error });
          return null;
        });
        if (stored) { failures.delete(target.key); revision += 1; return; }
      }
      // One file at a time: each analysis holds the decoded audio of a whole file.
      const run = analysisQueue.then(() => analyze(target, automatic));
      analysisQueue = run.catch(() => undefined);
      await run;
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      failures.set(target.key, { message, refId: target.refId, file: target.file?.file,
        url: target.file?.url, projectPath: target.file?.projectPath });
      log.warn('Loudness analysis unavailable', { name: target.name, message });
    }
  })().finally(() => { jobs.delete(target.key); changed(); });
  jobs.set(target.key, job);
  return job;
}

/** The loudness to sample for a clip now, or why there is none. Starts a missing analysis unless told not to. */
export function resolveSourceLoudness(clip: SourceLoudnessClip | undefined, options: { start?: boolean } = {}): SourceLoudness {
  if (!clip) return { status: 'missing', message: msg('Choose an audio source.') };
  const target = findTarget(clip);
  if (!target) return { status: 'missing', message: `"${clip.name}" has no media file to analyze.` };
  wanted.add(target.key);
  const envelope = getCachedTimelineLoudnessEnvelope(target.refId);
  if (envelope && target.refId) return { status: 'ready', key: target.key, refId: target.refId, envelope };
  if (!jobs.has(target.key)) {
    const failure = currentFailure(target);
    if (failure) return { status: 'failed', message: failure.message };
    if (options.start === false) return { status: 'missing', message: `Loudness of "${target.name}" is not analyzed yet.` };
    void start(target, true);
  }
  return { status: 'busy', message: `${target.refId ? 'Loading' : 'Analyzing'} loudness of "${target.name}"…` };
}

/** Wait until a clip's loudness is ready or known to be unavailable. An explicit request retries a failure. */
export async function prepareSourceLoudness(clip: SourceLoudnessClip | undefined, options: { explicit?: boolean } = {}): Promise<SourceLoudness> {
  const target = clip && findTarget(clip);
  if (target && !getCachedTimelineLoudnessEnvelope(target.refId) && (options.explicit || !currentFailure(target))) {
    wanted.add(target.key);
    await start(target, !options.explicit);
  }
  return resolveSourceLoudness(clip, { start: false });
}

/** Share a clip analysis of the whole, unprocessed source with the media file it was made from. */
export function shareSourceLoudness(mediaFileId: string, refId: string, duration: number): void {
  const file = readMediaRuntimeState(useMediaStore).files.find(item => item.id === mediaFileId);
  if (!file || !coversFile(duration, file)) return;
  storeRef(file, refId);
  changed();
}
