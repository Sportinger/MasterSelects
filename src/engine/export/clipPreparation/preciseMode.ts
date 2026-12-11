import { Logger } from '../../../services/logger';
import type { TimelineClip } from '../../../stores/timeline/types';
import type { MediaFile } from '../../../stores/mediaStore/types';
import type { ClipPreparationModeResult, ExportClipState } from '../ClipPreparation';
import { startExportCodecProvider } from './codecProviderStart';
import { createPreciseExportVideoElement, getClipWarmupSourceTime } from './mediaElements';
import { createExportRuntimeSource, getExportRuntimeOwnerId } from './runtimeBinding';
import { collectNestedVideoClips, type NestedVideoExportRange } from './nestedVideoClips';
import {
  collectShareableRegularVideoSourceKeys,
  getExportSourceKey,
} from './sourceSharing';
import { flags } from '../../featureFlags';
import { describeUnsupportedProviderPlan, isCodecProviderPlan, selectRuntimeFrameProviderPlan } from '../../../services/mediaRuntime/providerSelection';
import { isLiveInputClip, requireLiveInputExportVideo } from '../liveInputExport';
import { getCompositionFeedbackSourceId } from '../../../services/liveInputTimeline';

const log = Logger.create('ClipPreparation');

export async function initializePreciseMode(
  videoClips: TimelineClip[],
  clipStates: Map<string, ExportClipState>,
  mediaFiles: MediaFile[],
  exportRange: NestedVideoExportRange,
  exportRunId?: string
): Promise<ClipPreparationModeResult> {
  const preparedVideoClipIds = new Set<string>();
  const shareablePreciseSourceKeys = collectShareableRegularVideoSourceKeys(videoClips);
  const preparedRuntimeBindings = new Map<
    string,
    {
      runtimeOwnerId: string;
      runtimeSource: TimelineClip['source'];
    }
  >();
  const preparedPreciseVideos = new Map<
    string,
    {
      videoElement: HTMLVideoElement;
      objectUrl?: string;
    }
  >();
  const registerPreciseClip = async (clip: TimelineClip, warmupTime: number): Promise<boolean | null> => {
    if (preparedVideoClipIds.has(clip.id)) return null;
    preparedVideoClipIds.add(clip.id);

    // Composition feedback draws the previous exported frame: no stream to prepare.
    if (isLiveInputClip(clip) && getCompositionFeedbackSourceId(clip, (id) => mediaFiles.find((file) => file.id === id))) {
      return false;
    }
    if (isLiveInputClip(clip)) {
      const video = requireLiveInputExportVideo(clip);
      if (video.readyState < HTMLMediaElement.HAVE_CURRENT_DATA || video.videoWidth <= 0 || video.videoHeight <= 0) {
        throw new Error(`Live Input "${clip.name}" is connected but has not produced a video frame yet.`);
      }
      clipStates.set(clip.id, {
        clipId: clip.id,
        webCodecsPlayer: null,
        lastSampleIndex: 0,
        isSequential: false,
        preciseVideoElement: video,
        hasDedicatedPreciseVideoElement: false,
      });
      return false;
    }

    const runtimeBindingKey = getExportSourceKey(clip);
    const shareSourceResources = shareablePreciseSourceKeys.has(runtimeBindingKey);
    let runtimeBinding = shareSourceResources
      ? preparedRuntimeBindings.get(runtimeBindingKey)
      : undefined;
    let runtimeOwnerId: string | undefined;
    if (!runtimeBinding) {
      runtimeOwnerId = getExportRuntimeOwnerId(clip.id);
      runtimeBinding = {
        runtimeOwnerId,
        runtimeSource: createExportRuntimeSource(
          clip,
          runtimeOwnerId,
          null,
          exportRunId,
        ),
      };
      if (shareSourceResources) {
        preparedRuntimeBindings.set(runtimeBindingKey, runtimeBinding);
      }
    }
    // Record ownership before any async preparation can fail, so the outer
    // export cleanup also releases the runtime binding for the failing clip.
    clipStates.set(clip.id, {
      clipId: clip.id,
      webCodecsPlayer: null,
      lastSampleIndex: 0,
      isSequential: false,
      ...(runtimeOwnerId ? { runtimeOwnerId } : {}),
      runtimeSource: runtimeBinding.runtimeSource,
    });
    const mediaFileId = clip.mediaFileId || clip.source?.mediaFileId;
    const mediaFile = mediaFileId ? mediaFiles.find(f => f.id === mediaFileId) : null;
    const providerPlan = selectRuntimeFrameProviderPlan({
      videoCodecId: mediaFile?.videoCodecId,
      turboResEnabled: flags.turboResProRes,
    });
    if (providerPlan.backend === 'unsupported') {
      throw new Error(`Export does not support ${describeUnsupportedProviderPlan(providerPlan)} for clip "${clip.name}".`);
    }
    if (isCodecProviderPlan(providerPlan)) {
      clipStates.set(clip.id, {
        clipId: clip.id,
        frameProvider: null,
        webCodecsPlayer: null,
        lastSampleIndex: 0,
        isSequential: false,
        ...(runtimeOwnerId ? { runtimeOwnerId } : {}),
        runtimeSource: runtimeBinding.runtimeSource,
      });
      const frameProvider = await startExportCodecProvider(clip, mediaFile, runtimeBinding.runtimeSource, warmupTime);
      await frameProvider.seekExact(warmupTime);
      clipStates.set(clip.id, {
        clipId: clip.id,
        frameProvider,
        webCodecsPlayer: null,
        lastSampleIndex: 0,
        isSequential: false,
        ...(runtimeOwnerId ? { runtimeOwnerId } : {}),
        runtimeSource: runtimeBinding.runtimeSource,
      });
      return false;
    }
    let preparedVideo = shareSourceResources
      ? preparedPreciseVideos.get(runtimeBindingKey) ?? null
      : null;
    const ownsPreparedVideo = clip.source?.type === 'video' && !preparedVideo;
    if (ownsPreparedVideo) {
      preparedVideo = await createPreciseExportVideoElement(
        clip,
        mediaFile,
        warmupTime,
        exportRunId,
      );
      if (preparedVideo && shareSourceResources) {
        preparedPreciseVideos.set(runtimeBindingKey, preparedVideo);
      }
    }

    const preciseVideoElement = preparedVideo?.videoElement ?? clip.source?.videoElement ?? null;
    if (!preciseVideoElement) {
      throw new Error(`PRECISE export preparation could not load video source "${clip.name}".`);
    }
    clipStates.set(clip.id, {
      clipId: clip.id,
      webCodecsPlayer: null,
      lastSampleIndex: 0,
      isSequential: false,
      ...(runtimeOwnerId ? { runtimeOwnerId } : {}),
      runtimeSource: runtimeBinding.runtimeSource,
      preciseVideoElement,
      preciseVideoObjectUrl: ownsPreparedVideo
        ? preparedVideo?.objectUrl ?? null
        : null,
      hasDedicatedPreciseVideoElement: ownsPreparedVideo && !!preparedVideo,
    });

    return ownsPreparedVideo && !!preparedVideo;
  };

  let preciseClipCount = 0;
  let preciseNestedClipCount = 0;
  let dedicatedPreciseVideoCount = 0;
  const incomingTransitionIds = new Set(videoClips.flatMap((clip) =>
    clip.transitionOut ? [clip.transitionOut.linkedClipId] : [],
  ));

  for (const clip of videoClips) {
    if (clip.isComposition) {
      const nestedRange = incomingTransitionIds.has(clip.id) ? undefined : exportRange;
      for (const { clip: nestedClip } of collectNestedVideoClips(clip, nestedRange)) {
        const dedicated = await registerPreciseClip(
          nestedClip,
          getClipWarmupSourceTime(nestedClip, nestedClip.startTime),
        );
        if (dedicated === null) continue;
        if (dedicated) {
          dedicatedPreciseVideoCount += 1;
        }
        preciseNestedClipCount += 1;
      }
      // A composition's file is a placeholder, not another video source.
      continue;
    }

    if (clip.source?.type !== 'video') continue;
    const dedicated = await registerPreciseClip(clip, getClipWarmupSourceTime(clip, exportRange.startTime));
    if (dedicated === null) continue;
    if (dedicated) {
      dedicatedPreciseVideoCount += 1;
    }
    preciseClipCount += 1;
    log.debug(
      clipStates.get(clip.id)?.frameProvider
        ? `Clip ${clip.name}: PRECISE mode (TurboRes exact-frame seeking)`
        : `Clip ${clip.name}: PRECISE mode (HTMLVideoElement seeking)`,
    );
  }
  log.info(`Prepared ${preciseClipCount} clips for PRECISE export`);
  if (preciseNestedClipCount > 0) {
    log.info(`Registered ${preciseNestedClipCount} nested PRECISE export clips`);
  }
  if (dedicatedPreciseVideoCount > 0) {
    log.info(`Prepared ${dedicatedPreciseVideoCount} dedicated PRECISE export video elements`);
  }

  return {
    clipStates,
    parallelDecoder: null,
    useParallelDecode: false,
    exportMode: 'precise',
  };
}
