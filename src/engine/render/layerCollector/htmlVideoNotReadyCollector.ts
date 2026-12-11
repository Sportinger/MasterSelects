import type { LayerRenderData } from '../../core/types';
import { scrubSettleState } from '../../../services/scrubSettleState';
import { useTimelineStore } from '../../../stores/timeline';
import { MAX_DRAG_FALLBACK_DRIFT_SECONDS } from './constants';
import { resolveCachedScrubFrameSize } from '../compositeSourceSize';
import {
  getTargetVideoTime,
  isFrameNearTarget,
} from './collectionPredicates';
import {
  getDragHoldFrame,
  getPlaybackStallHoldFrame,
  getSafeLastFrameFallback,
  scheduleBackgroundScrubPreload,
} from './htmlVideoFrameCache';
import {
  filterPausedHtmlTargetFrame,
  pausedHtmlTargetFrameRate,
  shouldGuardPausedHtmlTargetFrames,
} from './htmlVideoPausedFrameGuard';
import type { HtmlVideoCollectRequest } from './htmlVideoCollector';
import { trackPresentedFrames } from '../../texture/presentedVideoFrames';

export function collectNotReadyHtmlVideo(
  request: HtmlVideoCollectRequest
): LayerRenderData | null {
  const { layer, video, deps, layerReuseKey, controller } = request;
  if (!deps.isExporting) trackPresentedFrames(video);
  const targetTime = getTargetVideoTime(layer, video);
  const isDragging = useTimelineStore.getState().isDraggingPlayhead;
  scheduleBackgroundScrubPreload(video, targetTime, deps, isDragging);
  const cacheSearchDistanceFrames = isDragging ? 10 : 6;
  const isSettling = scrubSettleState.isPending(layer.sourceClipId);
  const shouldGuardPausedTargetFrames = shouldGuardPausedHtmlTargetFrames({
    isPlaying: deps.isPlaying,
    isDragging,
    isExporting: deps.isExporting,
  });
  const pausedFrameRate = pausedHtmlTargetFrameRate(video);
  const lastSameClipFrame = filterPausedHtmlTargetFrame(
    getDragHoldFrame(layer, video, deps, shouldGuardPausedTargetFrames ? undefined : targetTime),
    targetTime,
    shouldGuardPausedTargetFrames,
    pausedFrameRate
  );
  const dragHoldFrame = isSettling
    ? (() => {
      const holdFrame = lastSameClipFrame;
      return isFrameNearTarget(
        holdFrame,
        targetTime,
        MAX_DRAG_FALLBACK_DRIFT_SECONDS
      )
        ? holdFrame
        : null;
    })()
    : null;
  // While the pointer is moving, never drop an individual layer merely
  // because its decoder has not reached the new target yet. In a multilayer
  // composition that would make only that clip disappear while the remaining
  // layers continue rendering. Keep the last owner-matched frame until a
  // fresher cache/live frame replaces it; stale motion is preferable to a
  // transient black/transparent layer during an in-flight seek.
  const emergencyHoldFrame = isDragging ? lastSameClipFrame : dragHoldFrame;
  const sameClipHoldFrame =
    (isDragging || isSettling || video.seeking || video.readyState < 2)
      ? isFrameNearTarget(
        lastSameClipFrame,
        targetTime,
        isDragging
          ? MAX_DRAG_FALLBACK_DRIFT_SECONDS
          : 0.35
      )
        ? lastSameClipFrame
        : null
      : null;
  const safeFallback = filterPausedHtmlTargetFrame(
    getSafeLastFrameFallback(layer, video, deps, targetTime),
    targetTime,
    shouldGuardPausedTargetFrames,
    pausedFrameRate
  ) ?? dragHoldFrame;
  const cachedFrame =
    deps.scrubbingCache?.getCachedFrameEntry(video.src, targetTime) ??
    (shouldGuardPausedTargetFrames
      ? null
      : deps.scrubbingCache?.getNearestCachedFrameEntry(video.src, targetTime, cacheSearchDistanceFrames));
  const pausedTargetCachedFrame = filterPausedHtmlTargetFrame(
    cachedFrame,
    targetTime,
    shouldGuardPausedTargetFrames,
    pausedFrameRate
  );
  // A not-ready element can still report 0×0 (no metadata yet) while frames of the same src
  // are cached: report the layer's intrinsic or the cached texture's size instead.
  const cachedFrameSize = pausedTargetCachedFrame
    ? resolveCachedScrubFrameSize(video, layer, pausedTargetCachedFrame)
    : null;
  if (pausedTargetCachedFrame && cachedFrameSize) {
    controller.armHtmlHold(layerReuseKey);
    controller.traceScrubPath(layer, 'not-ready-scrub-cache', video, targetTime, deps.scrubbingCache?.getLastPresentedTime(video));
    return {
      layer,
      isVideo: false,
      externalTexture: null,
      textureView: pausedTargetCachedFrame.view,
      sourceWidth: cachedFrameSize.width,
      sourceHeight: cachedFrameSize.height,
      displayedMediaTime: pausedTargetCachedFrame.mediaTime,
      targetMediaTime: targetTime,
      previewPath: 'not-ready-scrub-cache',
    };
  }
  if (safeFallback) {
    controller.armHtmlHold(layerReuseKey);
    controller.traceScrubPath(layer, 'not-ready-cache', video, targetTime, deps.scrubbingCache?.getLastPresentedTime(video));
    return {
      layer,
      isVideo: false,
      externalTexture: null,
      textureView: safeFallback.view,
      sourceWidth: safeFallback.width,
      sourceHeight: safeFallback.height,
      displayedMediaTime: safeFallback.mediaTime,
      targetMediaTime: targetTime,
      previewPath: 'not-ready-cache',
    };
  }
  if (emergencyHoldFrame) {
    controller.armHtmlHold(layerReuseKey);
    controller.traceScrubPath(layer, 'emergency-hold', video, targetTime, deps.scrubbingCache?.getLastPresentedTime(video));
    return {
      layer,
      isVideo: false,
      externalTexture: null,
      textureView: emergencyHoldFrame.view,
      sourceWidth: emergencyHoldFrame.width,
      sourceHeight: emergencyHoldFrame.height,
      displayedMediaTime: emergencyHoldFrame.mediaTime,
      targetMediaTime: targetTime,
      previewPath: 'emergency-hold',
    };
  }
  if (sameClipHoldFrame) {
    controller.armHtmlHold(layerReuseKey);
    controller.traceScrubPath(layer, 'same-clip-hold', video, targetTime, deps.scrubbingCache?.getLastPresentedTime(video));
    return {
      layer,
      isVideo: false,
      externalTexture: null,
      textureView: sameClipHoldFrame.view,
      sourceWidth: sameClipHoldFrame.width,
      sourceHeight: sameClipHoldFrame.height,
      displayedMediaTime: sameClipHoldFrame.mediaTime,
      targetMediaTime: targetTime,
      previewPath: 'same-clip-hold',
    };
  }
  if (deps.isPlaying) {
    const anyFrame = getPlaybackStallHoldFrame(layer, video, deps, targetTime);
    if (anyFrame) {
      controller.traceScrubPath(layer, 'playback-stall-hold', video, targetTime, deps.scrubbingCache?.getLastPresentedTime(video));
      controller.setDecoder('HTMLVideo(cached)');
      return {
        layer,
        isVideo: false,
        externalTexture: null,
        textureView: anyFrame.view,
        sourceWidth: anyFrame.width,
        sourceHeight: anyFrame.height,
        displayedMediaTime: anyFrame.mediaTime,
        targetMediaTime: targetTime,
        previewPath: 'playback-stall-hold',
      };
    }
  }
  controller.traceScrubPath(layer, 'not-ready-drop', video, targetTime, deps.scrubbingCache?.getLastPresentedTime(video));
  return null;
}
