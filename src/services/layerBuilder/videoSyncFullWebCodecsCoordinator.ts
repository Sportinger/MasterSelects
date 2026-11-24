import { isReverseVideoPlayback } from '../timeline/retime/clipRetime';
import { providerHasTargetFrame, rememberSourceFrameRate, sameProviderSeekFrame, videoHasTargetFrame } from './videoSyncFrameSelection';
import type { TimelineClip } from '../../types';
import { renderHostPort } from '../render/renderHostPort';
import {
  clearInternalPlaybackHold,
  playheadState,
} from './PlayheadState';
import {
  canUseSharedPreviewRuntimeSession,
  ensureRuntimeFrameProvider,
  getPreviewRuntimeSource,
  getRuntimeFrameProvider,
  getScrubRuntimeSource,
  updateRuntimePlaybackTime,
} from '../mediaRuntime/runtimePlayback';
import type { RuntimeFrameProvider } from '../mediaRuntime/types';
import { scrubSettleState } from '../scrubSettleState';
import { vfPipelineMonitor } from '../vfPipelineMonitor';
import { Logger } from '../logger';
import type { FrameContext } from './types';
import { getClipTimeInfo } from './FrameContext';
import type { VideoSyncHandoffManager } from './videoSyncHandoffs';
import { syncTransitionSourceHold } from './videoSyncTransitionSourceHold';
import {
  canStartLiveHtmlPlaybackFallbackPolicy,
  isPlaybackProviderReadyForAudioStartPolicy,
  selectPausedWebCodecsProvider,
  shouldCorrectPlaybackAudioDriftPolicy,
  shouldFastSeekPausedWebCodecsProviderPolicy,
  shouldHoldScrubReleaseIntoPlaybackPolicy,
  shouldSeekPausedWebCodecsProviderPolicy,
  shouldUseSequentialScrubSeekPolicy,
  videoSyncProviderHasFrame,
  type VideoSyncAudioElementPolicyTarget,
  type VideoSyncFrameProviderPolicyTarget,
  type VideoSyncHtmlAudioFallbackTarget,
} from './videoSyncWebCodecsPolicy';
import type { VideoSyncWebCodecsSeekState } from './videoSyncWebCodecsSeekState';
import { shouldResolvePausedSettlePolicy } from './videoSyncPausedSettle';
import {
  syncPausedWebCodecsProvider as syncPausedWebCodecsProviderState,
  type PausedWebCodecsProvider,
} from './videoSyncPausedWebCodecsProvider';
import {
  shouldSeekReversePlaybackProvider as shouldSeekReversePlaybackProviderPolicy,
} from './videoSyncReversePlaybackProvider';

const log = Logger.create('CutTransition');

export type VideoSyncFullWebCodecsCoordinatorDeps = {
  wcSeeks: VideoSyncWebCodecsSeekState;
  clipWasDragging: Set<string>;
  handoffs: VideoSyncHandoffManager;
  getClipHtmlVideoElement: (clip: TimelineClip) => HTMLVideoElement | null;
  getClipRuntimeProvider: (clip: TimelineClip) => RuntimeFrameProvider | null | undefined;
  muteLinkedVideoSourceAudio: (
    ctx: FrameContext,
    clip: TimelineClip,
    video: HTMLVideoElement | null | undefined
  ) => void;
  safeSeekTime: (video: HTMLVideoElement, time: number) => number;
};

export class VideoSyncFullWebCodecsCoordinator {
  private readonly deps: VideoSyncFullWebCodecsCoordinatorDeps;

  constructor(deps: VideoSyncFullWebCodecsCoordinatorDeps) {
    this.deps = deps;
  }

  getPausedWebCodecsProvider(
    clipProvider: RuntimeFrameProvider | null | undefined,
    runtimeProvider: ReturnType<typeof getRuntimeFrameProvider>,
    targetTime: number,
    options?: { preferFreshRuntime?: boolean }
  ) {
    return selectPausedWebCodecsProvider(clipProvider, runtimeProvider, targetTime, options);
  }

  shouldSeekPausedWebCodecsProvider(
    provider: VideoSyncFrameProviderPolicyTarget | null | undefined,
    targetTime: number,
    providerKey?: string
  ): boolean {
    return shouldSeekPausedWebCodecsProviderPolicy(provider, targetTime, {
      lastPreciseSeekAt: providerKey ? this.deps.wcSeeks.getLastPreciseSeekAt(providerKey) : undefined,
    });
  }

  shouldFastSeekPausedWebCodecsProvider(
    provider: VideoSyncFrameProviderPolicyTarget | null | undefined,
    providerKey: string,
    targetTime: number
  ): boolean {
    return shouldFastSeekPausedWebCodecsProviderPolicy(provider, targetTime, {
      lastFastSeekTarget: this.deps.wcSeeks.getLastFastSeekTarget(providerKey),
      lastFastSeekAt: this.deps.wcSeeks.getLastFastSeekAt(providerKey),
    });
  }

  shouldUseSequentialScrubSeek(
    provider: VideoSyncFrameProviderPolicyTarget | null | undefined,
    targetTime: number
  ): boolean {
    return shouldUseSequentialScrubSeekPolicy(provider, targetTime);
  }

  isPlaybackProviderReadyForAudioStart(
    provider: VideoSyncFrameProviderPolicyTarget | null | undefined,
    targetTime: number
  ): boolean {
    return isPlaybackProviderReadyForAudioStartPolicy(provider, targetTime);
  }

  shouldCorrectPlaybackAudioDrift(
    audioElement: VideoSyncAudioElementPolicyTarget | null | undefined,
    playbackReadyForAudio: boolean,
    holdScrubRelease: boolean
  ): boolean {
    return shouldCorrectPlaybackAudioDriftPolicy(audioElement, playbackReadyForAudio, holdScrubRelease);
  }

  canStartLiveHtmlPlaybackFallback(
    audioElement: VideoSyncHtmlAudioFallbackTarget | null | undefined,
    playbackReadyForAudio: boolean,
    holdScrubRelease: boolean
  ): boolean {
    return canStartLiveHtmlPlaybackFallbackPolicy(audioElement, playbackReadyForAudio, holdScrubRelease);
  }

  shouldHoldScrubReleaseIntoPlayback(
    clipId: string,
    provider: VideoSyncFrameProviderPolicyTarget | null | undefined,
    targetTime: number
  ): boolean {
    return shouldHoldScrubReleaseIntoPlaybackPolicy(clipId, provider, targetTime);
  }

  shouldSeekReversePlaybackProvider(
    provider: RuntimeFrameProvider | null | undefined,
    targetTime: number
  ): boolean {
    return shouldSeekReversePlaybackProviderPolicy(provider, targetTime);
  }

  syncPausedWebCodecsProvider(
    provider: PausedWebCodecsProvider | null | undefined,
    providerKey: string,
    targetTime: number,
    isDragging: boolean,
    schedulePreciseSeek = false,
    allowSequentialDuringDrag = true
  ): void {
    syncPausedWebCodecsProviderState({
      provider,
      providerKey,
      targetTime,
      isDragging,
      schedulePreciseSeek,
      allowSequentialDuringDrag,
      wcSeeks: this.deps.wcSeeks,
      schedulePreciseWcSeek: (key, pausedProvider, time) =>
        this.schedulePreciseWcSeek(key, pausedProvider, time),
    });
  }

  syncFullWebCodecs(clip: TimelineClip, ctx: FrameContext): void {
    const video = this.deps.getClipHtmlVideoElement(clip);
    const timeInfo = getClipTimeInfo(ctx, clip);
    const isReversePlayback =
      isReverseVideoPlayback(timeInfo, ctx.playbackSpeed);
    const allowSharedPreviewRuntimeSession = canUseSharedPreviewRuntimeSession(
      clip,
      ctx.clipsAtTime
    );
    const allowSharedPlaybackRuntimeSession =
      !isReversePlayback && allowSharedPreviewRuntimeSession;
    const playbackRuntimeSource = getPreviewRuntimeSource(
      clip.source,
      clip.trackId,
      allowSharedPlaybackRuntimeSession
    );
    const scrubRuntimeSource = getScrubRuntimeSource(
      clip.source,
      clip.trackId,
      allowSharedPreviewRuntimeSession
    );
    const clipRuntimeProvider = this.deps.getClipRuntimeProvider(clip);
    rememberSourceFrameRate(video, clip, ctx);
    rememberSourceFrameRate(clipRuntimeProvider, clip, ctx);
    const isInteractivePreview = ctx.isDraggingPlayhead || ctx.hasClipDragPreview;

    const handoffVideo = this.deps.handoffs.getHandoffVideoElement(clip.id);
    const audioVideo = handoffVideo ?? video;
    this.deps.muteLinkedVideoSourceAudio(ctx, clip, audioVideo);
    const suppressHtmlVideoPlayback =
      renderHostPort.getTelemetry().mode === 'worker-gpu-only';

    if (timeInfo.isHold) {
      syncTransitionSourceHold({
        clip,
        video,
        clipRuntimeProvider,
        isInteractivePreview,
        isPlaying: ctx.isPlaying,
        playbackRuntimeSource,
        scrubRuntimeSource,
        clipTime: timeInfo.clipTime,
        syncPausedWebCodecsProvider: (...args) => this.syncPausedWebCodecsProvider(...args),
      });
      return;
    }

    if (ctx.isPlaying) {
      const settle = scrubSettleState.get(clip.id);
      const settleActive =
        settle &&
        (settle.reason === 'scrub-stop' || settle.reason === 'manual-seek') &&
        scrubSettleState.isPending(clip.id) &&
        !scrubSettleState.isDue(clip.id);
      const holdPlaybackTarget = settleActive ? settle.targetTime : null;
      if (settle && scrubSettleState.isDue(clip.id)) {
        scrubSettleState.resolve(clip.id);
      }
      const useScrubRuntimeForHold =
        holdPlaybackTarget !== null && settle?.reason === 'scrub-stop';
      const preferredRuntimeSource =
        useScrubRuntimeForHold ? scrubRuntimeSource : playbackRuntimeSource;
      const preferredTargetTime =
        holdPlaybackTarget !== null ? holdPlaybackTarget : timeInfo.clipTime;

      updateRuntimePlaybackTime(preferredRuntimeSource, preferredTargetTime);
      if (isReversePlayback && !useScrubRuntimeForHold) {
        void ensureRuntimeFrameProvider(playbackRuntimeSource, 'interactive', timeInfo.clipTime, {
          preferWorkerWebCodecs: true,
        });
      }
      if (useScrubRuntimeForHold) {
        void ensureRuntimeFrameProvider(scrubRuntimeSource, 'interactive', holdPlaybackTarget!);
      }

      let playbackProvider =
        getRuntimeFrameProvider(preferredRuntimeSource) ??
        clipRuntimeProvider;
      const actualPlaybackProvider = useScrubRuntimeForHold
        ? (getRuntimeFrameProvider(playbackRuntimeSource) ?? clipRuntimeProvider)
        : playbackProvider;
      const holdScrubRelease =
        holdPlaybackTarget !== null &&
        this.shouldHoldScrubReleaseIntoPlayback(
          clip.id,
          actualPlaybackProvider,
          holdPlaybackTarget
        );
      const playbackTargetTime = timeInfo.clipTime;

      if (holdScrubRelease && useScrubRuntimeForHold) {
        updateRuntimePlaybackTime(playbackRuntimeSource, timeInfo.clipTime);
        void ensureRuntimeFrameProvider(playbackRuntimeSource, 'interactive', timeInfo.clipTime);
      }

      if (playheadState.heldPlaybackPosition !== null) {
        clearInternalPlaybackHold(clip.id);
      }

      if (!holdScrubRelease && holdPlaybackTarget !== null) {
        updateRuntimePlaybackTime(playbackRuntimeSource, timeInfo.clipTime);
        playbackProvider =
          getRuntimeFrameProvider(playbackRuntimeSource) ??
          clipRuntimeProvider;
      }
      if (suppressHtmlVideoPlayback && audioVideo && !audioVideo.paused) {
        audioVideo.pause();
      }

      if (!playbackProvider?.isFullMode()) {
        return;
      }

      if (isReversePlayback && this.shouldSeekReversePlaybackProvider(playbackProvider, playbackTargetTime)) {
        const seekReversePreviewFrame =
          typeof playbackProvider.advanceReverseToTime === 'function'
            ? playbackProvider.advanceReverseToTime.bind(playbackProvider)
            : typeof playbackProvider.scrubSeek === 'function'
            ? playbackProvider.scrubSeek.bind(playbackProvider)
            : typeof playbackProvider.seek === 'function'
            ? playbackProvider.seek.bind(playbackProvider)
            : playbackProvider.advanceToTime?.bind(playbackProvider);
        seekReversePreviewFrame?.(playbackTargetTime);
      } else if (!isReversePlayback) {
        playbackProvider.advanceToTime?.(playbackTargetTime);
      }

      if (audioVideo && !suppressHtmlVideoPlayback) {
        const playbackReadyForAudio = this.isPlaybackProviderReadyForAudioStart(
          playbackProvider,
          playbackTargetTime
        );
        const normalForwardHtmlFallback =
          ctx.playbackSpeed === 1 &&
          !isReversePlayback &&
          timeInfo.sourceRate > 0 &&
          Math.abs(timeInfo.absSpeed - 1) <= 0.01 &&
          !ctx.hasKeyframes(clip.id, 'speed');
        const liveHtmlFallbackReady =
          normalForwardHtmlFallback &&
          this.canStartLiveHtmlPlaybackFallback(
            audioVideo,
            playbackReadyForAudio,
            holdScrubRelease
          );
        const canStartPlaybackElement = playbackReadyForAudio || liveHtmlFallbackReady;
        if (audioVideo.paused && canStartPlaybackElement && !holdScrubRelease) {
          const startupAudioDrift = Math.abs(audioVideo.currentTime - playbackTargetTime);
          if (startupAudioDrift > 0.05) {
            audioVideo.currentTime = this.deps.safeSeekTime(audioVideo, playbackTargetTime);
            if (liveHtmlFallbackReady && !playbackReadyForAudio) {
              return;
            }
          }
          log.info('Audio element PLAY', {
            clip: clip.id.slice(-6),
            isHandoff: !!handoffVideo,
            liveHtmlFallback: liveHtmlFallbackReady,
            time: audioVideo.currentTime.toFixed(3),
            target: playbackTargetTime.toFixed(3),
          });
          audioVideo.play().catch(() => {});
        }
        const audioSyncTarget = holdScrubRelease ? playbackTargetTime : timeInfo.clipTime;
        const audioDrift = Math.abs(audioVideo.currentTime - audioSyncTarget);
        if (
          this.shouldCorrectPlaybackAudioDrift(
            audioVideo,
            canStartPlaybackElement,
            holdScrubRelease
          ) &&
          audioDrift > 0.3
        ) {
          log.warn('Audio drift SEEK', {
            clip: clip.id.slice(-6),
            isHandoff: !!handoffVideo,
            elementTime: audioVideo.currentTime.toFixed(3),
            target: audioSyncTarget.toFixed(3),
            drift: audioDrift.toFixed(3),
          });
          audioVideo.currentTime = this.deps.safeSeekTime(audioVideo, audioSyncTarget);
        }
      }
      return;
    }

    if (playheadState.heldPlaybackPosition !== null) {
      clearInternalPlaybackHold(clip.id);
    }
    const justStoppedDraggingWc = this.deps.clipWasDragging.has(clip.id) && !isInteractivePreview;
    if (isInteractivePreview) {
      this.deps.clipWasDragging.add(clip.id);
    } else if (justStoppedDraggingWc) {
      this.deps.clipWasDragging.delete(clip.id);
      this.deps.wcSeeks.clearPreciseSeekTimer(`${clip.id}:scrub`);
      this.deps.wcSeeks.clearPreciseSeekTimer(`${clip.id}:fallback`);
      scrubSettleState.begin(
        clip.id,
        timeInfo.clipTime,
        800,
        'scrub-stop'
      );
    }

    const useDedicatedScrubProvider = isInteractivePreview;
    const pausedRuntimeSource = useDedicatedScrubProvider
      ? scrubRuntimeSource
      : playbackRuntimeSource;

    updateRuntimePlaybackTime(pausedRuntimeSource, timeInfo.clipTime);
    if (useDedicatedScrubProvider) {
      void ensureRuntimeFrameProvider(scrubRuntimeSource, 'interactive', timeInfo.clipTime);
    }

    const pausedRuntimeProvider = getRuntimeFrameProvider(pausedRuntimeSource);
    rememberSourceFrameRate(pausedRuntimeProvider, clip, ctx);
    const dedicatedScrubProvider =
      useDedicatedScrubProvider && pausedRuntimeProvider?.isFullMode()
        ? pausedRuntimeProvider
        : null;
    const pausedProvider = this.getPausedWebCodecsProvider(
      clipRuntimeProvider,
      pausedRuntimeProvider,
      timeInfo.clipTime,
      { preferFreshRuntime: useDedicatedScrubProvider }
    );
    const fallbackProvider =
      dedicatedScrubProvider && pausedProvider && pausedProvider !== dedicatedScrubProvider
        ? pausedProvider
        : null;
    const scrubProviderReady = this.isPlaybackProviderReadyForAudioStart(
      dedicatedScrubProvider,
      timeInfo.clipTime
    );

    if (dedicatedScrubProvider?.isPlaying) dedicatedScrubProvider.pause();
    if (fallbackProvider?.isPlaying) fallbackProvider.pause();
    if (pausedProvider?.isPlaying) pausedProvider.pause();
    if (video && !video.paused) video.pause();

    if (!pausedProvider?.isFullMode()) {
      return;
    }

    if (justStoppedDraggingWc) {
      const pendingTarget = pausedProvider.getPendingSeekTime?.();
      const pendingAtTarget =
        pendingTarget != null &&
        sameProviderSeekFrame(pausedProvider, pendingTarget, timeInfo.clipTime);
      const needsVisibleSettle =
        !videoSyncProviderHasFrame(pausedProvider) ||
        !providerHasTargetFrame(pausedProvider, timeInfo.clipTime);

      if (needsVisibleSettle && !pendingAtTarget) {
        pausedProvider.seek(timeInfo.clipTime);
        this.deps.wcSeeks.setLastPreciseSeekAt(`${clip.id}:fallback`, performance.now());
        renderHostPort.requestRender();
        vfPipelineMonitor.record('vf_wc_settle_seek', {
          clipId: clip.id,
          target: Math.round(timeInfo.clipTime * 1000) / 1000,
        });
      }
    }

    if (dedicatedScrubProvider) {
      this.syncPausedWebCodecsProvider(
        dedicatedScrubProvider,
        `${clip.id}:scrub`,
        timeInfo.clipTime,
        isInteractivePreview,
        true,
        true
      );
    }

    if (!dedicatedScrubProvider) {
      this.syncPausedWebCodecsProvider(
        pausedProvider,
        `${clip.id}:fallback`,
        timeInfo.clipTime,
        isInteractivePreview,
        true,
        true
      );
    } else if (fallbackProvider && !scrubProviderReady) {
      this.syncPausedWebCodecsProvider(
        fallbackProvider,
        `${clip.id}:fallback`,
        timeInfo.clipTime,
        isInteractivePreview,
        false,
        false
      );
    } else {
      this.clearFastSeekTracking(`${clip.id}:fallback`);
      this.deps.wcSeeks.clearPreciseSeekTimer(`${clip.id}:fallback`);
    }

    // Nothing in the paused path seeks the scrub session after a release, so a
    // settle left pending would keep the preview on the release frame while
    // frame steps move only the playback provider.
    if (
      !isInteractivePreview &&
      shouldResolvePausedSettlePolicy(clip.id, pausedProvider, timeInfo.clipTime)
    ) {
      scrubSettleState.resolve(clip.id);
      renderHostPort.requestRender();
    }

    // A codec-provider source (ProRes, HAP, MXF) has an element the browser
    // cannot decode; seeking it only produces false stall/readyState alarms.
    if (video && !isInteractivePreview && !video.error) {
      if (!video.seeking && !videoHasTargetFrame(video, timeInfo.clipTime)) {
        video.currentTime = this.deps.safeSeekTime(video, timeInfo.clipTime);
      }
    }
  }

  schedulePreciseWcSeek(
    clipId: string,
    wcp: { seek: (time: number) => void; currentTime: number },
    time: number
  ): void {
    this.deps.wcSeeks.setLatestPreciseTarget(clipId, time);
    this.deps.wcSeeks.replacePreciseSeekTimer(clipId, setTimeout(() => {
      this.deps.wcSeeks.clearPreciseSeekTimer(clipId);
      const targetTime = this.deps.wcSeeks.getLatestPreciseTarget(clipId) ?? time;
      if (!providerHasTargetFrame(wcp, targetTime)) {
        wcp.seek(targetTime);
        this.deps.wcSeeks.setLastPreciseSeekAt(clipId, performance.now());
        renderHostPort.requestRender();
      }
    }, 120));
  }

  private clearFastSeekTracking(providerKey: string): void {
    this.deps.wcSeeks.clearFastSeek(providerKey);
  }
}
