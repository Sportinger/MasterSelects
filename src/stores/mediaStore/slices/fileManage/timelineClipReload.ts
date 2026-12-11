import type { TimelineClip } from '../../../../types/timeline';
import { captureEditorAsyncMutation } from '../../../../services/project/repository/transaction/editorAsyncMutation';
import { thumbnailCacheService } from '../../../../services/thumbnailCacheService';
import { readLottieMetadata } from '../../../../services/vectorAnimation/lottieMetadata';
import { readRiveMetadata } from '../../../../services/vectorAnimation/riveMetadata';
import { isVectorAnimationSourceType } from '../../../../types/vectorAnimation';
import { createPrimaryMediaObjectUrl } from '../../../../services/project/mediaObjectUrlManager';
import {
  getModelSequenceFrameUrl,
  resolveModelSequenceData,
} from '../../../../utils/modelSequence';
import { resolveGaussianSplatSequenceData } from '../../../../utils/gaussianSplatSequence';
import { useTimelineStore } from '../../../timeline';
import { blobUrlManager } from '../../../timeline/helpers/blobUrlManager';
import { useMediaStore } from '../..';
import { fileManageLog as log } from './log';
import {
  createSourceReplacementClipAudioPatch,
  invalidateMediaSourceReplacementCaches,
} from './sourceReplacementCache';
import { bindRuntimeToClip } from '../../../../services/mediaRuntime/clipBindings';
import { msg } from '../../../../i18n';

/** A setting of the clip, not of the file: a reload keeps it. */
const sceneEffectorsOf = ({ source }: TimelineClip): { threeDEffectorsEnabled?: boolean } => source?.threeDEffectorsEnabled === undefined ? {} : { threeDEffectorsEnabled: source.threeDEffectorsEnabled };

/**
 * Update timeline clips with reloaded file.
 * Rebinds video/audio clip sources to the replacement file runtime.
 * Exported for use by projectSync auto-relink.
 */
export type UpdateTimelineClipsOptions = {
  generateThumbnails?: boolean;
  invalidateCaches?: boolean;
  fileHash?: string;
  /** Revision source; a system source such as 'background' makes no Undo step. */
  source?: string;
  /**
   * The same content again (shared media shown, a linked original connected, the project copy of a file): the clips
   * keep their waveform and analysis references. Without it the file counts as a new source and they are cleared,
   * also when the caller invalidated the caches itself (reloadFile).
   */
  sameSource?: boolean;
};

export async function updateTimelineClips(
  mediaFileId: string,
  file: File,
  options: UpdateTimelineClipsOptions = {},
): Promise<void> {
  const generateThumbnails = options.generateThumbnails !== false;
  const shouldInvalidateCaches = options.invalidateCaches !== false;
  // The same file again keeps its waveform and analysis: clearing them wrote a change to every clip of it, which in
  // a shared project lands on other people's clips. A new source (reloadFile, relink) still clears stale references.
  const audioPatchOf = (clip: TimelineClip) => (options.sameSource ? {} : createSourceReplacementClipAudioPatch(clip));
  const originalTimeline = useTimelineStore.getState(), timelineSessionId = originalTimeline.timelineSessionId;
  const binding = captureEditorAsyncMutation(msg('Reload timeline source'), () => useTimelineStore.getState().timelineSessionId === timelineSessionId && useMediaStore.getState().files.find(entry => entry.id === mediaFileId)?.file === file, { source: options.source });
  const timelineStore = new Proxy(originalTimeline, { get(target, key, receiver) {
    const value = Reflect.get(target, key, receiver);
    if (key !== 'updateClip') return value;
    return (id: string, patch: Parameters<typeof originalTimeline.updateClip>[1]) => {
      if (!binding.isCurrent()) return;
      const current = useTimelineStore.getState().clips.find(clip => clip.id === id);
      const original = originalTimeline.clips.find(clip => clip.id === id);
      if (!current || current.file !== original?.file || current.source !== original?.source) return;
      binding.run(() => originalTimeline.updateClip(id, patch));
    };
  } });
  const mediaFile = useMediaStore.getState().files.find((entry) => entry.id === mediaFileId);
  const fileHash = options.fileHash ?? mediaFile?.fileHash;
  const clips = timelineStore.clips.filter(
    c => c.source?.mediaFileId === mediaFileId && c.needsReload
  );

  if (clips.length === 0) {
    // Debug: check if there are clips that need reload but with different mediaFileId
    const allNeedReload = timelineStore.clips.filter(c => c.needsReload);
    if (allNeedReload.length > 0) {
      log.debug(`No clips matched for mediaFileId ${mediaFileId}, but ${allNeedReload.length} clips need reload`, {
        mediaFileId,
        clipMediaIds: allNeedReload.map(c => c.source?.mediaFileId).slice(0, 5),
      });
    }
    return;
  }

  if (shouldInvalidateCaches) {
    await invalidateMediaSourceReplacementCaches(mediaFileId, mediaFile, clips);
  }

  if (!binding.isCurrent()) return;
  let sharedFileUrl: string | undefined;
  const getSharedFileUrl = () => {
    sharedFileUrl ??= mediaFile?.url || createPrimaryMediaObjectUrl(mediaFileId, file);
    return sharedFileUrl;
  };

  for (const clip of clips) {
    if (!binding.isCurrent()) return;
    const trackType = timelineStore.tracks.find((track) => track.id === clip.trackId)?.type;
    const sourceType = trackType === 'audio' ? 'audio' : clip.source?.type;

    if (sourceType === 'video') {
      const naturalDuration = clip.source?.naturalDuration || mediaFile?.duration || clip.duration;
      const sourceUrl = getSharedFileUrl();
      const updates = {
        ...audioPatchOf(clip),
        file,
        needsReload: false,
        isLoading: false,
        source: {
          type: 'video' as const,
          naturalDuration,
          mediaFileId,
          ...sceneEffectorsOf(clip),
        },
      };
      const runtimeClip = bindRuntimeToClip({ ...clip, ...updates }, { file, mediaFileId });
      timelineStore.updateClip(clip.id, { ...updates, source: runtimeClip.source });
      if (generateThumbnails) {
        void thumbnailCacheService.generateForSourceUrl(mediaFileId, sourceUrl, naturalDuration, fileHash);
      }
    } else if (sourceType === 'audio') {
      const naturalDuration = clip.source?.naturalDuration || mediaFile?.duration || clip.duration;
      if (mediaFile?.type === 'video' && mediaFile.hasAudio === false) {
        if (!binding.isCurrent()) return;
        timelineStore.updateClip(clip.id, {
          file: undefined,
          needsReload: true,
          isLoading: false,
          source: {
            type: 'audio',
            naturalDuration,
            mediaFileId,
            ...sceneEffectorsOf(clip),
          },
        });
        continue;
      }
      const updates = {
        ...audioPatchOf(clip),
        file,
        needsReload: false,
        isLoading: false,
        source: {
          type: 'audio' as const,
          naturalDuration,
          mediaFileId,
          ...sceneEffectorsOf(clip),
        },
      };
      const runtimeClip = bindRuntimeToClip({ ...clip, ...updates }, { file, mediaFileId });
      timelineStore.updateClip(clip.id, { ...updates, source: runtimeClip.source });
    } else if (sourceType === 'image') {
      const imageUrl = getSharedFileUrl();
      const naturalDuration = clip.source?.naturalDuration || mediaFile?.duration || clip.duration;
      timelineStore.updateClip(clip.id, {
        ...audioPatchOf(clip),
        file,
        needsReload: false,
        isLoading: false,
        source: {
          type: 'image',
          imageUrl,
          naturalDuration,
          mediaFileId,
          ...sceneEffectorsOf(clip),
        },
      });
    } else if (isVectorAnimationSourceType(sourceType)) {
      try {
        const metadata = sourceType === 'lottie'
          ? await readLottieMetadata(file)
          : await readRiveMetadata(file);

        if (!binding.isCurrent()) return;
        timelineStore.updateClip(clip.id, {
          ...audioPatchOf(clip),
          file,
          needsReload: false,
          isLoading: false,
          source: {
            ...clip.source!,
            type: sourceType,
            naturalDuration: metadata.duration ?? clip.duration,
            mediaFileId,
          },
        });
      } catch (error) {
        log.warn('Failed to reload vector animation for clip', { clipName: clip.name, sourceType, error });
        if (!binding.isCurrent()) return;
        timelineStore.updateClip(clip.id, {
          needsReload: false,
          isLoading: false,
        });
      }
    } else if (sourceType === 'model') {
      // 3D Model - create blob URL for the shared scene loader
      const modelSequence = resolveModelSequenceData(
        clip.source?.modelSequence,
        mediaFile?.modelSequence,
      );
      const sequenceModelUrl = getModelSequenceFrameUrl(modelSequence, 0);
      const modelUrl = sequenceModelUrl ?? (mediaFile?.url || blobUrlManager.create(clip.id, file, 'model'));
      timelineStore.updateClip(clip.id, {
        ...audioPatchOf(clip),
        file,
        needsReload: false,
        isLoading: false,
        source: {
          ...clip.source!,
          modelUrl,
          ...(modelSequence ? { modelSequence } : {}),
        },
      });
    } else if (sourceType === 'gaussian-avatar') {
      // Gaussian avatar - create blob URL for the renderer
      const gaussianAvatarUrl = mediaFile?.url || blobUrlManager.create(clip.id, file, 'model');
      timelineStore.updateClip(clip.id, {
        ...audioPatchOf(clip),
        file,
        needsReload: false,
        isLoading: false,
        source: {
          ...clip.source!,
          gaussianAvatarUrl,
          gaussianBlendshapes: clip.source?.gaussianBlendshapes || {},
        },
      });
    } else if (sourceType === 'gaussian-splat') {
      // Gaussian splat - create blob URL for the renderer
      const gaussianSplatSequence = resolveGaussianSplatSequenceData(
        clip.source?.gaussianSplatSequence,
        mediaFile?.gaussianSplatSequence,
      );
      const firstFrame = gaussianSplatSequence?.frames[0];
      const gaussianSplatUrl = firstFrame?.splatUrl ?? (mediaFile?.url || blobUrlManager.create(clip.id, file, 'file'));
      timelineStore.updateClip(clip.id, {
        ...audioPatchOf(clip),
        file,
        needsReload: false,
        isLoading: false,
        source: {
          ...clip.source!,
          gaussianSplatUrl,
          gaussianSplatFileName: firstFrame?.name ?? file.name,
          gaussianSplatFileHash: firstFrame ? undefined : fileHash,
          gaussianSplatRuntimeKey:
            firstFrame?.projectPath ??
            firstFrame?.absolutePath ??
            firstFrame?.sourcePath ??
            firstFrame?.name,
          gaussianSplatSequence,
          gaussianSplatSettings: clip.source?.gaussianSplatSettings,
        },
      });
    } else {
      // Unknown type - just update the file reference
      timelineStore.updateClip(clip.id, {
        ...audioPatchOf(clip),
        file,
        needsReload: false,
        isLoading: false,
      });
    }
  }

  log.debug(`Updated ${clips.length} timeline clips`);
}
