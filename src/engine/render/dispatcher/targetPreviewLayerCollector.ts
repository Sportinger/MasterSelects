import { videoFrameLayerSource } from '../../texture/videoFrameLayerSource';
import type { Layer, LayerRenderData } from '../../core/types';
import { flags } from '../../featureFlags';
import { getMotionReplicatorSourceGeometry } from '../../motion/MotionTypes';
import { scrubSettleState } from '../../../services/scrubSettleState';
import { getCanvasSourceSize } from '../../../services/text/textCanvasFrameRegistry';
import { useTimelineStore } from '../../../stores/timeline';
import { getCopiedHtmlVideoPreviewFrame } from '../htmlVideoPreviewFallback';
import { resolveCachedScrubFrameSize } from '../compositeSourceSize';
import {
  filterPausedHtmlTargetFrame,
  pausedHtmlTargetFrameRate,
  shouldGuardPausedHtmlTargetFrames,
} from '../layerCollector/htmlVideoPausedFrameGuard';
import type { RenderDeps } from '../RenderDispatcher';
import { collectCanvasElementLayer } from '../layerCollector/staticSourceCollectors';
import { readRuntimeFrameForSource } from '../../../services/mediaRuntime/runtimePlayback';
import { collectCompositionFeedbackLayer, getCompositionFeedbackMemory } from '../CompositionFeedbackMemory';

const MAX_DRAG_FALLBACK_DRIFT_SECONDS = 0.35;
const MAX_DRAG_LIVE_IMPORT_DRIFT_SECONDS = 0.35;

interface PreviewFallbackFrame {
  view: GPUTextureView;
  width: number;
  height: number;
  mediaTime?: number;
}

export class TargetPreviewLayerCollector {
  private readonly deps: RenderDeps;

  constructor(deps: RenderDeps) {
    this.deps = deps;
  }

  collect(layers: Layer[]): LayerRenderData[] {
    const d = this.deps;
    const layerData: LayerRenderData[] = [];
    for (let i = layers.length - 1; i >= 0; i--) {
      const layer = layers[i];
      if (!layer?.visible || !layer.source || layer.opacity === 0) continue;

      if (layer.source.compositionFeedbackId) {
        // Target previews do not keep composition feedback; the memory warns and the layer stays empty.
        const device = d.getDevice();
        const feedbackLayer = collectCompositionFeedbackLayer(layer, layer.source.compositionFeedbackId,
          (compositionId) => device ? getCompositionFeedbackMemory(device).resolve('preview', compositionId) : null);
        if (feedbackLayer) layerData.push(feedbackLayer);
        continue;
      }

      if (layer.source.canvasElement && d.textureManager) {
        const canvasLayer = collectCanvasElementLayer(
          layer,
          layer.source.canvasElement,
          d.textureManager,
        );
        if (canvasLayer) {
          layerData.push(canvasLayer);
          continue;
        }
      }

      // Provider-decoded video (MXF, ProRes, HAP, worker WebCodecs) or a supplied
      // VideoFrame (multicam camera views): the current decoded frame.
      if (
        !layer.source.videoElement
        && (layer.source.videoFrame || layer.source.webCodecsPlayer || layer.source.runtimeSessionKey)
      ) {
        const frame = layer.source.videoFrame
          ?? layer.source.webCodecsPlayer?.getCurrentFrame?.()
          ?? readRuntimeFrameForSource(layer.source)?.frameHandle?.frame
          ?? null;
        const frameSource = frame && 'displayWidth' in frame && d.textureManager
          ? videoFrameLayerSource(d.textureManager, frame, `target:${layer.id}`, layer.source.videoRotation) : null;
        if (frame && 'displayWidth' in frame && frameSource) {
          layerData.push({
            layer,
            ...frameSource,
            sourceWidth: frame.displayWidth,
            sourceHeight: frame.displayHeight,
            displayedMediaTime: frame.timestamp / 1e6,
            targetMediaTime: layer.source.mediaTime,
            previewPath: 'provider-frame',
          });
        }
        continue;
      }

      if (layer.source.videoElement) {
        const video = layer.source.videoElement;
        const htmlPreviewDebugDisabled =
          flags.useFullWebCodecsPlayback &&
          flags.disableHtmlPreviewFallback;
        if (htmlPreviewDebugDisabled) {
          continue;
        }
        const scrubbingCache = d.cacheManager.getScrubbingCache();
        const targetTime = this.getTargetVideoTime(layer, video);
        const timelineState = useTimelineStore.getState();
        const isDragging = timelineState.isDraggingPlayhead;
        const isExporting = d.exportCanvasManager.getIsExporting();
        const isPlaying =
          (d.renderLoop?.getIsPlaying() ?? false) &&
          timelineState.isPlaying;
        const shouldGuardPausedTargetFrames = shouldGuardPausedHtmlTargetFrames({
          isPlaying,
          isDragging,
          isExporting,
        });
        const pausedFrameRate = pausedHtmlTargetFrameRate(video);
        if (!isExporting) {
          scrubbingCache?.preloadAroundTime?.(video, targetTime, {
            isDragging,
            isPlaying,
          });
        }
        const isSettling = scrubSettleState.isPending(layer.sourceClipId);
        const isPausedSettle = !isPlaying && !isDragging && isSettling;
        const lastPresentedTime = scrubbingCache?.getLastPresentedTime(video);
        const lastPresentedOwner = scrubbingCache?.getLastPresentedOwner(video);
        const hasPresentedOwnerMismatch =
          !!layer.sourceClipId &&
          !!lastPresentedOwner &&
          lastPresentedOwner !== layer.sourceClipId;
        const hasConfirmedPresentedFrame =
          !hasPresentedOwnerMismatch &&
          typeof lastPresentedTime === 'number' &&
          Number.isFinite(lastPresentedTime);
        const displayedTime = hasConfirmedPresentedFrame ? lastPresentedTime : undefined;
        const isPlaybackActive = isPlaying && !video.paused;
        const reportedDisplayedTime =
          isPlaybackActive &&
          !video.seeking &&
          Number.isFinite(video.currentTime)
            ? video.currentTime
            : displayedTime;
        const hasFreshPresentedFrame =
          hasConfirmedPresentedFrame &&
          Math.abs(lastPresentedTime - targetTime) <= 0.12;
        const presentedDriftSeconds = hasConfirmedPresentedFrame
          ? Math.abs(lastPresentedTime - targetTime)
          : undefined;
        const currentTimeDriftSeconds = Math.abs(video.currentTime - targetTime);
        const awaitingPausedTargetFrame =
          hasPresentedOwnerMismatch ||
          !isPlaying &&
          !isDragging &&
          (!isSettling &&
            (!hasConfirmedPresentedFrame || Math.abs(lastPresentedTime - targetTime) > 0.05));
        const cacheSearchDistanceFrames = isDragging ? 10 : 6;
        const lastSameClipFrame = filterPausedHtmlTargetFrame(
          layer.sourceClipId
            ? scrubbingCache?.getLastFrame(video, layer.sourceClipId) ?? null
            : null,
          targetTime,
          shouldGuardPausedTargetFrames,
          pausedFrameRate
        );
        const dragHoldFrame = isDragging
          ? this.isFrameNearTarget(
            lastSameClipFrame,
            targetTime,
            MAX_DRAG_FALLBACK_DRIFT_SECONDS
          )
            ? lastSameClipFrame
            : null
          : (isSettling || awaitingPausedTargetFrame) && this.isFrameNearTarget(lastSameClipFrame, targetTime)
            ? lastSameClipFrame
            : null;
        const emergencyHoldFrame = dragHoldFrame;
        const sameClipHoldFrame =
          !isPlaying &&
          (isDragging || isSettling || awaitingPausedTargetFrame || video.seeking)
            ? this.isFrameNearTarget(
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
          this.getSafePreviewFallback(layer, video),
          targetTime,
          shouldGuardPausedTargetFrames,
          pausedFrameRate
        ) ?? dragHoldFrame;
        const allowDragLiveVideoImport =
          !video.seeking &&
          (presentedDriftSeconds ?? currentTimeDriftSeconds) <=
            MAX_DRAG_LIVE_IMPORT_DRIFT_SECONDS;
        const allowLiveVideoImport = !hasPresentedOwnerMismatch && (isPausedSettle
          ? hasFreshPresentedFrame
          : !awaitingPausedTargetFrame &&
            (((!isDragging && !isSettling) || hasFreshPresentedFrame || (isDragging ? allowDragLiveVideoImport : !safeFallback))));
        const allowConfirmedFrameCaching = !hasPresentedOwnerMismatch && (isPausedSettle
          ? hasFreshPresentedFrame
          : !awaitingPausedTargetFrame &&
            (((!isDragging && !isSettling) || hasFreshPresentedFrame)));
        const captureOwnerId = allowConfirmedFrameCaching ? layer.sourceClipId : undefined;
        if (video.readyState >= 2) {
          if ((video.seeking || awaitingPausedTargetFrame) && scrubbingCache) {
            const cachedFrame = filterPausedHtmlTargetFrame(
              scrubbingCache.getCachedFrameEntry(video.src, targetTime) ??
              (shouldGuardPausedTargetFrames
                ? null
                : scrubbingCache.getNearestCachedFrameEntry(video.src, targetTime, cacheSearchDistanceFrames)),
              targetTime,
              shouldGuardPausedTargetFrames,
              pausedFrameRate
            );
            if (cachedFrame) {
              layerData.push({
                layer,
                isVideo: false,
                externalTexture: null,
                textureView: cachedFrame.view,
                sourceWidth: video.videoWidth,
                sourceHeight: video.videoHeight,
                displayedMediaTime: cachedFrame.mediaTime,
                targetMediaTime: targetTime,
                previewPath: 'not-ready-scrub-cache',
              });
              continue;
            }
            if (!allowLiveVideoImport && safeFallback) {
              layerData.push({
                layer,
                isVideo: false,
                externalTexture: null,
                textureView: safeFallback.view,
                sourceWidth: safeFallback.width,
                sourceHeight: safeFallback.height,
              });
              continue;
            }
            if (!allowLiveVideoImport && emergencyHoldFrame) {
              layerData.push({
                layer,
                isVideo: false,
                externalTexture: null,
                textureView: emergencyHoldFrame.view,
                sourceWidth: emergencyHoldFrame.width,
                sourceHeight: emergencyHoldFrame.height,
              });
              continue;
            }
            if (!allowLiveVideoImport && sameClipHoldFrame) {
              layerData.push({
                layer,
                isVideo: false,
                externalTexture: null,
                textureView: sameClipHoldFrame.view,
                sourceWidth: sameClipHoldFrame.width,
                sourceHeight: sameClipHoldFrame.height,
                displayedMediaTime: sameClipHoldFrame.mediaTime,
                targetMediaTime: targetTime,
                previewPath: 'same-clip-hold',
              });
              continue;
            }
          }

          const copiedFrame = getCopiedHtmlVideoPreviewFrame(
            video,
            scrubbingCache,
            targetTime,
            layer.sourceClipId,
            captureOwnerId
          );
          if (allowLiveVideoImport && copiedFrame) {
            layerData.push({
              layer,
              isVideo: false,
              externalTexture: null,
              textureView: copiedFrame.view,
              sourceWidth: copiedFrame.width,
              sourceHeight: copiedFrame.height,
              displayedMediaTime: copiedFrame.mediaTime ?? reportedDisplayedTime,
              targetMediaTime: targetTime,
              previewPath: 'copied-preview',
            });
            continue;
          }

          const extTex = allowLiveVideoImport
            ? d.textureManager?.importVideoTexture(video)
            : null;
          if (extTex) {
            if (scrubbingCache && allowConfirmedFrameCaching && !isPlaying) {
              const now = performance.now();
              const lastCapture = scrubbingCache.getLastCaptureTime(video);
              if (now - lastCapture > 50) {
                scrubbingCache.captureVideoFrame(video, captureOwnerId);
                scrubbingCache.setLastCaptureTime(video, now);
              }
              scrubbingCache.cacheFrameAtTime(video, targetTime);
            } else if (scrubbingCache && !isPlaying) {
              if (typeof displayedTime === 'number' && Number.isFinite(displayedTime)) {
                scrubbingCache.captureVideoFrameIfCloser(
                  video,
                  targetTime,
                  displayedTime,
                  layer.sourceClipId
                );
              }
              if (typeof displayedTime === 'number' && Number.isFinite(displayedTime)) {
                scrubbingCache.cacheFrameAtTime(video, displayedTime);
              }
            }
            layerData.push({
              layer,
              isVideo: true,
              externalTexture: extTex,
              textureView: null,
              sourceWidth: video.videoWidth,
              sourceHeight: video.videoHeight,
              displayedMediaTime: reportedDisplayedTime,
              targetMediaTime: targetTime,
              previewPath: 'live-import',
            });
            continue;
          }
        }

        const notReadyCachedFrame = filterPausedHtmlTargetFrame(
          scrubbingCache?.getCachedFrameEntry(video.src, targetTime) ??
          (shouldGuardPausedTargetFrames
            ? null
            : scrubbingCache?.getNearestCachedFrameEntry(video.src, targetTime, cacheSearchDistanceFrames)),
          targetTime,
          shouldGuardPausedTargetFrames,
          pausedFrameRate
        );
        // A not-ready element can still report 0×0: use the layer's intrinsic or the cached texture's size.
        const notReadyCachedSize = notReadyCachedFrame
          ? resolveCachedScrubFrameSize(video, layer, notReadyCachedFrame)
          : null;
        if (notReadyCachedFrame && notReadyCachedSize) {
          layerData.push({
            layer,
            isVideo: false,
            externalTexture: null,
            textureView: notReadyCachedFrame.view,
            sourceWidth: notReadyCachedSize.width,
            sourceHeight: notReadyCachedSize.height,
            displayedMediaTime: notReadyCachedFrame.mediaTime,
            targetMediaTime: targetTime,
            previewPath: 'not-ready-scrub-cache',
          });
          continue;
        }

        if (safeFallback) {
          layerData.push({
            layer,
            isVideo: false,
            externalTexture: null,
            textureView: safeFallback.view,
            sourceWidth: safeFallback.width,
            sourceHeight: safeFallback.height,
            displayedMediaTime: safeFallback.mediaTime,
            targetMediaTime: targetTime,
            previewPath: 'final-cache',
          });
          continue;
        }
        if (emergencyHoldFrame) {
          layerData.push({
            layer,
            isVideo: false,
            externalTexture: null,
            textureView: emergencyHoldFrame.view,
            sourceWidth: emergencyHoldFrame.width,
            sourceHeight: emergencyHoldFrame.height,
            displayedMediaTime: emergencyHoldFrame.mediaTime,
            targetMediaTime: targetTime,
            previewPath: 'emergency-hold',
          });
          continue;
        }
        if (sameClipHoldFrame) {
          layerData.push({
            layer,
            isVideo: false,
            externalTexture: null,
            textureView: sameClipHoldFrame.view,
            sourceWidth: sameClipHoldFrame.width,
            sourceHeight: sameClipHoldFrame.height,
            displayedMediaTime: sameClipHoldFrame.mediaTime,
            targetMediaTime: targetTime,
            previewPath: 'same-clip-hold',
          });
          continue;
        }
      }
      if (layer.source.imageElement) {
        const img = layer.source.imageElement;
        let texture = d.textureManager?.getCachedImageTexture(img);
        if (!texture) texture = d.textureManager?.createImageTexture(img) ?? undefined;
        if (texture) {
          layerData.push({
            layer,
            isVideo: false,
            isDynamic: layer.source?.proxyFrameIndex !== undefined,
            externalTexture: null,
            textureView: d.textureManager!.getImageView(texture),
            sourceWidth: img.naturalWidth,
            sourceHeight: img.naturalHeight,
            displayedMediaTime: layer.source?.mediaTime,
            targetMediaTime: layer.source?.targetMediaTime ?? layer.source?.mediaTime,
            previewPath: layer.source?.previewPath,
          });
        }
      }
      if (layer.source.textCanvas) {
        // Target previews composite on their own path: give them composition-sized pixels.
        const canvas = layer.source.textCanvas;
        const textureView = d.textureManager?.getSourceSizedCanvasTextureView(canvas);
        if (textureView) {
          const { width, height } = getCanvasSourceSize(canvas);
          layerData.push({ layer, isVideo: false, externalTexture: null, textureView, sourceWidth: width, sourceHeight: height });
        }
      }
      if (layer.source.nestedComposition && !layer.source.imageElement) {
        layerData.push({
          layer,
          isVideo: false,
          externalTexture: null,
          textureView: null,
          sourceWidth: layer.source.nestedComposition.width,
          sourceHeight: layer.source.nestedComposition.height,
        });
      }
      if (
        layer.source.type === 'model' ||
        layer.source.type === 'light' ||
        layer.source.type === 'gaussian-avatar' ||
        layer.source.type === 'gaussian-splat'
      ) {
        layerData.push({
          layer,
          isVideo: false,
          externalTexture: null,
          textureView: null,
          sourceWidth: 0,
          sourceHeight: 0,
        });
      }
      if (layer.source.type === 'motion') {
        const geometry = getMotionReplicatorSourceGeometry(layer.source.motion);
        layerData.push({
          layer,
          isVideo: false,
          externalTexture: null,
          textureView: null,
          sourceWidth: geometry.sourceBounds.maxX - geometry.sourceBounds.minX,
          sourceHeight: geometry.sourceBounds.maxY - geometry.sourceBounds.minY,
        });
      }
      if (layer.source.type === 'motion-adjustment') {
        layerData.push({
          layer,
          isVideo: false,
          externalTexture: null,
          textureView: null,
          sourceWidth: layer.source.intrinsicWidth ?? 0,
          sourceHeight: layer.source.intrinsicHeight ?? 0,
        });
      }
    }
    return layerData;
  }

  private getTargetVideoTime(layer: Layer, video: HTMLVideoElement): number {
    return layer.source?.mediaTime ?? video.currentTime;
  }

  private getSafePreviewFallback(
    layer: Layer,
    video: HTMLVideoElement
  ): PreviewFallbackFrame | null {
    const scrubbingCache = this.deps.cacheManager.getScrubbingCache();
    if (!scrubbingCache) {
      return null;
    }
    const isDragging = useTimelineStore.getState().isDraggingPlayhead;
    const tolerance = video.seeking || isDragging ? 0.35 : 0.2;
    return scrubbingCache.getLastFrameNearTime(
      video,
      this.getTargetVideoTime(layer, video),
      tolerance,
      layer.sourceClipId
    );
  }

  private isFrameNearTarget(
    frame: { mediaTime?: number } | null | undefined,
    targetTime: number,
    maxDeltaSeconds: number = 0.35
  ): boolean {
    return (
      typeof frame?.mediaTime === 'number' &&
      Number.isFinite(frame.mediaTime) &&
      Math.abs(frame.mediaTime - targetTime) <= maxDeltaSeconds
    );
  }
}
