import { rememberSourceFrameRate, videoHasTargetFrame } from './videoSyncFrameSelection';
import type { TimelineClip } from '../../types';
import { flags } from '../../engine/featureFlags';
import { renderHostPort } from '../render/renderHostPort';
import { MAX_NESTING_DEPTH } from '../../stores/timeline/constants';
import {
  ensureRuntimeFrameProvider,
  getRuntimeFrameProvider,
  getScrubRuntimeSource,
  isProviderBackedRuntimeSource,
  updateRuntimePlaybackTime,
} from '../mediaRuntime/runtimePlayback';
import type { RuntimeFrameProvider } from '../mediaRuntime/types';
import { scrubSettleState } from '../scrubSettleState';
import { createStoreSpeedSource, isReverseVideoPlayback, resolveClipSourceTime, videoFrameSourceTime } from '../timeline/retime/clipRetime';
import { getNestedClipSourceTiming } from './layerBuilderNestedLayers';
import type { FrameContext } from './types';
import { createFreeRunPlaybackContext } from './FrameContext';
import { sampleFreeRunComposition } from './freeRunLayerTiming';
import { syncNestedFullWebCodecs } from './videoSyncNestedFullWebCodecs';
import { syncNestedCodecProviderClip } from './videoSyncNestedCodecProvider';
import {
  getNestedClipContinuityKey,
  getNestedPreviewRootTrackKey,
  getNestedPreviewSourceKey,
  getNestedPreviewTrackKey,
} from './nestedPreviewContinuity';

export type VideoSyncNestedCompositionCoordinatorDeps = {
  getClipHtmlVideoElement: (clip: TimelineClip) => HTMLVideoElement | null;
  getClipRuntimeProvider: (clip: TimelineClip) => RuntimeFrameProvider | null | undefined;
  isPlaybackProviderReadyForAudioStart: (
    provider: RuntimeFrameProvider | null | undefined,
    targetTime: number
  ) => boolean;
  shouldCorrectPlaybackAudioDrift: (
    audioElement: HTMLVideoElement | null | undefined,
    playbackReadyForAudio: boolean,
    holdScrubRelease: boolean
  ) => boolean;
  getPausedWebCodecsProvider: (
    clipProvider: RuntimeFrameProvider | null | undefined,
    runtimeProvider: ReturnType<typeof getRuntimeFrameProvider>,
    targetTime: number,
    options?: { preferFreshRuntime?: boolean }
  ) => RuntimeFrameProvider | null;
  syncPausedWebCodecsProvider: (
    provider: RuntimeFrameProvider | null | undefined,
    providerKey: string,
    targetTime: number,
    isDragging: boolean,
    schedulePreciseSeek?: boolean,
    allowSequentialDuringDrag?: boolean
  ) => void;
  shouldSeekPausedWebCodecsProvider: (
    provider: RuntimeFrameProvider | null | undefined,
    targetTime: number,
    providerKey?: string
  ) => boolean;
  forceVideoFrameDecode: (clipId: string, video: HTMLVideoElement) => void;
  isForceDecodeInProgress: (clipId: string) => boolean;
  throttledSeek: (clipId: string, video: HTMLVideoElement, time: number, ctx: FrameContext) => void;
  maybeRecoverScrubSettle: (clipId: string, video: HTMLVideoElement, targetTime: number) => void;
  beginOrQueueSettleSeek: (
    clipId: string,
    video: HTMLVideoElement,
    targetTime: number,
    detail?: Record<string, string>,
    reason?: 'manual-seek' | 'scrub-stop' | 'playback-stop'
  ) => void;
  safeSeekTime: (video: HTMLVideoElement, time: number) => number;
  activateFreeRunVideo: (video: HTMLVideoElement) => void;
  stopFreeRunVideo: (video: HTMLVideoElement) => void;
  /** Upcoming nested clips pre-rolling before their cut must not be paused (see nested warm-up). */
  isUpcomingPreplay?: (video: HTMLVideoElement) => boolean;
  clearUpcomingPreplay?: (video: HTMLVideoElement) => void;
  getPreviewContinuationVideoElement: (
    clip: TimelineClip,
    targetTime: number,
    trackKey: string,
    continuityKey: string,
  ) => HTMLVideoElement | null;
  rememberPreviewVideo: (
    trackKey: string,
    clip: TimelineClip,
    video: HTMLVideoElement,
    continuityKey: string,
  ) => void;
};

export class VideoSyncNestedCompositionCoordinator {
  private static readonly SCRUB_SETTLE_TIMEOUT_MS = 220;

  private readonly deps: VideoSyncNestedCompositionCoordinatorDeps;

  constructor(deps: VideoSyncNestedCompositionCoordinatorDeps) {
    this.deps = deps;
  }

  syncNestedCompVideos(
    compClip: TimelineClip,
    parentCtx: FrameContext,
    depth = 0,
    parentCompositionTime?: number,
    parentTrackKey = getNestedPreviewRootTrackKey(compClip),
    parentCompositionRate?: number,
  ): void {
    if (!compClip.nestedClips || !compClip.nestedTracks) return;
    if (depth >= MAX_NESTING_DEPTH) return;
    // A free-run composition plays its videos on its own looping clock (services/freeRun),
    // also while the timeline is paused.
    const ctx = compClip.freeRun ? createFreeRunPlaybackContext(parentCtx) : parentCtx;
    const compositionTime = compClip.freeRun
      ? sampleFreeRunComposition(compClip, parentCtx).time
      : parentCompositionTime;
    const compositionRate = compClip.freeRun ? 1 : parentCompositionRate;
    const isInteractivePreview = ctx.isDraggingPlayhead || ctx.hasClipDragPreview;
    const compLocalTime = ctx.playheadPosition - compClip.startTime;
    const compTiming = resolveClipSourceTime(compClip, compLocalTime, createStoreSpeedSource(compClip.id, ctx));
    const compTime = compositionTime ?? videoFrameSourceTime(compTiming);
    const compRate = compositionRate ?? compTiming.sourceRate;

    for (const nestedClip of compClip.nestedClips) {
      const nestedVideo = this.deps.getClipHtmlVideoElement(nestedClip);
      // Codec-provider media (HAP, ProRes, HEVC, MXF) is decoded only by its provider, as at the top
      // level. Such a clip can still own a lazy HTML element that cannot decode it; deciding by the
      // element sent HAP down the HTML path and its decoder never started (black nested preview).
      if (!nestedVideo || isProviderBackedRuntimeSource(nestedClip.source)) {
        syncNestedCodecProviderClip({ nestedClip, compositionTime: compTime, compositionRate: compRate, ctx,
          shouldSeekPaused: (provider, time) => this.deps.shouldSeekPausedWebCodecsProvider(provider, time) });
        continue;
      }

      const isActive = compTime >= nestedClip.startTime && compTime < nestedClip.startTime + nestedClip.duration;

      if (!isActive) {
        if (ctx.isPlaying && !isInteractivePreview && this.deps.isUpcomingPreplay?.(nestedVideo)) continue;
        this.deps.clearUpcomingPreplay?.(nestedVideo);
        this.deps.stopFreeRunVideo(nestedVideo);
        if (!nestedVideo.paused) {
          nestedVideo.pause();
        }
        scrubSettleState.resolve(nestedClip.id);
        continue;
      }
      // Reached its cut: normal sync takes over (and restores the playback rate).
      this.deps.clearUpcomingPreplay?.(nestedVideo);

      const childTiming = getNestedClipSourceTiming(nestedClip, compTime - nestedClip.startTime);
      const timing = { ...childTiming, sourceRate: childTiming.sourceRate * compRate,
        isHold: childTiming.isHold || compRate === 0 };
      const nestedClipTime = timing.sourceTime;
      const trackKey = getNestedPreviewTrackKey(parentTrackKey, compClip, nestedClip);
      const continuityKey = getNestedClipContinuityKey(compClip, nestedClip);
      const sourceKey = getNestedPreviewSourceKey(trackKey, continuityKey);
      this.deps.getPreviewContinuationVideoElement(
        nestedClip,
        nestedClipTime,
        trackKey,
        continuityKey,
      );
      this.deps.rememberPreviewVideo(trackKey, nestedClip, nestedVideo, continuityKey);

      const video = nestedVideo;
      rememberSourceFrameRate(video, nestedClip, ctx);
      if (nestedClip.freeRun) {
        this.deps.activateFreeRunVideo(video);
        continue;
      }
      this.deps.stopFreeRunVideo(video);
      video.loop = false;
      const clipRuntimeProvider = this.deps.getClipRuntimeProvider(nestedClip);
      const useFullWebCodecsPreview =
        flags.useFullWebCodecsPlayback &&
        clipRuntimeProvider?.isFullMode?.();
      const timeDiff = Math.abs(video.currentTime - nestedClipTime);

      if (useFullWebCodecsPreview && clipRuntimeProvider) {
        syncNestedFullWebCodecs({
          nestedClip,
          ctx,
          video,
          clipRuntimeProvider,
          nestedClipTime,
          timeDiff,
          isInteractivePreview,
          timing,
          deps: this.deps,
        });
        continue;
      }

      // Live playback imports the current HTML video frame directly. Match the
      // regular HTML clip path and only maintain the paused-frame cache while
      // playback is stopped.
      if (!ctx.isPlaying && !video.seeking && video.readyState >= 2) {
        renderHostPort.ensureVideoFrameCached(video, sourceKey);
      }

      if (timing.isHold) {
        scrubSettleState.resolve(nestedClip.id);
        if (!video.paused) video.pause();
        if (!video.seeking && (ctx.isPlaying || isInteractivePreview ? timeDiff > 0.015 : !videoHasTargetFrame(video, nestedClipTime))) {
          this.deps.throttledSeek(nestedClip.id, video, nestedClipTime, ctx);
        }
        continue;
      }

      const isReversePlayback =
        isReverseVideoPlayback(timing, ctx.playbackSpeed);
      const effectiveAbsRate = Math.abs(timing.sourceRate) *
        (ctx.isPlaying ? Math.max(0.01, Math.abs(ctx.playbackSpeed || 1)) : 1);

      if (isReversePlayback) {
        if (!video.paused) video.pause();
        if (!video.seeking && (ctx.isPlaying || isInteractivePreview ? timeDiff > (isInteractivePreview ? 0.04 : 0.02) : !videoHasTargetFrame(video, nestedClipTime))) {
          this.deps.throttledSeek(nestedClip.id, video, nestedClipTime, ctx);
        }
        if (!isInteractivePreview) {
          this.deps.maybeRecoverScrubSettle(nestedClip.id, video, nestedClipTime);
        }
        continue;
      }

      if (effectiveAbsRate > 0.01 && Math.abs(video.playbackRate - effectiveAbsRate) > 0.01) {
        video.playbackRate = Math.min(16, Math.max(0.0625, effectiveAbsRate));
      }

      if (ctx.isPlaying) {
        scrubSettleState.resolve(nestedClip.id);
        if (video.paused) {
          // Position the nested source before starting playback. Starting from
          // a stale paused position lets the parent clock immediately build up
          // a large drift and used to trigger repeated hard seeks below.
          if (!video.seeking && timeDiff > 0.05) {
            video.currentTime = this.deps.safeSeekTime(video, nestedClipTime);
          }
          video.play().catch(() => {});
        } else if (!video.seeking && timeDiff > 0.5) {
          // Never retarget a seek that is already in flight. Reassigning
          // currentTime on every parent frame restarts Chromium's decoder seek
          // and can turn nested playback into a main-thread long-task loop.
          video.currentTime = this.deps.safeSeekTime(video, nestedClipTime);
        }
      } else {
        if (!video.paused) video.pause();
        if (isInteractivePreview) {
          scrubSettleState.resolve(nestedClip.id);
        }

        if ((video.played?.length ?? 0) === 0 && !video.seeking && !this.deps.isForceDecodeInProgress(nestedClip.id)) {
          this.deps.forceVideoFrameDecode(nestedClip.id, video);
        }

        if (isInteractivePreview ? timeDiff > 0.1 : !videoHasTargetFrame(video, nestedClipTime)) {
          if (!isInteractivePreview) {
            scrubSettleState.begin(
              nestedClip.id,
              nestedClipTime,
              VideoSyncNestedCompositionCoordinator.SCRUB_SETTLE_TIMEOUT_MS,
              'manual-seek'
            );
          }
          this.deps.throttledSeek(nestedClip.id, video, nestedClipTime, ctx);
          video.addEventListener('seeked', () => renderHostPort.requestRender(), { once: true });
        }

        if (video.readyState < 2 && !video.seeking) {
          this.deps.forceVideoFrameDecode(nestedClip.id, video);
        }

        if (!isInteractivePreview) {
          this.deps.maybeRecoverScrubSettle(nestedClip.id, video, nestedClipTime);
        }
      }

      if (clipRuntimeProvider?.isFullMode() && !ctx.isPlaying) {
        const scrubRuntimeSource = getScrubRuntimeSource(
          nestedClip.source,
          nestedClip.trackId,
          true
        );
        updateRuntimePlaybackTime(scrubRuntimeSource, nestedClipTime);
        void ensureRuntimeFrameProvider(scrubRuntimeSource, 'interactive', nestedClipTime);

        const scrubProvider = getRuntimeFrameProvider(scrubRuntimeSource);
        const pausedProvider = this.deps.getPausedWebCodecsProvider(
          clipRuntimeProvider,
          scrubProvider,
          nestedClipTime
        ) ?? clipRuntimeProvider;
        if (pausedProvider?.isFullMode()) {
          if (this.deps.shouldSeekPausedWebCodecsProvider(pausedProvider, nestedClipTime)) {
            pausedProvider.seek(nestedClipTime);
          }
        }
      }
    }

    for (const nestedClip of compClip.nestedClips) {
      if (nestedClip.isComposition && nestedClip.nestedClips && nestedClip.nestedClips.length > 0) {
        const isActive = compTime >= nestedClip.startTime && compTime < nestedClip.startTime + nestedClip.duration;
        if (isActive) {
          // Use the same clip-local mapping as the nested layer builder. A
          // split wrapper's start time must not be counted a second time.
          const nestedCompTiming = getNestedClipSourceTiming(
            nestedClip,
            compTime - nestedClip.startTime,
          );
          this.syncNestedCompVideos(
            nestedClip,
            ctx,
            depth + 1,
            nestedCompTiming.sourceTime,
            getNestedPreviewTrackKey(parentTrackKey, compClip, nestedClip),
            compRate * nestedCompTiming.sourceRate,
          );
        }
      }
    }
  }

}
