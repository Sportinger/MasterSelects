import { isStandIn } from '../../../services/mediaRuntime/remoteFile';
import type { MediaFile } from '../types';
import {
  SOURCE_WAVEFORM_MAX_PREVIEW_SAMPLES,
  SOURCE_WAVEFORM_PREVIEW_SAMPLES_PER_SECOND,
  generateTimelineWaveformAnalysisForFile,
  mapSourceWaveformPreviewProgress,
  mapSourceWaveformPyramidProgress,
} from '../../../services/audio/timelineWaveformPyramidCache';
import { Logger } from '../../../services/logger';
import { runEditorBackgroundWrite } from '../../../services/project/repository/transaction/editorTransactionBinding';
import { isUndecodableAudioSourceError } from '../../../services/audio/decode/errors';
import { shouldSkipWaveform } from '../../timeline/helpers/waveformHelpers';
import { msg } from '../../../i18n';

const log = Logger.create('MediaWaveform');

type MediaWaveformUpdate = Partial<Pick<
  MediaFile,
  'audioAnalysisRefs' | 'waveform' | 'waveformChannels' | 'waveformProgress' | 'waveformStatus'
>>;

type UpdateMediaWaveform = (id: string, updates: MediaWaveformUpdate) => void;
type ResolveMediaFile = (id: string) => MediaFile | undefined;
interface StartMediaFileWaveformGenerationOptions {
  force?: boolean;
}

const activeMediaWaveformJobs = new Map<string, Promise<void>>();

function canHaveSourceWaveform(mediaFile: MediaFile): boolean {
  return mediaFile.type === 'audio' || (mediaFile.type === 'video' && mediaFile.hasAudio !== false);
}

function hasReadyWaveform(mediaFile: MediaFile): boolean {
  return (mediaFile.waveform?.length ?? 0) > 0 && mediaFile.waveformStatus === 'ready';
}

/** Large camera files are not read for waveforms; their finished WAV audio proxy is. */
function hasReadyAudioProxy(mediaFile: MediaFile): boolean {
  return mediaFile.hasProxyAudio === true || mediaFile.audioProxyStatus === 'ready';
}

function getWaveformJobKey(mediaFile: MediaFile): string {
  const file = mediaFile.file;
  return [
    mediaFile.id,
    file?.name ?? mediaFile.name,
    file?.size ?? mediaFile.fileSize ?? 0,
    file?.lastModified ?? 0,
  ].join(':');
}

async function readAudioProxyForWaveform(mediaFile: MediaFile): Promise<File> {
  const { readStoredAudioProxyFile } = await import('../../../services/audio/AudioProxyService');
  const proxy = await readStoredAudioProxyFile(mediaFile);
  if (!proxy) throw new Error(`The audio proxy of ${mediaFile.name} is not readable.`);
  return proxy;
}

export function shouldPrepareMediaWaveform(
  mediaFile: MediaFile,
  options: StartMediaFileWaveformGenerationOptions = {},
): boolean {
  if (!canHaveSourceWaveform(mediaFile)) return false;
  if (!mediaFile.file || isStandIn(mediaFile.file)) return false;
  if (mediaFile.waveformStatus === 'generating') return false;
  if (!options.force && hasReadyWaveform(mediaFile)) return false;
  return true;
}

export function startMediaFileWaveformGeneration(
  mediaFile: MediaFile,
  updateMediaFileInStore: UpdateMediaWaveform,
  resolveMediaFile?: ResolveMediaFile,
  options: StartMediaFileWaveformGenerationOptions = {},
): void {
  if (!shouldPrepareMediaWaveform(mediaFile, options)) return;
  // The waveform is an analysis result: it arrives after awaits, when the action or import that asked for it has
  // ended. Each write is its own background revision, never an Undo step and never part of an open transaction.
  const updateMediaFile: UpdateMediaWaveform = (id, updates) =>
    runEditorBackgroundWrite(msg('Waveform'), () => updateMediaFileInStore(id, updates));

  const file = mediaFile.file;
  if (!file) return;

  const jobKey = getWaveformJobKey(mediaFile);
  if (activeMediaWaveformJobs.has(jobKey)) return;

  const isAudioOnly = mediaFile.type === 'audio';
  const fromAudioProxy = !isAudioOnly && shouldSkipWaveform(file, false) && hasReadyAudioProxy(mediaFile);
  if (!fromAudioProxy && shouldSkipWaveform(file, isAudioOnly)) {
    updateMediaFile(mediaFile.id, {
      waveformStatus: 'skipped',
      waveformProgress: 0,
    });
    return;
  }

  updateMediaFile(mediaFile.id, {
    waveformStatus: 'generating',
    waveformProgress: 0,
  });

  const job = (async () => {
    let lastProgress = -1;
    let lastProgressAt = 0;
    const reportProgress = (progress: number): void => {
      const rounded = Math.round(progress);
      if (rounded === lastProgress || (rounded < 99 && performance.now() - lastProgressAt < 500)) return;
      const current = resolveMediaFile?.(mediaFile.id);
      if (current && hasReadyWaveform(current)) return;
      lastProgress = rounded;
      lastProgressAt = performance.now();
      updateMediaFile(mediaFile.id, { waveformProgress: rounded, waveformStatus: 'generating' });
    };
    try {
      const source = fromAudioProxy ? await readAudioProxyForWaveform(mediaFile) : file;
      const analysis = await generateTimelineWaveformAnalysisForFile(source, {
        mediaFileId: mediaFile.id,
        includePyramid: true,
        background: true,
        reuseCompleted: options.force !== true,
        reusePersisted: options.force !== true,
        // Clips placed during the import join this job and show the waveform while it grows.
        includePartialPreview: true,
        samplesPerSecond: SOURCE_WAVEFORM_PREVIEW_SAMPLES_PER_SECOND,
        maxPreviewSamples: SOURCE_WAVEFORM_MAX_PREVIEW_SAMPLES,
        onProgress: progress => reportProgress(mapSourceWaveformPreviewProgress(progress)),
        onPyramidProgress: progress => reportProgress(mapSourceWaveformPyramidProgress(progress)),
      });

      updateMediaFile(mediaFile.id, {
        waveform: analysis.waveform,
        waveformChannels: analysis.waveformChannels,
        audioAnalysisRefs: analysis.audioAnalysisRefs
          ? {
              ...(resolveMediaFile?.(mediaFile.id)?.audioAnalysisRefs ?? mediaFile.audioAnalysisRefs ?? {}),
              ...analysis.audioAnalysisRefs,
            }
          : resolveMediaFile?.(mediaFile.id)?.audioAnalysisRefs ?? mediaFile.audioAnalysisRefs,
        waveformStatus: analysis.waveform.length > 0 ? 'ready' : 'error',
        waveformProgress: analysis.waveform.length > 0 ? 100 : 0,
      });
      if (fromAudioProxy && analysis.waveform.length > 0) {
        const { applyMediaWaveformToAudioClips } = await import('../../timeline/clip/videoLinkedAudioLoader');
        applyMediaWaveformToAudioClips(mediaFile.id);
      }
      log.debug('Prepared source waveform', {
        id: mediaFile.id,
        name: mediaFile.name,
        samples: analysis.waveform.length,
        channels: analysis.waveformChannels?.length ?? 1,
      });
    } catch (error) {
      updateMediaFile(mediaFile.id, {
        waveformStatus: 'error',
        waveformProgress: 0,
      });
      const details = { id: mediaFile.id, name: mediaFile.name, error };
      // 'Wave error' in the Media panel; the clip waveform analysis explains an undecodable source.
      if (isUndecodableAudioSourceError(error)) {
        log.debug('Failed to prepare source waveform', details);
      } else {
        log.warn('Failed to prepare source waveform', details);
      }
    }
  })().finally(() => {
    activeMediaWaveformJobs.delete(jobKey);
  });

  activeMediaWaveformJobs.set(jobKey, job);
}
