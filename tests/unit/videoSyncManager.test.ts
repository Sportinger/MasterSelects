import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { engine } from '../../src/engine/WebGPUEngine';
import { flags } from '../../src/engine/featureFlags';
import { getVisibleVideoTrackPlaybackClipsAtTime } from '../../src/services/layerBuilder/videoSyncTransitionQueries';
import { getClipTimeInfo } from '../../src/services/layerBuilder/FrameContext';
import { VideoSyncManager } from '../../src/services/layerBuilder/VideoSyncManager';
import {
  hasLayerBuilderRenderableVideoSource,
  resetLayerBuilderReverseRuntimePresentationForTests,
  resolveLayerBuilderVideoSource,
} from '../../src/services/layerBuilder/layerBuilderVideoSources';
import { releaseReverseWorkerRuntimeSources } from '../../src/services/layerBuilder/reverseWorkerWebCodecsRuntime';
import {
  configureRenderHostSelection,
  renderHostPort,
} from '../../src/services/render/renderHostPort';
import { VideoSyncHandoffManager } from '../../src/services/layerBuilder/videoSyncHandoffs';
import { VideoSyncNestedCompositionCoordinator } from '../../src/services/layerBuilder/videoSyncNestedCompositionCoordinator';
import type { VideoSyncHtmlSeekState } from '../../src/services/layerBuilder/videoSyncHtmlSeekState';
import type { VideoSyncWarmupState } from '../../src/services/layerBuilder/videoSyncWarmupState';
import type { VideoSyncWebCodecsSeekState } from '../../src/services/layerBuilder/videoSyncWebCodecsSeekState';
import { scrubSettleState } from '../../src/services/scrubSettleState';
import { htmlVideoFrameSeekTime } from '../../src/services/layerBuilder/videoSyncFrameSelection';
import {
  getLazyTimelineVideoElementForClip,
  hydrateTimelineMediaWindow,
  releaseAllLazyTimelineMediaElements,
} from '../../src/services/timeline/lazyMediaElements';
import { useTimelineStore } from '../../src/stores/timeline';
import type { FrameContext } from '../../src/services/layerBuilder/types';
import type { TimelineClip } from '../../src/types/timeline';
import {
  getNestedClipContinuityKey,
  getNestedPreviewRootTrackKey,
  getNestedPreviewSourceKey,
  getNestedPreviewTrackKey,
} from '../../src/services/layerBuilder/nestedPreviewContinuity';

type EngineTestAccess = typeof engine & {
  ensureVideoFrameCached: ReturnType<typeof vi.fn>;
  getLastPresentedVideoTime: ReturnType<typeof vi.fn>;
  requestNewFrameRender: ReturnType<typeof vi.fn>;
  cacheFrameAtTime: ReturnType<typeof vi.fn>;
  markVideoFramePresented: ReturnType<typeof vi.fn>;
  captureVideoFrameAtTime: ReturnType<typeof vi.fn>;
  markVideoGpuReady: ReturnType<typeof vi.fn>;
  requestRender: ReturnType<typeof vi.fn>;
  preCacheVideoFrame: ReturnType<typeof vi.fn>;
};

type VideoSyncManagerTestAccess = {
  canStartLiveHtmlPlaybackFallback: (...args: unknown[]) => boolean;
  getPausedWebCodecsProvider: (...args: unknown[]) => unknown;
  isPlaybackProviderReadyForAudioStart: (...args: unknown[]) => boolean;
  isVideoWarmingUp: (...args: unknown[]) => boolean;
  maybeRetargetActiveWarmup: (...args: unknown[]) => void;
  preloadPausedJumpNeighborhood: (...args: unknown[]) => void;
  schedulePreciseWcSeek: (...args: unknown[]) => void;
  shouldCorrectPlaybackAudioDrift: (...args: unknown[]) => boolean;
  shouldFastSeekPausedWebCodecsProvider: (...args: unknown[]) => boolean;
  shouldHoldScrubReleaseIntoPlayback: (...args: unknown[]) => boolean;
  shouldSeekReversePlaybackProvider: (...args: unknown[]) => boolean;
  shouldSeekPausedWebCodecsProvider: (...args: unknown[]) => boolean;
  startTargetedWarmup: (...args: unknown[]) => void;
  syncClipVideo: (...args: unknown[]) => void;
  syncFullWebCodecs: (...args: unknown[]) => void;
  syncPausedWebCodecsProvider: (...args: unknown[]) => void;
  throttledSeek: (...args: unknown[]) => void;
  warmupUpcomingClips(ctx: FrameContext): ReadonlyMap<string, number>;
  preBufferUpcomingVideoAudio(ctx: FrameContext, starts: ReadonlyMap<string, number>): void;
  htmlSeeks: VideoSyncHtmlSeekState;
  warmups: VideoSyncWarmupState;
  wcSeeks: VideoSyncWebCodecsSeekState;
};

const testEngine = engine as EngineTestAccess;
const createManager = (): VideoSyncManagerTestAccess => new VideoSyncManager() as unknown as VideoSyncManagerTestAccess;
const createHandoffs = (): VideoSyncHandoffManager => new VideoSyncHandoffManager();
const getTestClipVideo = (clip: unknown): HTMLVideoElement | null =>
  (clip as { source?: { videoElement?: HTMLVideoElement } }).source?.videoElement ?? null;
let restoreRenderHostTelemetry: (() => void) | null = null;

function mockRenderHostMode(mode: ReturnType<typeof renderHostPort.getTelemetry>['mode']): void {
  configureRenderHostSelection({
    workerPrimary: {
      cacheFrameAtTime: (...args: Parameters<EngineTestAccess['cacheFrameAtTime']>) =>
        testEngine.cacheFrameAtTime(...args),
      captureVideoFrameAtTime: (...args: Parameters<EngineTestAccess['captureVideoFrameAtTime']>) =>
        testEngine.captureVideoFrameAtTime(...args),
      ensureVideoFrameCached: (...args: Parameters<EngineTestAccess['ensureVideoFrameCached']>) =>
        testEngine.ensureVideoFrameCached(...args),
      getLastPresentedVideoTime: (...args: Parameters<EngineTestAccess['getLastPresentedVideoTime']>) =>
        testEngine.getLastPresentedVideoTime(...args),
      getLayerCollector: () => ({
        isVideoGpuReady: () => true,
      }),
      getTelemetry: () => ({
        mode,
      }) as ReturnType<typeof renderHostPort.getTelemetry>,
      markVideoFramePresented: (...args: Parameters<EngineTestAccess['markVideoFramePresented']>) =>
        testEngine.markVideoFramePresented(...args),
      requestNewFrameRender: (...args: Parameters<EngineTestAccess['requestNewFrameRender']>) =>
        testEngine.requestNewFrameRender(...args),
      requestRender: (...args: Parameters<EngineTestAccess['requestRender']>) =>
        testEngine.requestRender(...args),
    } as unknown as typeof renderHostPort,
    preferWorkerPrimary: true,
    workerPrimaryAvailable: true,
    workerPrimaryBlockers: [],
  });
  restoreRenderHostTelemetry = () => {
    configureRenderHostSelection({
      preferWorkerPrimary: false,
      workerPrimaryAvailable: false,
      workerPrimaryBlockers: [],
    });
    restoreRenderHostTelemetry = null;
  };
}

function setVideoState(video: HTMLVideoElement, state: Record<string, unknown>): void {
  for (const [key, value] of Object.entries(state)) {
    Object.defineProperty(video, key, {
      configurable: true,
      value,
      writable: true,
    });
  }
}

function createLazyVideoClip(
  id: string,
  state: Record<string, unknown> = {},
  sourceExtras: Record<string, unknown> = {},
  clipExtras: Record<string, unknown> = {},
): { clip: TimelineClip; ctx: FrameContext; video: HTMLVideoElement } {
  const mediaFileId = `${id}-media`;
  const clip = {
    id,
    trackId: 'track-v1',
    startTime: 0,
    inPoint: 0,
    outPoint: 10,
    duration: 10,
    reversed: false,
    source: {
      type: 'video',
      mediaFileId,
      naturalDuration: 10,
      ...sourceExtras,
    },
    mediaFileId,
    ...clipExtras,
  } as unknown as TimelineClip;
  const mediaFile = { id: mediaFileId, name: `${id}.mp4`, url: `blob:${id}`, duration: 10 };
  const ctx = {
    isPlaying: false,
    isDraggingPlayhead: false,
    hasClipDragPreview: false,
    proxyEnabled: false,
    playbackSpeed: 1,
    now: 1000,
    playheadPosition: 1.5,
    clips: [clip],
    clipsAtTime: [clip],
    tracks: [{ id: 'track-v1', type: 'video', visible: true }],
    videoTracks: [{ id: 'track-v1', type: 'video', visible: true }],
    audioTracks: [],
    visibleVideoTrackIds: new Set(['track-v1']),
    unmutedAudioTrackIds: new Set<string>(),
    clipsByTrackId: new Map([['track-v1', clip]]),
    mediaFiles: [mediaFile],
    mediaFileById: new Map([[mediaFileId, mediaFile]]),
    mediaFileByName: new Map([[mediaFile.name, mediaFile]]),
    compositionById: new Map(),
    hasKeyframes: () => false,
    getInterpolatedSpeed: () => 1,
    getSourceTimeForClip: () => 1.5,
  } as unknown as FrameContext;
  hydrateTimelineMediaWindow(ctx);
  const video = getLazyTimelineVideoElementForClip(clip);
  if (!video) throw new Error(`Missing lazy video element for ${id}`);
  setVideoState(video, state);
  return { clip, ctx, video };
}

describe('VideoSyncManager paused WebCodecs provider selection', () => {
  beforeEach(() => {
    vi.useRealTimers();
    flags.useFullWebCodecsPlayback = true;
    scrubSettleState.clear();
    vi.spyOn(HTMLMediaElement.prototype, 'load').mockImplementation(() => undefined);
    vi.spyOn(HTMLMediaElement.prototype, 'pause').mockImplementation(() => undefined);
    testEngine.ensureVideoFrameCached = vi.fn();
    testEngine.getLastPresentedVideoTime = vi.fn(() => undefined);
    testEngine.requestNewFrameRender = vi.fn();
    testEngine.cacheFrameAtTime = vi.fn();
    testEngine.markVideoFramePresented = vi.fn();
    testEngine.captureVideoFrameAtTime = vi.fn(() => false);
    testEngine.markVideoGpuReady = vi.fn();
    testEngine.requestRender = vi.fn();
    testEngine.preCacheVideoFrame = vi.fn(() => Promise.resolve(true));
  });

  afterEach(() => {
    restoreRenderHostTelemetry?.();
    releaseReverseWorkerRuntimeSources();
    resetLayerBuilderReverseRuntimePresentationForTests();
    releaseAllLazyTimelineMediaElements();
    vi.restoreAllMocks();
  });

  it('keeps driving the clip player while the scrub runtime is still cold', () => {
    const manager = createManager();
    const clipPlayer = {
      isFullMode: () => true,
      hasFrame: () => false,
      getCurrentFrame: () => null,
      currentTime: 1,
    };
    const scrubProvider = {
      isFullMode: () => true,
      hasFrame: () => false,
      getCurrentFrame: () => null,
      currentTime: 1.02,
      getPendingSeekTime: () => 1.02,
    };

    const provider = manager.getPausedWebCodecsProvider(
      clipPlayer,
      scrubProvider,
      1.01
    );

    expect(provider).toBe(clipPlayer);
  });

  it('switches to the scrub runtime once it has a frame near the target', () => {
    const manager = createManager();
    const clipPlayer = {
      isFullMode: () => true,
      hasFrame: () => true,
      getCurrentFrame: () => ({ timestamp: 900_000 }),
      currentTime: 0.9,
    };
    const scrubProvider = {
      isFullMode: () => true,
      hasFrame: () => true,
      getCurrentFrame: () => ({ timestamp: 1_000_000 }),
      currentTime: 1.01,
      getPendingSeekTime: () => 1.01,
    };

    const provider = manager.getPausedWebCodecsProvider(
      clipPlayer,
      scrubProvider,
      1.01
    );

    expect(provider).toBe(scrubProvider);
  });

  it('rate-limits reverse worker playback seeks to real source-frame changes', () => {
    const manager = createManager();
    const provider = {
      currentTime: 4,
      getDebugInfo: () => ({
        codec: 'worker-webcodecs',
        hwAccel: 'worker',
        decodeQueueSize: 0,
        samplesLoaded: 100,
        sampleIndex: 120,
        currentFrameTimestampSeconds: 4,
      }),
      getFrameRate: () => 30,
      getPendingSeekTime: () => 3.985,
      hasFrame: () => true,
      isFullMode: () => true,
      isSimpleMode: () => false,
      isPlaying: false,
      getCurrentFrame: () => ({}),
      pause: vi.fn(),
      seek: vi.fn(),
    };

    expect(manager.shouldSeekReversePlaybackProvider(provider, 3.98)).toBe(false);
    expect(manager.shouldSeekReversePlaybackProvider(provider, 3.965)).toBe(true);
    expect(manager.shouldSeekReversePlaybackProvider(provider, 3.9)).toBe(true);
  });

  it('uses non-blocking scrub seeks for reverse playback preview frames', () => {
    const manager = createManager();
    const provider = {
      currentTime: 1,
      getDebugInfo: () => ({
        codec: 'worker-webcodecs',
        hwAccel: 'worker',
        decodeQueueSize: 0,
        samplesLoaded: 100,
        sampleIndex: 30,
        currentFrameTimestampSeconds: 1,
      }),
      getFrameRate: () => 30,
      getPendingSeekTime: () => null,
      hasFrame: () => true,
      isFullMode: () => true,
      isSimpleMode: () => false,
      isPlaying: false,
      getCurrentFrame: () => ({ timestamp: 1_000_000 }),
      pause: vi.fn(),
      seek: vi.fn(),
      scrubSeek: vi.fn(),
      advanceReverseToTime: vi.fn(),
      advanceToTime: vi.fn(),
    };
    const { clip, ctx, video } = createLazyVideoClip(
      'clip-reverse-scrub-seek',
      {
        currentTime: 1,
        muted: false,
        paused: false,
        seeking: false,
        readyState: 4,
        played: { length: 1 } as TimeRanges,
        pause: vi.fn() as HTMLVideoElement['pause'],
        play: vi.fn(() => Promise.resolve()) as HTMLVideoElement['play'],
        playbackRate: 1,
      },
      {
        webCodecsPlayer: provider,
      }
    );
    ctx.isPlaying = true;
    ctx.playbackSpeed = -1;
    ctx.getSourceTimeForClip = () => 1.5;

    manager.syncFullWebCodecs(clip, ctx);

    expect(provider.advanceReverseToTime).toHaveBeenCalledWith(1.5);
    expect(provider.scrubSeek).not.toHaveBeenCalled();
    expect(provider.advanceToTime).not.toHaveBeenCalled();
    expect(provider.seek).not.toHaveBeenCalled();
    expect(video.play).not.toHaveBeenCalled();
  });

  it('switches Full WebCodecs transition holds per mapped segment and keeps legacy holds', () => {
    const manager = createManager();
    const provider = {
      advanceToTime: vi.fn(),
      currentTime: 4,
      getCurrentFrame: () => ({ timestamp: 4_000_000 }),
      getPendingSeekTime: () => null,
      hasFrame: () => true,
      isFullMode: () => true,
      isPlaying: false,
      pause: vi.fn(),
      seek: vi.fn(),
    };
    const { clip, ctx, video } = createLazyVideoClip(
      'clip-mapped-full-hold',
      {
        currentTime: 4,
        muted: true,
        paused: false,
        seeking: false,
        readyState: 4,
        pause: vi.fn() as HTMLVideoElement['pause'],
        play: vi.fn(() => Promise.resolve()) as HTMLVideoElement['play'],
      },
      { webCodecsPlayer: provider },
    );
    clip.transitionSourceMap = {
      version: 1,
      segments: [
        { kind: 'hold', compStart: 0, compEnd: 1, sourceTime: 4 },
        { kind: 'linear', compStart: 1, compEnd: 3, sourceStart: 4, sourceEnd: 10 },
      ],
    };
    ctx.isPlaying = true;
    ctx.playheadPosition = 0.5;

    manager.syncFullWebCodecs(clip, ctx);
    expect(video.pause).toHaveBeenCalledTimes(1);
    expect(provider.advanceToTime).not.toHaveBeenCalled();

    manager.syncFullWebCodecs(clip, { ...ctx, playheadPosition: 2 } as FrameContext);
    expect(provider.advanceToTime).toHaveBeenCalledWith(7);

    const { clip: legacyClip, ctx: legacyCtx, video: legacyVideo } = createLazyVideoClip(
      'clip-legacy-full-hold',
      { currentTime: 1.5, muted: true, paused: false, seeking: false, readyState: 4, pause: vi.fn() },
      { webCodecsPlayer: provider },
    );
    legacyClip.transitionSourceHold = true;
    legacyCtx.isPlaying = true;
    manager.syncFullWebCodecs(legacyClip, legacyCtx);
    expect(legacyVideo.pause).toHaveBeenCalledTimes(1);
  });

  it('switches HTML transition holds per mapped segment and keeps legacy holds', () => {
    flags.useFullWebCodecsPlayback = false;
    const manager = createManager();
    const { clip, ctx, video } = createLazyVideoClip('clip-mapped-html-hold', {
      currentTime: 4,
      muted: true,
      paused: false,
      seeking: false,
      readyState: 4,
      pause: vi.fn() as HTMLVideoElement['pause'],
      play: vi.fn(() => Promise.resolve()) as HTMLVideoElement['play'],
      playbackRate: 1,
      played: { length: 1 } as TimeRanges,
    });
    clip.transitionSourceMap = {
      version: 1,
      segments: [
        { kind: 'hold', compStart: 0, compEnd: 1, sourceTime: 4 },
        { kind: 'linear', compStart: 1, compEnd: 3, sourceStart: 4, sourceEnd: 10 },
      ],
    };
    ctx.isPlaying = true;
    ctx.playheadPosition = 0.5;

    manager.syncClipVideo(clip, ctx);
    expect(video.pause).toHaveBeenCalledTimes(1);

    setVideoState(video, { paused: true });
    manager.syncClipVideo(clip, { ...ctx, playheadPosition: 2 } as FrameContext);
    expect(video.play).toHaveBeenCalledTimes(1);

    const { clip: legacyClip, ctx: legacyCtx, video: legacyVideo } = createLazyVideoClip(
      'clip-legacy-html-hold',
      { currentTime: 1.5, muted: true, paused: false, seeking: false, readyState: 4, pause: vi.fn() },
    );
    legacyClip.transitionSourceHold = true;
    legacyCtx.isPlaying = true;
    manager.syncClipVideo(legacyClip, legacyCtx);
    expect(legacyVideo.pause).toHaveBeenCalledTimes(1);
  });

  it('syncs mapped wrapper and child times through nested HTML and Full WebCodecs hold-to-linear playback', () => {
    const htmlVideo = {
      currentTime: 1,
      paused: false,
      seeking: false,
      readyState: 4,
      playbackRate: 1,
      pause: vi.fn(),
      play: vi.fn(() => Promise.resolve()),
    } as unknown as HTMLVideoElement;
    const fullVideo = {
      currentTime: 1,
      paused: false,
      seeking: false,
      readyState: 4,
      playbackRate: 1,
      pause: vi.fn(),
      play: vi.fn(() => Promise.resolve()),
    } as unknown as HTMLVideoElement;
    const fullProvider = {
      advanceToTime: vi.fn(),
      currentTime: 1,
      isFullMode: () => true,
      isPlaying: true,
      pause: vi.fn(),
      seek: vi.fn(),
    };
    const syncPausedWebCodecsProvider = vi.fn();
    const throttledSeek = vi.fn();
    const sourceMap = {
      version: 1 as const,
      segments: [
        { kind: 'hold' as const, compStart: 0, compEnd: 1, sourceTime: 4 },
        { kind: 'linear' as const, compStart: 1, compEnd: 3, sourceStart: 4, sourceEnd: 10 },
      ],
    };
    const htmlClip = {
      id: 'nested-html',
      trackId: 'nested-html-track',
      startTime: 1,
      duration: 3,
      inPoint: 0,
      outPoint: 10,
      source: { type: 'video', videoElement: htmlVideo },
      transitionSourceMap: sourceMap,
    } as TimelineClip;
    const fullClip = {
      id: 'nested-full',
      trackId: 'nested-full-track',
      startTime: 1,
      duration: 3,
      inPoint: 0,
      outPoint: 10,
      source: { type: 'video', videoElement: fullVideo },
      transitionSourceMap: sourceMap,
    } as TimelineClip;
    const wrapper = {
      id: 'wrapper',
      startTime: 0,
      duration: 3,
      inPoint: 0,
      outPoint: 4,
      isComposition: true,
      nestedTracks: [
        { id: htmlClip.trackId, type: 'video', visible: true },
        { id: fullClip.trackId, type: 'video', visible: true },
      ],
      nestedClips: [htmlClip, fullClip],
      transitionSourceMap: {
        version: 1,
        segments: [{ kind: 'linear', compStart: 0, compEnd: 3, sourceStart: 1, sourceEnd: 4 }],
      },
    } as TimelineClip;
    const coordinator = new VideoSyncNestedCompositionCoordinator({
      getClipHtmlVideoElement: (clip) => clip.id === htmlClip.id ? htmlVideo : fullVideo,
      getClipRuntimeProvider: (clip) => clip.id === fullClip.id ? fullProvider : null,
      isPlaybackProviderReadyForAudioStart: () => true,
      shouldCorrectPlaybackAudioDrift: () => false,
      getPausedWebCodecsProvider: (clipProvider, runtimeProvider) => clipProvider ?? runtimeProvider ?? null,
      syncPausedWebCodecsProvider,
      shouldSeekPausedWebCodecsProvider: () => false,
      forceVideoFrameDecode: vi.fn(),
      isForceDecodeInProgress: () => false,
      throttledSeek,
      maybeRecoverScrubSettle: vi.fn(),
      beginOrQueueSettleSeek: vi.fn(),
      safeSeekTime: (_video, time) => time,
      activateFreeRunVideo: vi.fn(),
      stopFreeRunVideo: vi.fn(),
      getPreviewContinuationVideoElement: vi.fn(() => null),
      rememberPreviewVideo: vi.fn(),
    });
    const ctx = {
      isPlaying: true,
      isDraggingPlayhead: false,
      hasClipDragPreview: false,
      playbackSpeed: 1,
      playheadPosition: 0.5,
    } as FrameContext;

    coordinator.syncNestedCompVideos(wrapper, ctx);
    expect(htmlVideo.pause).toHaveBeenCalledTimes(1);
    expect(throttledSeek).toHaveBeenCalledWith(htmlClip.id, htmlVideo, 4, ctx);
    expect(fullProvider.pause).toHaveBeenCalledTimes(1);
    expect(syncPausedWebCodecsProvider).toHaveBeenCalledWith(fullProvider, expect.any(String), 4, false, true, true);

    setVideoState(htmlVideo, { paused: true });
    setVideoState(fullVideo, { paused: true });
    coordinator.syncNestedCompVideos(wrapper, { ...ctx, playheadPosition: 2 } as FrameContext);

    expect(htmlVideo.playbackRate).toBe(3);
    expect(htmlVideo.play).toHaveBeenCalledTimes(1);
    expect(fullVideo.playbackRate).toBe(3);
    expect(fullProvider.advanceToTime).toHaveBeenCalledWith(7);
  });

  for (const [mapDescription, transitionSourceMap] of [
    ['without a source map', undefined],
    ['with an invalid source map', { version: 1, segments: [] } as unknown as TimelineClip['transitionSourceMap']],
  ] as const) {
    it(`subtracts each nested wrapper start before adding its trim ${mapDescription}`, () => {
      const activeVideo = {
        currentTime: 0,
        paused: true,
        seeking: false,
        readyState: 4,
        playbackRate: 1,
        pause: vi.fn(),
        play: vi.fn(() => Promise.resolve()),
        addEventListener: vi.fn(),
      } as unknown as HTMLVideoElement;
      const inactiveVideo = {
        currentTime: 0,
        paused: false,
        seeking: false,
        readyState: 4,
        playbackRate: 1,
        pause: vi.fn(),
        play: vi.fn(() => Promise.resolve()),
      } as unknown as HTMLVideoElement;
      const activeChild = {
        id: 'legacy-active-child',
        trackId: 'legacy-active-track',
        startTime: 5,
        duration: 2,
        inPoint: 3,
        outPoint: 8,
        source: { type: 'video', videoElement: activeVideo },
      } as TimelineClip;
      const inactiveChild = {
        id: 'legacy-inactive-child',
        trackId: 'legacy-inactive-track',
        startTime: 10,
        duration: 4,
        inPoint: 0,
        outPoint: 8,
        source: { type: 'video', videoElement: inactiveVideo },
      } as TimelineClip;
      const nestedComposition = {
        id: 'legacy-nested-composition',
        startTime: 5,
        duration: 6,
        inPoint: 4,
        outPoint: 12,
        isComposition: true,
        nestedTracks: [
          { id: activeChild.trackId, type: 'video', visible: true },
          { id: inactiveChild.trackId, type: 'video', visible: true },
        ],
        nestedClips: [activeChild, inactiveChild],
        transitionSourceMap,
      } as TimelineClip;
      const outerComposition = {
        id: 'legacy-outer-composition',
        startTime: 10,
        duration: 12,
        inPoint: 3,
        outPoint: 15,
        isComposition: true,
        nestedTracks: [{ id: 'legacy-nested-track', type: 'video', visible: true }],
        nestedClips: [nestedComposition],
        transitionSourceMap,
      } as TimelineClip;
      const throttledSeek = vi.fn();
      const coordinator = new VideoSyncNestedCompositionCoordinator({
        getClipHtmlVideoElement: (clip) => clip.id === activeChild.id
          ? activeVideo
          : clip.id === inactiveChild.id ? inactiveVideo : null,
        getClipRuntimeProvider: () => null,
        isPlaybackProviderReadyForAudioStart: () => true,
        shouldCorrectPlaybackAudioDrift: () => false,
        getPausedWebCodecsProvider: () => null,
        syncPausedWebCodecsProvider: vi.fn(),
        shouldSeekPausedWebCodecsProvider: () => false,
        forceVideoFrameDecode: vi.fn(),
        isForceDecodeInProgress: () => false,
        throttledSeek,
        maybeRecoverScrubSettle: vi.fn(),
        beginOrQueueSettleSeek: vi.fn(),
        safeSeekTime: (_video, time) => time,
        activateFreeRunVideo: vi.fn(),
        stopFreeRunVideo: vi.fn(),
        getPreviewContinuationVideoElement: vi.fn(() => null),
        rememberPreviewVideo: vi.fn(),
      });
      const ctx = {
        isPlaying: false,
        isDraggingPlayhead: false,
        hasClipDragPreview: false,
        playbackSpeed: 1,
        // Constant unit speed through the shared retime contract's store adapter.
        getInterpolatedSpeed: () => 1,
        getSourceTimeForClip: (_clipId: string, local: number) => local,
        playheadPosition: 13,
      } as FrameContext;

      coordinator.syncNestedCompVideos(outerComposition, ctx);

      // Main 13 -> outer source 6 -> child composition source 5 -> video
      // source 3. Omitting the child wrapper's start incorrectly seeks the
      // inactive video at composition time 10 instead.
      expect(throttledSeek).toHaveBeenCalledTimes(1);
      expect(throttledSeek).toHaveBeenCalledWith(activeChild.id, activeVideo, 3, ctx);
      expect(inactiveVideo.pause).toHaveBeenCalledTimes(1);

      // The saved Super Project splits its inner wrapper at frame 166/60.
      // Its equal start/in trims preserve source time across that cut.
      throttledSeek.mockClear();
      Object.assign(activeChild, { startTime: 0, inPoint: 0, outPoint: 300, duration: 300 });
      Object.assign(inactiveChild, { startTime: 300 });
      Object.assign(nestedComposition, { startTime: 166 / 60, inPoint: 166 / 60, duration: 297 });
      Object.assign(outerComposition, { startTime: 0, inPoint: 0, duration: 550 });
      const splitContext = { ...ctx, playheadPosition: 2.82 };
      coordinator.syncNestedCompVideos(outerComposition, splitContext);
      expect(throttledSeek).toHaveBeenCalledTimes(1);
      expect(throttledSeek.mock.calls[0]?.[0]).toBe(activeChild.id);
      expect(throttledSeek.mock.calls[0]?.[1]).toBe(activeVideo);
      expect(throttledSeek.mock.calls[0]?.[2]).toBeCloseTo(2.82, 12);
    });
  }

  it('prefers the shared runtime when its frame is closer to the paused target than the clip player', () => {
    const manager = createManager();
    const clipPlayer = {
      isFullMode: () => true,
      hasFrame: () => true,
      getCurrentFrame: () => ({ timestamp: 22_589_233 }),
      currentTime: 22.589233,
    };
    const sharedRuntimeProvider = {
      isFullMode: () => true,
      hasFrame: () => true,
      getCurrentFrame: () => ({ timestamp: 8_700_000 }),
      currentTime: 8.7,
      getPendingSeekTime: () => 8.7,
    };

    const provider = manager.getPausedWebCodecsProvider(
      clipPlayer,
      sharedRuntimeProvider,
      8.68
    );

    expect(provider).toBe(sharedRuntimeProvider);
  });

  it('forces a paused seek when the provider is already at the target time but still has no frame', () => {
    const manager = createManager();
    const provider = {
      currentTime: 1,
      hasFrame: () => false,
      getCurrentFrame: () => null,
      getPendingSeekTime: () => null,
      isDecodePending: () => false,
    };

    expect(manager.shouldSeekPausedWebCodecsProvider(provider, 1)).toBe(true);
  });

  it('allows live HTML playback fallback only while the provider is not audio-ready', () => {
    const manager = createManager();
    const readyVideo = {
      paused: true,
      readyState: 4,
      seeking: false,
      currentSrc: 'blob:test-video',
      src: 'blob:test-video',
    };

    expect(manager.canStartLiveHtmlPlaybackFallback(readyVideo, false, false)).toBe(true);
    expect(manager.canStartLiveHtmlPlaybackFallback(readyVideo, true, false)).toBe(false);
    expect(manager.canStartLiveHtmlPlaybackFallback(readyVideo, false, true)).toBe(false);
    expect(manager.canStartLiveHtmlPlaybackFallback({
      ...readyVideo,
      seeking: true,
    }, false, false)).toBe(false);
    expect(manager.canStartLiveHtmlPlaybackFallback({
      ...readyVideo,
      readyState: 1,
    }, false, false)).toBe(false);
  });

  it('does not force a paused seek when the provider already has a frame at the target time', () => {
    const manager = createManager();
    const provider = {
      currentTime: 1,
      hasFrame: () => true,
      getCurrentFrame: () => ({ timestamp: 1_000_000 }),
      getPendingSeekTime: () => null,
      isDecodePending: () => false,
    };

    expect(manager.shouldSeekPausedWebCodecsProvider(provider, 1)).toBe(false);
  });

  it('does seek on a single-frame paused step instead of waiting for a larger drift window', () => {
    const manager = createManager();
    const provider = {
      currentTime: 1,
      hasFrame: () => true,
      getCurrentFrame: () => ({ timestamp: 1_000_000 }),
      getPendingSeekTime: () => null,
      isDecodePending: () => false,
    };

    expect(manager.shouldSeekPausedWebCodecsProvider(provider, 1 + 1 / 30)).toBe(true);
  });

  it('re-seeks when a paused pending target went stale without producing a frame', () => {
    const manager = createManager();
    const provider = {
      currentTime: 1,
      hasFrame: () => false,
      getCurrentFrame: () => null,
      getPendingSeekTime: () => 1,
      isDecodePending: () => false,
    };

    expect(manager.shouldSeekPausedWebCodecsProvider(provider, 1)).toBe(true);
  });

  it('does not re-seek while the same paused seek target is still actively decoding', () => {
    const manager = createManager();
    const provider = {
      currentTime: 1,
      hasFrame: () => false,
      getCurrentFrame: () => null,
      getPendingSeekTime: () => 1,
      isDecodePending: () => true,
    };

    expect(manager.shouldSeekPausedWebCodecsProvider(provider, 1)).toBe(false);
  });

  it('does not immediately re-seek a fresh paused precise seek that is still settling', () => {
    const manager = createManager();
    const provider = {
      currentTime: 1,
      hasFrame: () => false,
      getCurrentFrame: () => null,
      getPendingSeekTime: () => 1,
      isDecodePending: () => false,
    };

    manager.wcSeeks.setLastPreciseSeekAt('clip:fallback', performance.now());

    expect(manager.shouldSeekPausedWebCodecsProvider(provider, 1, 'clip:fallback')).toBe(false);
  });

  it('blocks audio start until the playback provider has a frame at the target', () => {
    const manager = createManager();
    const provider = {
      currentTime: 1,
      hasFrame: () => false,
      getCurrentFrame: () => null,
      getPendingSeekTime: () => 1,
    };

    expect(manager.isPlaybackProviderReadyForAudioStart(provider, 1)).toBe(false);
  });

  it('allows audio start once the playback provider has a frame near the target', () => {
    const manager = createManager();
    const provider = {
      currentTime: 1.01,
      hasFrame: () => true,
      hasBufferedFutureFrame: () => true,
      getCurrentFrame: () => ({ timestamp: 1_010_000 }),
      getPendingSeekTime: () => 1.01,
    };

    expect(manager.isPlaybackProviderReadyForAudioStart(provider, 1.01)).toBe(true);
  });

  it('blocks audio start until a future playback frame is buffered', () => {
    const manager = createManager();
    const provider = {
      currentTime: 1.01,
      hasFrame: () => true,
      hasBufferedFutureFrame: () => false,
      getCurrentFrame: () => ({ timestamp: 1_010_000 }),
      getPendingSeekTime: () => 1.01,
    };

    expect(manager.isPlaybackProviderReadyForAudioStart(provider, 1.01)).toBe(false);
  });

  it('does not correct playback audio drift until the audio element has actually started', () => {
    const manager = createManager();
    const audioElement = {
      paused: false,
      readyState: 4,
      played: { length: 0 },
    };

    expect(manager.shouldCorrectPlaybackAudioDrift(audioElement, true, false)).toBe(false);
  });

  it('corrects playback audio drift once the audio element has an active played range', () => {
    const manager = createManager();
    const audioElement = {
      paused: false,
      readyState: 4,
      played: { length: 1 },
    };

    expect(manager.shouldCorrectPlaybackAudioDrift(audioElement, true, false)).toBe(true);
  });

  it('allows a new fast seek when a busy scrub provider is stale and the target moved', () => {
    const manager = createManager();
    const provider = {
      currentTime: 1,
      hasFrame: () => true,
      getCurrentFrame: () => ({ timestamp: 1_000_000 }),
      getPendingSeekTime: () => null,
      isDecodePending: () => true,
    };

    manager.wcSeeks.setFastSeek('clip:scrub', 1, performance.now() - 220);

    expect(manager.shouldFastSeekPausedWebCodecsProvider(provider, 'clip:scrub', 1.4)).toBe(true);
  });

  it('keeps fast seek blocked while the current busy decode is still fresh', () => {
    const manager = createManager();
    const provider = {
      currentTime: 1,
      hasFrame: () => true,
      getCurrentFrame: () => ({ timestamp: 1_000_000 }),
      getPendingSeekTime: () => null,
      isDecodePending: () => true,
    };

    manager.wcSeeks.setFastSeek('clip:scrub', 1, performance.now() - 20);

    expect(manager.shouldFastSeekPausedWebCodecsProvider(provider, 'clip:scrub', 1.4)).toBe(false);
  });

  it('debounces precise scrub seeks while keeping the latest target', async () => {
    vi.useFakeTimers();

    const manager = createManager();
    const provider = {
      currentTime: 1,
      seek: vi.fn(),
    };

    manager.schedulePreciseWcSeek('clip:scrub', provider, 1.2);
    await vi.advanceTimersByTimeAsync(60);
    manager.schedulePreciseWcSeek('clip:scrub', provider, 1.6);

    await vi.advanceTimersByTimeAsync(70);

    expect(provider.seek).not.toHaveBeenCalled();

    await vi.advanceTimersByTimeAsync(60);

    expect(provider.seek).toHaveBeenCalledTimes(1);
    expect(provider.seek).toHaveBeenCalledWith(1.6);
  });

  it('uses a direct precise seek during drag for nearby forward targets', () => {
    const manager = createManager();
    const provider = {
      currentTime: 1,
      seek: vi.fn(),
      fastSeek: vi.fn(),
      hasFrame: () => true,
      getCurrentFrame: () => ({ timestamp: 1_000_000 }),
      getPendingSeekTime: () => null,
      isDecodePending: () => false,
    };

    manager.syncPausedWebCodecsProvider(provider, 'clip:scrub', 1.18, true, true);

    expect(provider.seek).toHaveBeenCalledWith(1.18);
    expect(provider.fastSeek).not.toHaveBeenCalled();
  });

  it('uses scrubSeek during drag when the provider exposes an interactive scrub path', () => {
    const manager = createManager();
    const provider = {
      currentTime: 1,
      seek: vi.fn(),
      scrubSeek: vi.fn(),
      fastSeek: vi.fn(),
      hasFrame: () => true,
      getCurrentFrame: () => ({ timestamp: 1_000_000 }),
      getPendingSeekTime: () => null,
      isDecodePending: () => false,
    };

    manager.syncPausedWebCodecsProvider(provider, 'clip:scrub', 0.76, true, true);

    expect(provider.scrubSeek).toHaveBeenCalledWith(0.76);
    expect(provider.seek).not.toHaveBeenCalled();
    expect(provider.fastSeek).not.toHaveBeenCalled();
  });

  it('keeps dedicated scrub providers on scrubSeek even for larger drag jumps', () => {
    const manager = createManager();
    const provider = {
      currentTime: 30,
      seek: vi.fn(),
      scrubSeek: vi.fn(),
      fastSeek: vi.fn(),
      hasFrame: () => true,
      getCurrentFrame: () => ({ timestamp: 30_000_000 }),
      getPendingSeekTime: () => null,
      isDecodePending: () => false,
    };

    manager.syncPausedWebCodecsProvider(provider, 'clip:scrub', 34.4, true, true);

    expect(provider.scrubSeek).toHaveBeenCalledWith(34.4);
    expect(provider.seek).not.toHaveBeenCalled();
    expect(provider.fastSeek).not.toHaveBeenCalled();
  });

  it('retargets a busy interactive scrub when the drag has moved far enough and the throttle window passed', () => {
    const manager = createManager();
    const provider = {
      currentTime: 30,
      seek: vi.fn(),
      scrubSeek: vi.fn(),
      fastSeek: vi.fn(),
      hasFrame: () => true,
      getCurrentFrame: () => ({ timestamp: 30_000_000 }),
      getPendingSeekTime: () => 30,
      isDecodePending: () => true,
    };

    manager.wcSeeks.setLastPreciseSeekAt('clip:scrub', performance.now() - 120);

    manager.syncPausedWebCodecsProvider(provider, 'clip:scrub', 34.4, true, false);

    expect(provider.scrubSeek).toHaveBeenCalledWith(34.4);
    expect(provider.fastSeek).not.toHaveBeenCalled();
    expect(provider.seek).not.toHaveBeenCalled();
  });

  it('does not spam busy interactive scrub retargets before the throttle window elapses', () => {
    const manager = createManager();
    const provider = {
      currentTime: 30,
      seek: vi.fn(),
      scrubSeek: vi.fn(),
      fastSeek: vi.fn(),
      hasFrame: () => true,
      getCurrentFrame: () => ({ timestamp: 30_000_000 }),
      getPendingSeekTime: () => 30,
      isDecodePending: () => true,
    };

    const nowSpy = vi.spyOn(performance, 'now').mockReturnValue(1_000);
    try {
      manager.wcSeeks.setLastPreciseSeekAt('clip:scrub', 980);
      manager.syncPausedWebCodecsProvider(provider, 'clip:scrub', 34.4, true, false);
    } finally {
      nowSpy.mockRestore();
    }

    expect(provider.scrubSeek).not.toHaveBeenCalled();
    expect(provider.fastSeek).not.toHaveBeenCalled();
    expect(provider.seek).not.toHaveBeenCalled();
  });

  it('primes large paused teleports with a fast seek before the exact seek settles', () => {
    const manager = createManager();
    const provider = {
      currentTime: 1,
      seek: vi.fn(),
      scrubSeek: vi.fn(),
      fastSeek: vi.fn(),
      hasFrame: () => true,
      getCurrentFrame: () => ({ timestamp: 1_000_000 }),
      getPendingSeekTime: () => null,
      isDecodePending: () => false,
    };

    manager.syncPausedWebCodecsProvider(provider, 'clip:manual', 5, false, false);

    expect(provider.fastSeek).toHaveBeenCalledWith(5);
    expect(provider.seek).not.toHaveBeenCalled();
    expect(provider.scrubSeek).not.toHaveBeenCalled();
  });

  it('holds playback handoff while the scrub-stop frame is still pending', () => {
    const manager = createManager();
    const provider = {
      currentTime: 29.2,
      getPendingSeekTime: () => 30,
      isDecodePending: () => true,
      hasFrame: () => true,
      getCurrentFrame: () => ({ timestamp: 29_200_000 }),
    };

    scrubSettleState.begin('clip-1', 30, 500, 'scrub-stop');

    expect(
      manager.shouldHoldScrubReleaseIntoPlayback('clip-1', provider, 30)
    ).toBe(true);
    expect(scrubSettleState.isPending('clip-1')).toBe(true);
  });

  it('also holds playback handoff while a manual seek frame is still pending', () => {
    const manager = createManager();
    const provider = {
      currentTime: 119.2,
      getPendingSeekTime: () => 120,
      isDecodePending: () => true,
      hasFrame: () => true,
      getCurrentFrame: () => ({ timestamp: 119_200_000 }),
    };

    scrubSettleState.begin('clip-1', 120, 500, 'manual-seek');

    expect(
      manager.shouldHoldScrubReleaseIntoPlayback('clip-1', provider, 120)
    ).toBe(true);
    expect(scrubSettleState.isPending('clip-1')).toBe(true);
  });

  it('releases playback handoff once the exact scrub-stop frame is visible and decoded', () => {
    const manager = createManager();
    const provider = {
      currentTime: 30,
      getPendingSeekTime: () => 30,
      isDecodePending: () => false,
      hasFrame: () => true,
      getCurrentFrame: () => ({ timestamp: 30_000_000 }),
    };

    scrubSettleState.begin('clip-1', 30, 500, 'scrub-stop');

    expect(
      manager.shouldHoldScrubReleaseIntoPlayback('clip-1', provider, 30)
    ).toBe(false);
    expect(scrubSettleState.isPending('clip-1')).toBe(false);
  });

  it('keeps the fallback provider on fast seek only while a dedicated scrub provider warms up', () => {
    const manager = createManager();
    const provider = {
      currentTime: 1,
      seek: vi.fn(),
      fastSeek: vi.fn(),
      hasFrame: () => true,
      getCurrentFrame: () => ({ timestamp: 1_000_000 }),
      getPendingSeekTime: () => null,
      isDecodePending: () => false,
    };

    manager.syncPausedWebCodecsProvider(provider, 'clip:fallback', 1.18, true, false, false);

    expect(provider.seek).not.toHaveBeenCalled();
    expect(provider.fastSeek).toHaveBeenCalledWith(1.18);
  });

  it('routes full WebCodecs clips through dedicated WebCodecs sync while dragging', () => {
    const manager = createManager();
    const syncFullWebCodecs = vi.spyOn(manager, 'syncFullWebCodecs').mockImplementation(() => {});
    const throttledSeek = vi.spyOn(manager, 'throttledSeek').mockImplementation(() => {});

    const video = {
      currentTime: 0,
      paused: true,
      seeking: false,
      readyState: 4,
      played: { length: 1 },
      pause: vi.fn(),
    };

    manager.syncClipVideo({
      id: 'clip-1',
      trackId: 'track-v1',
      startTime: 0,
      inPoint: 0,
      outPoint: 10,
      duration: 10,
      reversed: false,
      source: {
        videoElement: video,
        webCodecsPlayer: {
          isFullMode: () => true,
        },
      },
    }, {
      isPlaying: false,
      isDraggingPlayhead: true,
      playbackSpeed: 1,
      now: 1000,
      playheadPosition: 1.5,
      hasKeyframes: () => false,
      getInterpolatedSpeed: () => 1,
      getSourceTimeForClip: () => 1.5,
    });

    expect(syncFullWebCodecs).toHaveBeenCalledTimes(1);
    expect(throttledSeek).not.toHaveBeenCalled();
  });

  it('routes reverse playback through WebCodecs sync while keeping the HTML fallback timed', () => {
    const manager = createManager();
    const syncFullWebCodecs = vi.spyOn(manager, 'syncFullWebCodecs').mockImplementation(() => {});
    const throttledSeek = vi.spyOn(manager, 'throttledSeek').mockImplementation(() => {});
    mockRenderHostMode('worker-presenting');

    const { clip, ctx } = createLazyVideoClip('clip-worker-reverse-route', {
      currentTime: 0,
      muted: false,
      paused: true,
      seeking: false,
      readyState: 4,
      played: { length: 1 } as TimeRanges,
      pause: vi.fn() as HTMLVideoElement['pause'],
      play: vi.fn(() => Promise.resolve()) as HTMLVideoElement['play'],
      playbackRate: 1,
    }, {
      runtimeSourceId: 'media:worker-reverse-route',
      runtimeSessionKey: 'interactive:clip-worker-reverse-route',
    });
    ctx.isPlaying = true;
    ctx.playbackSpeed = -1;

    manager.syncClipVideo(clip, ctx);

    expect(syncFullWebCodecs).toHaveBeenCalledTimes(1);
    expect(throttledSeek).toHaveBeenCalledTimes(1);
  });

  it('routes a negative source-map rate through the reverse WebCodecs path', () => {
    const manager = createManager();
    const syncFullWebCodecs = vi.spyOn(manager, 'syncFullWebCodecs').mockImplementation(() => {});
    mockRenderHostMode('worker-presenting');
    const { clip, ctx } = createLazyVideoClip('clip-worker-mapped-reverse', {
      currentTime: 7,
      muted: false,
      paused: true,
      seeking: false,
      readyState: 4,
      played: { length: 1 } as TimeRanges,
      pause: vi.fn() as HTMLVideoElement['pause'],
      play: vi.fn(() => Promise.resolve()) as HTMLVideoElement['play'],
      playbackRate: 1,
    }, {
      runtimeSourceId: 'media:worker-mapped-reverse',
      runtimeSessionKey: 'interactive:clip-worker-mapped-reverse',
    });
    clip.transitionSourceMap = {
      version: 1,
      segments: [{ kind: 'linear', compStart: 0, compEnd: 2, sourceStart: 10, sourceEnd: 4 }],
    };
    ctx.isPlaying = true;
    ctx.playbackSpeed = 1;
    ctx.playheadPosition = 1;

    manager.syncClipVideo(clip, ctx);

    expect(syncFullWebCodecs).toHaveBeenCalledTimes(1);
  });

  it('keeps reverse worker playback on HTML fallback when full WebCodecs preview is disabled', () => {
    flags.useFullWebCodecsPlayback = false;

    const manager = createManager();
    const syncFullWebCodecs = vi.spyOn(manager, 'syncFullWebCodecs').mockImplementation(() => {});
    mockRenderHostMode('worker-presenting');

    const { clip, ctx } = createLazyVideoClip('clip-worker-reverse-toggle-off', {
      currentTime: 1.5,
      muted: false,
      paused: true,
      seeking: false,
      readyState: 4,
      played: { length: 1 } as TimeRanges,
      pause: vi.fn() as HTMLVideoElement['pause'],
      play: vi.fn(() => Promise.resolve()) as HTMLVideoElement['play'],
      playbackRate: 1,
    }, {
      runtimeSourceId: 'media:worker-reverse-toggle-off',
      runtimeSessionKey: 'interactive:clip-worker-reverse-toggle-off',
    });
    ctx.isPlaying = true;
    ctx.playbackSpeed = -1;

    manager.syncClipVideo(clip, ctx);

    expect(syncFullWebCodecs).not.toHaveBeenCalled();
  });

  it('creates a transient reverse worker runtime binding for reloaded clips without runtime handles', () => {
    const manager = createManager();
    const syncFullWebCodecs = vi.spyOn(manager, 'syncFullWebCodecs').mockImplementation(() => {});
    mockRenderHostMode('worker-presenting');

    const { clip, ctx } = createLazyVideoClip('clip-worker-reverse-reloaded', {
      currentTime: 1.5,
      muted: false,
      paused: true,
      seeking: false,
      readyState: 4,
      played: { length: 1 } as TimeRanges,
      pause: vi.fn() as HTMLVideoElement['pause'],
      play: vi.fn(() => Promise.resolve()) as HTMLVideoElement['play'],
      playbackRate: 1,
    });
    const file = new File(['video'], 'clip-worker-reverse-reloaded.mp4', { type: 'video/mp4' });
    const mediaFile = {
      ...ctx.mediaFiles[0],
      id: clip.mediaFileId ?? clip.source?.mediaFileId ?? 'clip-worker-reverse-reloaded-media',
      file,
    };
    clip.file = file;
    ctx.mediaFiles = [mediaFile];
    ctx.mediaFileById = new Map([[mediaFile.id, mediaFile]]);
    ctx.isPlaying = true;
    ctx.playbackSpeed = -1;

    manager.syncClipVideo(clip, ctx);

    expect(syncFullWebCodecs).toHaveBeenCalledTimes(1);
    const routedClip = syncFullWebCodecs.mock.calls[0]?.[0] as TimelineClip | undefined;
    expect(routedClip?.source?.runtimeSourceId).toBe(`media:${mediaFile.id}`);
    expect(routedClip?.source?.runtimeSessionKey).toBe(`interactive:${clip.id}`);
  });

  it('uses HTML fallback layers after reload when full WebCodecs preview is disabled', () => {
    flags.useFullWebCodecsPlayback = false;
    mockRenderHostMode('worker-presenting');

    const { clip, ctx } = createLazyVideoClip('clip-worker-reverse-layer-source', {
      currentTime: 1.5,
      muted: false,
      paused: true,
      seeking: false,
      readyState: 4,
      played: { length: 1 } as TimeRanges,
      pause: vi.fn() as HTMLVideoElement['pause'],
      play: vi.fn(() => Promise.resolve()) as HTMLVideoElement['play'],
      playbackRate: 1,
    });
    const file = new File(['video'], 'clip-worker-reverse-layer-source.mp4', { type: 'video/mp4' });
    const mediaFile = {
      ...ctx.mediaFiles[0],
      id: clip.mediaFileId ?? clip.source?.mediaFileId ?? 'clip-worker-reverse-layer-source-media',
      file,
    };
    clip.file = file;
    ctx.mediaFiles = [mediaFile];
    ctx.mediaFileById = new Map([[mediaFile.id, mediaFile]]);
    ctx.isPlaying = true;
    ctx.playbackSpeed = -1;

    const result = resolveLayerBuilderVideoSource({
      clip,
      ctx,
      targetTime: 1.5,
      allowSharedPreviewSession: true,
    });

    expect(result?.source.runtimeSourceId).toBeUndefined();
    expect(result?.source.runtimeSessionKey).toBeUndefined();
    expect(result?.source.forceRuntimeFramePreview).toBeUndefined();
    expect(result?.source.videoElement).toBeTruthy();
  });

  it('keeps the attached provider available without forcing runtime frames when full WebCodecs preview is disabled', () => {
    flags.useFullWebCodecsPlayback = false;
    mockRenderHostMode('worker-presenting');

    const provider = {
      currentTime: 1.5,
      getCurrentFrame: vi.fn(() => ({})),
      hasFrame: vi.fn(() => true),
      isFullMode: vi.fn(() => true),
      pause: vi.fn(),
      seek: vi.fn(),
    };
    const { clip, ctx } = createLazyVideoClip('clip-worker-reverse-shared-guard', {
      currentTime: 1.5,
      muted: false,
      paused: true,
      seeking: false,
      readyState: 4,
      played: { length: 1 } as TimeRanges,
      pause: vi.fn() as HTMLVideoElement['pause'],
      play: vi.fn(() => Promise.resolve()) as HTMLVideoElement['play'],
      playbackRate: 1,
    }, {
      runtimeSourceId: 'media:worker-reverse-shared-guard',
      runtimeSessionKey: 'interactive:clip-worker-reverse-shared-guard',
      webCodecsPlayer: provider,
    });
    ctx.isPlaying = true;
    ctx.playbackSpeed = -1;

    const result = resolveLayerBuilderVideoSource({
      clip,
      ctx,
      targetTime: 1.5,
      allowSharedPreviewSession: true,
    });

    expect(result?.source.runtimeSourceId).toBe('media:worker-reverse-shared-guard');
    expect(result?.source.runtimeSessionKey).toBe(
      'interactive-track:track-v1:media:worker-reverse-shared-guard'
    );
    expect(result?.source.webCodecsPlayer).toBe(provider);
    expect(result?.source.forceRuntimeFramePreview).toBeUndefined();
    expect(result?.source.videoElement).toBeTruthy();
  });

  it('forces TurboRes frames during scrubbing even when the global WebCodecs preview flag is disabled', () => {
    flags.useFullWebCodecsPlayback = false;

    const provider = {
      backend: 'turbores' as const,
      currentTime: 1.5,
      getCurrentFrame: vi.fn(() => ({})),
      hasFrame: vi.fn(() => true),
      isFullMode: vi.fn(() => true),
      pause: vi.fn(),
      seek: vi.fn(),
    };
    const { clip, ctx } = createLazyVideoClip('clip-turbores-preview', {
      currentTime: 1.5,
      muted: false,
      paused: true,
      seeking: false,
      readyState: 4,
      played: { length: 1 } as TimeRanges,
      pause: vi.fn() as HTMLVideoElement['pause'],
      play: vi.fn(() => Promise.resolve()) as HTMLVideoElement['play'],
      playbackRate: 1,
    }, {
      runtimeSourceId: 'media:turbores-preview',
      runtimeSessionKey: 'interactive:clip-turbores-preview',
      webCodecsPlayer: provider,
    });
    ctx.isDraggingPlayhead = true;

    const result = resolveLayerBuilderVideoSource({
      clip,
      ctx,
      targetTime: 1.5,
      allowSharedPreviewSession: true,
    });

    expect(result?.source.webCodecsPlayer).toBe(provider);
    expect(result?.source.forceRuntimeFramePreview).toBe(true);
  });

  it('does not route normal forward playback through worker WebCodecs before a provider is attached', () => {
    const manager = createManager();
    const syncFullWebCodecs = vi.spyOn(manager, 'syncFullWebCodecs').mockImplementation(() => {});

    const { clip, ctx, video } = createLazyVideoClip('clip-worker-forward-route', {
      currentTime: 1.5,
      muted: false,
      paused: true,
      seeking: false,
      readyState: 4,
      played: { length: 1 } as TimeRanges,
      pause: vi.fn() as HTMLVideoElement['pause'],
      play: vi.fn(() => Promise.resolve()) as HTMLVideoElement['play'],
      playbackRate: 1,
    }, {
      runtimeSourceId: 'media:worker-forward-route',
      runtimeSessionKey: 'interactive:clip-worker-forward-route',
    });
    ctx.isPlaying = true;
    ctx.playbackSpeed = 1;

    manager.syncClipVideo(clip, ctx);

    expect(syncFullWebCodecs).not.toHaveBeenCalled();
    expect(video.play).toHaveBeenCalled();
  });

  it('lets a free-run video loop on its own clock while the timeline is paused', () => {
    const manager = createManager();
    const syncFullWebCodecs = vi.spyOn(manager, 'syncFullWebCodecs');
    const { clip, ctx, video } = createLazyVideoClip('clip-free-run', {
      currentTime: 4.25,
      loop: false,
      muted: false,
      paused: true,
      play: vi.fn(() => Promise.resolve()) as HTMLVideoElement['play'],
      playsInline: false,
      readyState: 4,
      videoHeight: 1080,
      videoWidth: 1920,
    });
    clip.freeRun = true;

    manager.syncClipVideo(clip, ctx);

    expect(video.play).toHaveBeenCalledTimes(1);
    expect(video.currentTime).toBe(4.25);
    expect(video.loop).toBe(true);
    expect(video.muted).toBe(true);
    expect(video.playsInline).toBe(true);
    expect(syncFullWebCodecs).not.toHaveBeenCalled();

    const layerSource = resolveLayerBuilderVideoSource({
      clip,
      ctx,
      targetTime: 9,
      allowSharedPreviewSession: true,
    });
    expect(layerSource?.source.videoElement).toBe(video);
    expect(layerSource?.source.mediaTime).toBeUndefined();
  });

  it('hydrates the HTML source required by free run in worker GPU mode', () => {
    mockRenderHostMode('worker-gpu-only');
    const { clip, ctx, video } = createLazyVideoClip(
      'clip-worker-free-run',
      { paused: true, play: vi.fn(() => Promise.resolve()) },
      {},
      { freeRun: true },
    );

    const layerSource = resolveLayerBuilderVideoSource({
      clip,
      ctx,
      targetTime: 7,
      allowSharedPreviewSession: true,
    });

    expect(layerSource?.source.videoElement).toBe(video);
    expect(layerSource?.source.mediaTime).toBeUndefined();
  });

  it('suppresses live HTML video playback in worker GPU-only mode', () => {
    const manager = createManager();

    const { clip, ctx, video } = createLazyVideoClip('clip-worker-gpu-html-suppressed', {
      currentTime: 1.5,
      muted: false,
      paused: false,
      seeking: false,
      readyState: 4,
      played: { length: 1 } as TimeRanges,
      pause: vi.fn() as HTMLVideoElement['pause'],
      play: vi.fn(() => Promise.resolve()) as HTMLVideoElement['play'],
      playbackRate: 1,
    });
    mockRenderHostMode('worker-gpu-only');
    ctx.isPlaying = true;
    ctx.playbackSpeed = 1;

    manager.syncClipVideo(clip, ctx);

    expect(video.muted).toBe(true);
    expect(video.pause).toHaveBeenCalled();
    expect(video.play).not.toHaveBeenCalled();
  });

  it('resolves worker GPU-only video layers from File metadata without carrying HTMLVideo', () => {
    const { clip, ctx } = createLazyVideoClip('clip-worker-gpu-file-source', {
      currentTime: 1.5,
      muted: false,
      paused: true,
      seeking: false,
      readyState: 4,
      played: { length: 1 } as TimeRanges,
      pause: vi.fn() as HTMLVideoElement['pause'],
      play: vi.fn(() => Promise.resolve()) as HTMLVideoElement['play'],
      playbackRate: 1,
    }, {
      runtimeSourceId: 'media:worker-gpu-file-source',
      runtimeSessionKey: 'interactive:clip-worker-gpu-file-source',
    });
    const file = new File(['video-frame-source'], 'clip-worker-gpu-file-source.mp4', { type: 'video/mp4' });
    const mediaFile = {
      ...ctx.mediaFiles[0],
      id: clip.mediaFileId ?? clip.source?.mediaFileId ?? 'clip-worker-gpu-file-source-media',
      file,
      width: 1920,
      height: 1080,
    };
    ctx.mediaFiles = [mediaFile];
    ctx.mediaFileById = new Map([[mediaFile.id, mediaFile]]);
    mockRenderHostMode('worker-gpu-only');

    expect(hasLayerBuilderRenderableVideoSource(clip.source, clip, mediaFile)).toBe(true);

    const result = resolveLayerBuilderVideoSource({
      clip,
      ctx,
      targetTime: 1.5,
      allowSharedPreviewSession: true,
      workerGpuMediaFile: mediaFile,
    });

    expect(result?.source.file).toBe(file);
    expect(result?.source.mediaFileId).toBe(mediaFile.id);
    expect(result?.source.runtimeSourceId).toBe('media:worker-gpu-file-source');
    expect(result?.source.runtimeSessionKey).toBe('interactive:clip-worker-gpu-file-source');
    expect(result?.source.videoElement).toBeUndefined();
    expect(result?.source.mediaTime).toBe(1.5);
    expect(result?.intrinsicSize).toEqual({ width: 1920, height: 1080 });
  });

  it('does not fall back to HTMLVideo when worker GPU-only video files are unavailable', () => {
    const { clip, ctx } = createLazyVideoClip('clip-worker-gpu-no-html-fallback', {
      currentTime: 1.5,
      muted: false,
      paused: true,
      seeking: false,
      readyState: 4,
      played: { length: 1 } as TimeRanges,
      pause: vi.fn() as HTMLVideoElement['pause'],
      play: vi.fn(() => Promise.resolve()) as HTMLVideoElement['play'],
      playbackRate: 1,
    }, {
      runtimeSourceId: 'media:worker-gpu-no-html-fallback',
      runtimeSessionKey: 'interactive:clip-worker-gpu-no-html-fallback',
    });
    const mediaFile = ctx.mediaFiles[0];
    mockRenderHostMode('worker-gpu-only');

    expect(hasLayerBuilderRenderableVideoSource(clip.source, clip, mediaFile)).toBe(false);

    const result = resolveLayerBuilderVideoSource({
      clip,
      ctx,
      targetTime: 1.5,
      allowSharedPreviewSession: true,
      workerGpuMediaFile: mediaFile,
    });

    expect(result).toBeNull();
  });

  it('routes full WebCodecs clips through HTML sync logic when preview WebCodecs is disabled', () => {
    flags.useFullWebCodecsPlayback = false;

    const manager = createManager();
    const syncFullWebCodecs = vi.spyOn(manager, 'syncFullWebCodecs');
    const throttledSeek = vi.spyOn(manager, 'throttledSeek').mockImplementation(() => {});

    const { clip, ctx } = createLazyVideoClip('clip-2', {
      currentTime: 0,
      paused: true,
      seeking: false,
      readyState: 4,
      played: { length: 1 } as TimeRanges,
      pause: vi.fn() as HTMLVideoElement['pause'],
      playbackRate: 1,
    }, {
      webCodecsPlayer: {
        isFullMode: () => true,
      },
    });
    ctx.isDraggingPlayhead = true;

    manager.syncClipVideo(clip, ctx);

    expect(syncFullWebCodecs).not.toHaveBeenCalled();
    expect(throttledSeek).toHaveBeenCalled();
  });

  it('uses HTML playbackRate instead of seek-loop sync for positive timeline fast playback', () => {
    flags.useFullWebCodecsPlayback = false;

    const manager = createManager();
    const throttledSeek = vi.spyOn(manager, 'throttledSeek').mockImplementation(() => {});

    const { clip, ctx, video } = createLazyVideoClip('clip-fast-forward', {
      currentTime: 1.5,
      paused: true,
      seeking: false,
      readyState: 4,
      played: { length: 1 } as TimeRanges,
      pause: vi.fn() as HTMLVideoElement['pause'],
      play: vi.fn(() => Promise.resolve()) as HTMLVideoElement['play'],
      playbackRate: 1,
      preservesPitch: true,
    });
    ctx.isPlaying = true;
    ctx.playbackSpeed = 2;

    manager.syncClipVideo(clip, ctx);

    expect(video.playbackRate).toBe(2);
    expect(video.play).toHaveBeenCalled();
    expect(throttledSeek).not.toHaveBeenCalled();
  });

  it('does not snap the timeline backward when pausing HTML playback with a lagging video element', () => {
    flags.useFullWebCodecsPlayback = false;

    const manager = createManager();
    mockRenderHostMode('main');
    const previousPlayheadPosition = useTimelineStore.getState().playheadPosition;
    const { clip, ctx, video } = createLazyVideoClip('clip-stop-lag', {
      currentTime: 1.5,
      muted: false,
      paused: false,
      seeking: false,
      readyState: 4,
      duration: 10,
      played: { length: 1 } as TimeRanges,
      pause: vi.fn() as HTMLVideoElement['pause'],
      play: vi.fn(() => Promise.resolve()) as HTMLVideoElement['play'],
      playbackRate: 1,
      src: 'blob:clip-stop-lag',
    });

    try {
      ctx.isPlaying = true;
      ctx.playheadPosition = 1.5;
      ctx.getSourceTimeForClip = () => 1.5;
      manager.syncClipVideo(clip, ctx);
      testEngine.markVideoFramePresented.mockClear();
      testEngine.captureVideoFrameAtTime.mockClear();
      testEngine.ensureVideoFrameCached.mockClear();

      useTimelineStore.setState({ playheadPosition: 2 });
      const pausedCtx = {
        ...ctx,
        isPlaying: false,
        playheadPosition: 2,
        getSourceTimeForClip: () => 2,
      } as FrameContext;
      video.currentTime = 1.7;

      manager.syncClipVideo(clip, pausedCtx);

      expect(useTimelineStore.getState().playheadPosition).toBe(2);
      expect(video.currentTime).toBe(htmlVideoFrameSeekTime(video, 2));
      expect(testEngine.markVideoFramePresented).not.toHaveBeenCalledWith(video, 1.7, clip.id);
      expect(testEngine.captureVideoFrameAtTime).not.toHaveBeenCalledWith(video, 1.7, clip.id);
      expect(testEngine.ensureVideoFrameCached).not.toHaveBeenCalled();
      expect(testEngine.requestNewFrameRender).toHaveBeenCalled();
    } finally {
      useTimelineStore.setState({ playheadPosition: previousPlayheadPosition });
    }
  });

  it('keeps the playhead after a pause and seeks a stop frame one frame behind it onto the playhead frame', () => {
    flags.useFullWebCodecsPlayback = false;

    const manager = createManager();
    mockRenderHostMode('main');
    const previousPlayheadPosition = useTimelineStore.getState().playheadPosition;
    const { clip, ctx, video } = createLazyVideoClip('clip-stop-near', {
      currentTime: 1.5,
      paused: false,
      seeking: false,
      readyState: 4,
      duration: 10,
      played: { length: 1 } as TimeRanges,
      pause: vi.fn() as HTMLVideoElement['pause'],
      play: vi.fn(() => Promise.resolve()) as HTMLVideoElement['play'],
      playbackRate: 1,
      src: 'blob:clip-stop-near',
    });
    ctx.mediaFileById.get('clip-stop-near-media')!.fps = 30;

    try {
      useTimelineStore.setState({ playheadPosition: 1.5 });
      ctx.isPlaying = true;
      ctx.playheadPosition = 1.5;
      ctx.getSourceTimeForClip = () => 1.5;
      manager.syncClipVideo(clip, ctx);

      // The element froze 30 ms behind the wall-clock playhead: frame 44, while the playhead shows frame 45.
      const pausedCtx = { ...ctx, isPlaying: false } as FrameContext;
      video.currentTime = 1.47;
      manager.syncClipVideo(clip, pausedCtx);

      // The paused state does not change under its reader: the playhead stays, the video follows it.
      expect(useTimelineStore.getState().playheadPosition).toBe(1.5);
      expect(video.currentTime).toBe(htmlVideoFrameSeekTime(video, 1.5));
      expect(testEngine.markVideoFramePresented).not.toHaveBeenCalledWith(video, 1.47, clip.id);
    } finally {
      useTimelineStore.setState({ playheadPosition: previousPlayheadPosition });
    }
  });

  it('seeks a stop frame onto the playhead frame even when its clock already lies in that frame', () => {
    flags.useFullWebCodecsPlayback = false;

    const manager = createManager();
    mockRenderHostMode('main');
    const previousPlayheadPosition = useTimelineStore.getState().playheadPosition;
    const { clip, ctx, video } = createLazyVideoClip('clip-stop-same', {
      currentTime: 1.5,
      paused: false,
      seeking: false,
      readyState: 4,
      duration: 10,
      played: { length: 1 } as TimeRanges,
      pause: vi.fn() as HTMLVideoElement['pause'],
      play: vi.fn(() => Promise.resolve()) as HTMLVideoElement['play'],
      playbackRate: 1,
      src: 'blob:clip-stop-same',
    });
    ctx.mediaFileById.get('clip-stop-same-media')!.fps = 30;

    try {
      useTimelineStore.setState({ playheadPosition: 1.52 });
      ctx.isPlaying = true;
      ctx.playheadPosition = 1.5;
      ctx.getSourceTimeForClip = () => 1.5;
      manager.syncClipVideo(clip, ctx);

      // Playhead 1.52 and the element clock 1.51 both lie in frame 45, but a paused element may still
      // show frame 44 or 46 after playback (seen in Chrome): only a frame-exact seek proves frame 45.
      const pausedCtx = { ...ctx, isPlaying: false, playheadPosition: 1.52, getSourceTimeForClip: () => 1.52 } as FrameContext;
      video.currentTime = 1.51;
      manager.syncClipVideo(clip, pausedCtx);

      expect(video.currentTime).toBe(htmlVideoFrameSeekTime(video, 1.52));
      expect(useTimelineStore.getState().playheadPosition).toBe(1.52);
      expect(testEngine.markVideoFramePresented).not.toHaveBeenCalledWith(video, 1.51, clip.id);
    } finally {
      useTimelineStore.setState({ playheadPosition: previousPlayheadPosition });
    }
  });

  it('keeps a stopped element that already sits at the playhead frame seek position', () => {
    flags.useFullWebCodecsPlayback = false;

    const manager = createManager();
    mockRenderHostMode('main');
    const previousPlayheadPosition = useTimelineStore.getState().playheadPosition;
    const { clip, ctx, video } = createLazyVideoClip('clip-stop-exact', {
      currentTime: 1.5,
      paused: false,
      seeking: false,
      readyState: 4,
      duration: 10,
      played: { length: 1 } as TimeRanges,
      pause: vi.fn() as HTMLVideoElement['pause'],
      play: vi.fn(() => Promise.resolve()) as HTMLVideoElement['play'],
      playbackRate: 1,
      src: 'blob:clip-stop-exact',
    });
    ctx.mediaFileById.get('clip-stop-exact-media')!.fps = 30;

    try {
      useTimelineStore.setState({ playheadPosition: 1.5 });
      ctx.isPlaying = true;
      ctx.playheadPosition = 1.5;
      ctx.getSourceTimeForClip = () => 1.5;
      manager.syncClipVideo(clip, ctx);

      const pausedCtx = { ...ctx, isPlaying: false } as FrameContext;
      const seekPosition = htmlVideoFrameSeekTime(video, 1.5);
      video.currentTime = seekPosition;
      manager.syncClipVideo(clip, pausedCtx);

      expect(video.currentTime).toBe(seekPosition);
      expect(testEngine.markVideoFramePresented).toHaveBeenCalledWith(video, seekPosition, clip.id);
    } finally {
      useTimelineStore.setState({ playheadPosition: previousPlayheadPosition });
    }
  });

  it('keeps the stop position when the video element ran past the playhead', () => {
    flags.useFullWebCodecsPlayback = false;

    const manager = createManager();
    mockRenderHostMode('main');
    const previousPlayheadPosition = useTimelineStore.getState().playheadPosition;
    const { clip, ctx, video } = createLazyVideoClip('clip-stop-overshoot', {
      currentTime: 1.5,
      paused: false,
      seeking: false,
      readyState: 4,
      duration: 10,
      played: { length: 1 } as TimeRanges,
      pause: vi.fn() as HTMLVideoElement['pause'],
      play: vi.fn(() => Promise.resolve()) as HTMLVideoElement['play'],
      playbackRate: 1,
      src: 'blob:clip-stop-overshoot',
    });

    try {
      ctx.isPlaying = true;
      ctx.playheadPosition = 1.5;
      ctx.getSourceTimeForClip = () => 1.5;
      manager.syncClipVideo(clip, ctx);
      testEngine.markVideoFramePresented.mockClear();

      // A slow 4K frame let the element keep playing ~250 ms past the stop.
      useTimelineStore.setState({ playheadPosition: 2 });
      const pausedCtx = {
        ...ctx,
        isPlaying: false,
        playheadPosition: 2,
        getSourceTimeForClip: () => 2,
      } as FrameContext;
      video.currentTime = 2.25;

      manager.syncClipVideo(clip, pausedCtx);

      expect(useTimelineStore.getState().playheadPosition).toBe(2);
      expect(video.currentTime).toBe(htmlVideoFrameSeekTime(video, 2));
      expect(testEngine.markVideoFramePresented).not.toHaveBeenCalledWith(video, 2.25, clip.id);
    } finally {
      useTimelineStore.setState({ playheadPosition: previousPlayheadPosition });
    }
  });

  it('pauses playing timeline videos synchronously when the timeline pauses', () => {
    flags.useFullWebCodecsPlayback = false;

    createManager();
    const previousState = useTimelineStore.getState();
    const pause = vi.fn(function (this: HTMLVideoElement) {
      setVideoState(this, { paused: true });
    });
    const { clip, video } = createLazyVideoClip('clip-stop-sync', {
      currentTime: 1.5,
      paused: false,
      readyState: 4,
      duration: 10,
      pause,
      src: 'blob:clip-stop-sync',
    });

    try {
      useTimelineStore.setState({ clips: [clip], isPlaying: true, playheadPosition: 1.5 });
      useTimelineStore.getState().pause();

      expect(pause).toHaveBeenCalledTimes(1);
      expect(video.currentTime).toBe(1.5);
      expect(useTimelineStore.getState().playheadPosition).toBe(1.5);
    } finally {
      useTimelineStore.setState({
        clips: previousState.clips,
        isPlaying: false,
        playheadPosition: previousState.playheadPosition,
      });
    }
  });

  it('captures the running Android HTML frame before pausing its decoder surface', () => {
    flags.useFullWebCodecsPlayback = false;
    const originalNavigator = globalThis.navigator;
    Object.defineProperty(globalThis, 'navigator', {
      configurable: true,
      value: { userAgent: 'Mozilla/5.0 (Linux; Android 16; Pixel 10 Pro) Mobile' },
    });
    testEngine.captureVideoFrameAtTime.mockReturnValue(true);

    const manager = createManager();
    mockRenderHostMode('main');
    const { clip, ctx, video } = createLazyVideoClip('clip-android-stop', {
      currentTime: 1.5,
      paused: false,
      seeking: false,
      readyState: 4,
      duration: 10,
      played: { length: 1 } as TimeRanges,
      pause: vi.fn() as HTMLVideoElement['pause'],
      play: vi.fn(() => Promise.resolve()) as HTMLVideoElement['play'],
      playbackRate: 1,
      src: 'blob:clip-android-stop',
    });

    try {
      ctx.isPlaying = true;
      ctx.getSourceTimeForClip = () => 1.5;
      manager.syncClipVideo(clip, ctx);
      testEngine.captureVideoFrameAtTime.mockClear();

      manager.syncClipVideo(clip, { ...ctx, isPlaying: false } as FrameContext);

      expect(testEngine.captureVideoFrameAtTime).toHaveBeenCalledWith(video, 1.5, clip.id);
      expect(vi.mocked(video.pause)).toHaveBeenCalled();
      expect(testEngine.captureVideoFrameAtTime.mock.invocationCallOrder[0])
        .toBeLessThan(vi.mocked(video.pause).mock.invocationCallOrder[0]);
    } finally {
      Object.defineProperty(globalThis, 'navigator', {
        configurable: true,
        value: originalNavigator,
      });
    }
  });

  it('mutes HTML video source audio even when no linked audio clip exists', () => {
    flags.useFullWebCodecsPlayback = false;

    const manager = createManager();
    vi.spyOn(manager, 'throttledSeek').mockImplementation(() => {});

    const { clip, ctx, video } = createLazyVideoClip('clip-muted-source', {
      currentTime: 1.5,
      muted: false,
      paused: true,
      seeking: false,
      readyState: 4,
      played: { length: 1 } as TimeRanges,
      pause: vi.fn() as HTMLVideoElement['pause'],
      playbackRate: 1,
    });
    ctx.isDraggingPlayhead = true;

    manager.syncClipVideo(clip, ctx);

    expect(video.muted).toBe(true);
  });

  it('pre-captures paused HTML frames with the active clip id as owner outside active scrub', () => {
    flags.useFullWebCodecsPlayback = false;

    const manager = createManager();
    const ensureVideoFrameCached = testEngine.ensureVideoFrameCached;

    const { clip, ctx, video } = createLazyVideoClip('clip-owner', {
      currentTime: 1.5,
      currentSrc: '',
      paused: true,
      seeking: false,
      src: '',
      readyState: 4,
      played: { length: 1 } as TimeRanges,
      pause: vi.fn() as HTMLVideoElement['pause'],
      playbackRate: 1,
    });
    ctx.isDraggingPlayhead = false;

    manager.syncClipVideo(clip, ctx);

    expect(ensureVideoFrameCached).toHaveBeenCalledWith(video, 'clip-owner');
  });

  it('does not pre-capture every warm HTML frame during active scrub', () => {
    flags.useFullWebCodecsPlayback = false;

    const manager = createManager();
    const ensureVideoFrameCached = testEngine.ensureVideoFrameCached;

    const { clip, ctx } = createLazyVideoClip('clip-owner', {
      currentTime: 1.5,
      paused: true,
      seeking: false,
      readyState: 4,
      played: { length: 1 } as TimeRanges,
      pause: vi.fn() as HTMLVideoElement['pause'],
      playbackRate: 1,
    });
    ctx.isDraggingPlayhead = true;

    manager.syncClipVideo(clip, ctx);

    expect(ensureVideoFrameCached).not.toHaveBeenCalled();
  });

  it('force-decodes a cold clip with createImageBitmap when first scrubbed onto', () => {
    flags.useFullWebCodecsPlayback = false;

    const manager = createManager();
    const { clip, ctx, video } = createLazyVideoClip('clip-cold', {
      currentTime: 1.5,
      src: 'blob:cold-clip',
      paused: true,
      seeking: false,
      readyState: 4,
      played: { length: 0 },
      pause: vi.fn(),
      play: vi.fn(() => Promise.resolve()),
      playbackRate: 1,
      addEventListener: vi.fn(),
    });
    ctx.isDraggingPlayhead = true;

    manager.syncClipVideo(clip, ctx);
    expect(testEngine.preCacheVideoFrame).toHaveBeenCalledWith(video, 'clip-cold');

    testEngine.preCacheVideoFrame.mockClear();
    const { clip: warmClip, ctx: warmCtx } = createLazyVideoClip('clip-warm', {
      currentTime: 1.5,
      src: 'blob:warm-clip',
      paused: true,
      seeking: false,
      readyState: 4,
      played: { length: 1 },
      pause: vi.fn(),
      play: vi.fn(() => Promise.resolve()),
      playbackRate: 1,
      addEventListener: vi.fn(),
    });
    warmCtx.isDraggingPlayhead = true;
    manager.syncClipVideo(warmClip, warmCtx);
    expect(testEngine.preCacheVideoFrame).not.toHaveBeenCalled();
  });

  it('recovers low-readystate scrub frames without playing the video element', () => {
    flags.useFullWebCodecsPlayback = false;

    const manager = createManager();
    const { clip, ctx, video } = createLazyVideoClip('clip-low-ready-scrub', {
      currentTime: 1.5,
      src: 'blob:low-ready-scrub',
      paused: true,
      seeking: false,
      readyState: 1,
      played: { length: 1 },
      pause: vi.fn(),
      play: vi.fn(() => Promise.resolve()),
      playbackRate: 1,
      addEventListener: vi.fn(),
    });
    ctx.isDraggingPlayhead = true;

    manager.syncClipVideo(clip, ctx);

    expect(testEngine.preCacheVideoFrame).toHaveBeenCalledWith(video, 'clip-low-ready-scrub');
    expect(video.play).not.toHaveBeenCalled();
  });

  it('rate-limits drag precise seeks when fastSeek is unavailable', () => {
    const manager = createManager();

    let currentTime = 0;
    const assignedSeekTimes: number[] = [];
    const video = {
      duration: 10,
      seeking: false,
      addEventListener: vi.fn(),
    };

    Object.defineProperty(video, 'currentTime', {
      configurable: true,
      get: () => currentTime,
      set: (value: number) => {
        assignedSeekTimes.push(value);
        currentTime = value;
      },
    });

    manager.throttledSeek('clip-html', video, 1.5, {
      isDraggingPlayhead: true,
      now: 1000,
    });

    manager.throttledSeek('clip-html', video, 2.0, {
      isDraggingPlayhead: true,
      now: 1040,
    });

    expect(assignedSeekTimes).toEqual([htmlVideoFrameSeekTime(video, 1.5)]);
  });

  it('allows no-fastSeek drag precise seeks after the interactive cadence window', () => {
    const manager = createManager();

    let currentTime = 0;
    const assignedSeekTimes: number[] = [];
    const video = {
      duration: 10,
      seeking: false,
      addEventListener: vi.fn(),
    };

    Object.defineProperty(video, 'currentTime', {
      configurable: true,
      get: () => currentTime,
      set: (value: number) => {
        assignedSeekTimes.push(value);
        currentTime = value;
      },
    });

    manager.throttledSeek('clip-html', video, 1.5, {
      isDraggingPlayhead: true,
      now: 1000,
    });

    manager.throttledSeek('clip-html', video, 2.0, {
      isDraggingPlayhead: true,
      now: 1040,
    });

    manager.throttledSeek('clip-html', video, 2.5, {
      isDraggingPlayhead: true,
      now: 1070,
    });

    expect(assignedSeekTimes).toEqual([1.5, 2.5].map(time => htmlVideoFrameSeekTime(video, time)));
  });

  it('preloads the paused jump neighborhood after a large paused seek', () => {
    flags.useFullWebCodecsPlayback = false;

    const manager = createManager();
    const startTargetedWarmup = vi
      .spyOn(manager, 'startTargetedWarmup')
      .mockImplementation(() => {});

    const { clip, ctx, video } = createLazyVideoClip('clip-jump', {
      currentTime: 0,
      readyState: 4,
      seeking: false,
      preload: 'metadata',
      src: 'file:///jump.mp4',
      currentSrc: 'file:///jump.mp4',
    });
    ctx.playheadPosition = 5;
    ctx.clips = [clip];
    ctx.clipsAtTime = [clip];
    ctx.getSourceTimeForClip = () => 5;

    manager.preloadPausedJumpNeighborhood(ctx);

    expect(startTargetedWarmup).toHaveBeenCalledWith('clip-jump', video, 5, {
      proactive: true,
      requestRender: true,
    });
  });

  it('does not start paused preload while an HTML clip is completing playback stop', () => {
    flags.useFullWebCodecsPlayback = false;

    const manager = createManager();
    const { clip, ctx, video } = createLazyVideoClip('clip-stop-preload', {
      currentTime: 4.8,
      muted: false,
      paused: false,
      seeking: false,
      readyState: 4,
      duration: 10,
      played: { length: 1 } as TimeRanges,
      pause: vi.fn() as HTMLVideoElement['pause'],
      play: vi.fn(() => Promise.resolve()) as HTMLVideoElement['play'],
      playbackRate: 1,
      preload: 'metadata',
      src: 'blob:clip-stop-preload',
      currentSrc: 'blob:clip-stop-preload',
    });

    ctx.isPlaying = true;
    ctx.playheadPosition = 4.8;
    ctx.getSourceTimeForClip = () => 4.8;
    manager.syncClipVideo(clip, ctx);

    const startTargetedWarmup = vi
      .spyOn(manager, 'startTargetedWarmup')
      .mockImplementation(() => {});
    const pausedCtx = {
      ...ctx,
      isPlaying: false,
      playheadPosition: 5,
      clips: [clip],
      clipsAtTime: [clip],
      getSourceTimeForClip: () => 5,
    } as FrameContext;

    manager.preloadPausedJumpNeighborhood(pausedCtx);

    expect(startTargetedWarmup).not.toHaveBeenCalled();
    expect(video.play).toHaveBeenCalledTimes(0);
  });

  it('does not start paused preload while playback-stop settle is pending', () => {
    flags.useFullWebCodecsPlayback = false;

    const manager = createManager();
    const startTargetedWarmup = vi
      .spyOn(manager, 'startTargetedWarmup')
      .mockImplementation(() => {});

    const { clip, ctx, video } = createLazyVideoClip('clip-stop-settle-preload', {
      currentTime: 4.8,
      readyState: 4,
      seeking: false,
      preload: 'metadata',
      src: 'blob:clip-stop-settle-preload',
      currentSrc: 'blob:clip-stop-settle-preload',
    });
    ctx.playheadPosition = 5;
    ctx.clips = [clip];
    ctx.clipsAtTime = [clip];
    ctx.getSourceTimeForClip = () => 5;
    scrubSettleState.begin(clip.id, 5, 500, 'playback-stop');

    manager.preloadPausedJumpNeighborhood(ctx);

    expect(startTargetedWarmup).not.toHaveBeenCalled();
    expect(video.currentTime).toBe(4.8);
  });

  it('does not spam paused jump preload for the same paused target', () => {
    flags.useFullWebCodecsPlayback = false;

    const manager = createManager();
    const startTargetedWarmup = vi
      .spyOn(manager, 'startTargetedWarmup')
      .mockImplementation(() => {});

    const { clip, ctx } = createLazyVideoClip('clip-jump', {
      currentTime: 0,
      readyState: 4,
      seeking: false,
      preload: 'metadata',
      src: 'file:///jump.mp4',
      currentSrc: 'file:///jump.mp4',
    });
    ctx.playheadPosition = 5;
    ctx.clips = [clip];
    ctx.clipsAtTime = [clip];
    ctx.getSourceTimeForClip = () => 5;

    manager.preloadPausedJumpNeighborhood(ctx);
    manager.preloadPausedJumpNeighborhood(ctx);

    expect(startTargetedWarmup).toHaveBeenCalledTimes(1);
  });

  it('does not start play-based upcoming HTML warmups during interactive scrub', () => {
    flags.useFullWebCodecsPlayback = false;

    const manager = createManager();
    const startTargetedWarmup = vi
      .spyOn(manager, 'startTargetedWarmup')
      .mockImplementation(() => {});
    const { clip, ctx, video } = createLazyVideoClip('clip-upcoming-scrub', {
      currentTime: 0,
      src: 'blob:clip-upcoming-scrub',
      currentSrc: 'blob:clip-upcoming-scrub',
      readyState: 1,
      seeking: false,
      paused: true,
      play: vi.fn(() => Promise.resolve()),
      pause: vi.fn(),
      preload: 'metadata',
    });
    clip.startTime = 1.8;
    clip.duration = 10;
    clip.inPoint = 0;
    clip.outPoint = 10;
    ctx.playheadPosition = 1.25;
    ctx.isDraggingPlayhead = true;
    ctx.clips = [clip];
    ctx.clipsAtTime = [];
    ctx.getSourceTimeForClip = (_clipId: string, localTime: number) => localTime;

    manager.warmupUpcomingClips(ctx);

    expect(startTargetedWarmup).not.toHaveBeenCalled();
    expect(video.play).not.toHaveBeenCalled();
  });

  it('warms only the first transition frame and runs both handles continuously across the cut', () => {
    flags.useFullWebCodecsPlayback = false;
    const manager = createManager();
    const { clip: a, ctx } = createLazyVideoClip('outgoing', {}, {}, { duration: 3, outPoint: 3 });
    const { clip: b, video } = createLazyVideoClip('incoming', {
      currentTime: 0, paused: true, seeking: false, readyState: 4, duration: 10,
      src: 'blob:incoming', played: { length: 1 }, preload: 'auto',
    }, {}, { duration: 3, inPoint: 2, outPoint: 5 });
    b.startTime = 3;
    a.transitionOut = { id: 'blend', type: 'crossfade', duration: 2, linkedClipId: b.id };
    b.transitionIn = { ...a.transitionOut, linkedClipId: a.id };
    ctx.clips = [a, b];
    ctx.isPlaying = true;
    manager.warmups.beginAttempt(video, b.id, 0);
    manager.warmups.completeAttempt(video);
    const seeks: number[] = [];
    Object.defineProperty(video, 'currentTime', {
      configurable: true,
      get: () => seeks.at(-1) ?? 0,
      set: (value: number) => seeks.push(value),
    });
    for (const time of [1.55, 1.65, 1.75]) {
      ctx.playheadPosition = time;
      manager.preBufferUpcomingVideoAudio(ctx, manager.warmupUpcomingClips(ctx));
    }
    expect(seeks).toHaveLength(1);
    expect(seeks[0]).toBeCloseTo(1, 4);

    const timing = (id: string, playheadPosition: number) => {
      const frame = { ...ctx, playheadPosition, clipsAtTime: [playheadPosition < 3 ? a : b] };
      const clip = getVisibleVideoTrackPlaybackClipsAtTime(frame).find(c => c.id === id)!;
      return getClipTimeInfo(frame, clip);
    };
    expect(timing(b.id, 2.25)).toMatchObject({ clipTime: 1.25, isHold: false, speed: 1 });
    expect(timing(a.id, 3.25)).toMatchObject({ clipTime: 3.25, isHold: false, speed: 1 });
    b.inPoint = 0;
    expect(timing(b.id, 2.25)).toMatchObject({ clipTime: 0, isHold: true, speed: 0 });
  });

  it('keeps a source-zero upcoming clip alive at low rate until its active boundary', () => {
    flags.useFullWebCodecsPlayback = false;

    const manager = createManager();
    const play = vi.fn(() => Promise.resolve());
    const { clip, ctx, video } = createLazyVideoClip('clip-source-zero-preplay', {
      currentTime: 0,
      duration: 10,
      muted: true,
      paused: true,
      seeking: false,
      readyState: 4,
      played: { length: 1 } as TimeRanges,
      pause: vi.fn() as HTMLVideoElement['pause'],
      play: play as HTMLVideoElement['play'],
      playbackRate: 1,
      preload: 'auto',
      src: 'blob:clip-source-zero-preplay',
      currentSrc: 'blob:clip-source-zero-preplay',
    });
    clip.startTime = 2;
    ctx.isPlaying = true;
    ctx.playheadPosition = 1.8;
    ctx.clipsAtTime = [];
    ctx.getSourceTimeForClip = (_clipId: string, localTime: number) => localTime;
    manager.warmups.beginAttempt(video, clip.id, 0);
    manager.warmups.completeAttempt(video);

    manager.warmupUpcomingClips(ctx);

    expect(play).toHaveBeenCalledTimes(1);
    expect(video.currentTime).toBe(0);
    expect(video.playbackRate).toBe(0.0625);
    expect(manager.warmups.hasUpcomingPreplay(video)).toBe(true);

    setVideoState(video, { paused: false });
    ctx.playheadPosition = 2.01;
    ctx.clipsAtTime = [clip];
    ctx.getSourceTimeForClip = () => 0.01;
    manager.syncClipVideo(clip, ctx);

    expect(video.playbackRate).toBe(1);
    expect(play).toHaveBeenCalledTimes(1);
  });

  it('aborts a stuck targeted warmup when no frame arrives', async () => {
    vi.useFakeTimers();

    const manager = createManager();
    const video = {
      currentTime: 1,
      readyState: 1,
      preload: 'metadata',
      muted: false,
      play: vi.fn().mockResolvedValue(undefined),
      pause: vi.fn(),
      requestVideoFrameCallback: vi.fn(() => 1),
    };

    manager.startTargetedWarmup('clip-warm', video, 1);
    await vi.runAllTicks();

    expect(manager.isVideoWarmingUp(video)).toBe(true);

    await vi.advanceTimersByTimeAsync(950);

    expect(manager.isVideoWarmingUp(video)).toBe(false);
    expect(testEngine.markVideoGpuReady).not.toHaveBeenCalled();
    expect(video.pause).toHaveBeenCalled();
  });

  it('falls back to finishing warmup when the target frame is already ready', async () => {
    vi.useFakeTimers();

    const manager = createManager();
    const video = {
      currentTime: 1,
      readyState: 4,
      preload: 'metadata',
      muted: false,
      play: vi.fn().mockResolvedValue(undefined),
      pause: vi.fn(),
      requestVideoFrameCallback: vi.fn(() => 1),
    };

    manager.startTargetedWarmup('clip-warm', video, 1);
    await vi.runAllTicks();
    await vi.advanceTimersByTimeAsync(950);

    expect(manager.isVideoWarmingUp(video)).toBe(false);
    expect(testEngine.markVideoGpuReady).toHaveBeenCalledWith(video);
    expect(testEngine.cacheFrameAtTime).toHaveBeenCalledWith(video, 1);
  });

  it('does not cache an advanced warmup frame under the requested seek time', async () => {
    vi.useFakeTimers();

    const manager = createManager();
    let onFrame: (() => void) | undefined;
    const video = {
      currentTime: 11,
      readyState: 4,
      preload: 'auto',
      muted: true,
      play: vi.fn().mockResolvedValue(undefined),
      pause: vi.fn(),
      requestVideoFrameCallback: vi.fn((callback: () => void) => {
        onFrame = callback;
        return 1;
      }),
    };

    manager.startTargetedWarmup('clip-warm', video, 11);
    await Promise.resolve();
    expect(onFrame).toBeTypeOf('function');

    video.currentTime = 11.2;
    onFrame!();
    await Promise.resolve();

    expect(manager.isVideoWarmingUp(video)).toBe(false);
    expect(testEngine.cacheFrameAtTime).toHaveBeenCalledWith(video, 11.2);
    expect(testEngine.cacheFrameAtTime).not.toHaveBeenCalledWith(video, 11);
    expect(testEngine.markVideoGpuReady).toHaveBeenCalledWith(video);
  });

  it('does not mark a warmup GPU-ready when neither capture path produced a frame', async () => {
    vi.useFakeTimers();
    testEngine.preCacheVideoFrame.mockResolvedValueOnce(false);

    const manager = createManager();
    const video = {
      currentTime: 1,
      readyState: 4,
      preload: 'metadata',
      muted: false,
      play: vi.fn().mockResolvedValue(undefined),
      pause: vi.fn(),
      requestVideoFrameCallback: vi.fn(() => 1),
    };

    manager.startTargetedWarmup('clip-warm', video, 1);
    await vi.runAllTicks();
    await vi.advanceTimersByTimeAsync(950);

    expect(manager.isVideoWarmingUp(video)).toBe(false);
    expect(testEngine.markVideoGpuReady).not.toHaveBeenCalled();
    expect(video.pause).toHaveBeenCalled();
  });

  it('hands an active HTML clip from proactive warmup to normal playback immediately', () => {
    flags.useFullWebCodecsPlayback = false;

    const manager = createManager();
    const { clip, ctx, video } = createLazyVideoClip('clip-active-warmup', {
      currentTime: 0,
      duration: 10,
      muted: true,
      paused: true,
      seeking: false,
      readyState: 4,
      played: { length: 1 } as TimeRanges,
      pause: vi.fn() as HTMLVideoElement['pause'],
      play: vi.fn(() => Promise.resolve()) as HTMLVideoElement['play'],
      playbackRate: 1,
      preload: 'auto',
      src: 'blob:clip-active-warmup',
      currentSrc: 'blob:clip-active-warmup',
    });
    ctx.isPlaying = true;
    ctx.playheadPosition = 0.1;
    ctx.getSourceTimeForClip = () => 0.1;
    manager.warmups.beginAttempt(video, clip.id, 0);

    manager.syncClipVideo(clip, ctx);

    expect(manager.isVideoWarmingUp(video)).toBe(false);
    expect(video.play).toHaveBeenCalledTimes(1);
  });

  it('clears in-flight HTML seek state before starting a targeted warmup', async () => {
    vi.useFakeTimers();

    const manager = createManager();
    const video = {
      currentTime: 1,
      readyState: 1,
      preload: 'metadata',
      muted: false,
      play: vi.fn().mockResolvedValue(undefined),
      pause: vi.fn(),
      requestVideoFrameCallback: vi.fn(() => 3),
      cancelVideoFrameCallback: vi.fn(),
    };

    manager.htmlSeeks.setRvfcHandle('clip-warm', 7);
    manager.htmlSeeks.setPendingTarget('clip-warm', 2.4, 123);
    manager.htmlSeeks.setQueuedTarget('clip-warm', 2.8);
    manager.htmlSeeks.setLatestTarget('clip-warm', 3.1);
    manager.htmlSeeks.armSeekedFlush('clip-warm');
    manager.htmlSeeks.replacePreciseSeekTimer('clip-warm', setTimeout(() => {}, 5000));

    manager.startTargetedWarmup('clip-warm', video, 1.5);
    await vi.runAllTicks();

    expect(video.cancelVideoFrameCallback).toHaveBeenCalledWith(7);
    expect(manager.htmlSeeks.getPendingTarget('clip-warm')).toBeUndefined();
    expect(manager.htmlSeeks.getPendingStartedAt('clip-warm')).toBeUndefined();
    expect(manager.htmlSeeks.getQueuedTarget('clip-warm')).toBeUndefined();
    expect(manager.htmlSeeks.getLatestTarget('clip-warm')).toBeUndefined();
    expect(manager.htmlSeeks.hasPreciseSeekTimer('clip-warm')).toBe(false);
    expect(manager.htmlSeeks.hasSeekedFlushArmed('clip-warm')).toBe(false);
  });

  it('retargets an active warmup when the paused scrub target jumps far away', () => {
    const manager = createManager();
    const video = {
      pause: vi.fn(),
    };

    manager.warmups.beginAttempt(video as HTMLVideoElement, 'clip-warm', 1);

    const clearWarmupState = vi
      .spyOn(manager, 'clearWarmupState')
      .mockImplementation(() => {});
    const startTargetedWarmup = vi
      .spyOn(manager, 'startTargetedWarmup')
      .mockImplementation(() => {});

    manager.maybeRetargetActiveWarmup('clip-warm', video, 2.25, 1000, {
      isPlaying: false,
      isDragging: true,
      requestRender: true,
    });

    expect(clearWarmupState).toHaveBeenCalledWith(video);
    expect(startTargetedWarmup).toHaveBeenCalledWith('clip-warm', video, 2.25, {
      proactive: false,
      requestRender: true,
      resumeAfterWarmup: false,
    });
  });

  it('does not reuse the previous HTML video element across same-source reordered cuts when preview WebCodecs is disabled', () => {
    flags.useFullWebCodecsPlayback = false;

    const handoffs = createHandoffs();
    const previousVideo = {
      currentTime: 6.35,
    } as HTMLVideoElement;
    const nextVideo = {
      currentTime: 0,
    } as HTMLVideoElement;
    const file = new File(['video'], 'reordered.mp4', { type: 'video/mp4' });

    handoffs.setTrackState('track-v1', {
      clipId: 'clip-prev',
      fileId: 'media-1',
      file,
      videoElement: previousVideo,
      outPoint: 1.4,
    });

    const clip = {
      id: 'clip-next',
      trackId: 'track-v1',
      file,
      inPoint: 6.8,
      outPoint: 8.4,
      source: {
        mediaFileId: 'media-1',
        videoElement: nextVideo,
      },
    };

    handoffs.compute({
      isPlaying: true,
      isDraggingPlayhead: false,
      getInterpolatedSpeed: () => 1,
      getSourceTimeForClip: (_clipId: string, localTime: number) => localTime,
    } as never, [clip] as never, getTestClipVideo);

    expect(handoffs.getHandoffVideoElement('clip-next')).toBeNull();
  });

  it('does not reuse the previous HTML video element across same-source reordered cuts when the source-time jump is too large', () => {
    flags.useFullWebCodecsPlayback = false;

    const handoffs = createHandoffs();
    const previousVideo = {
      currentTime: 4.2,
    } as HTMLVideoElement;
    const nextVideo = {
      currentTime: 0,
    } as HTMLVideoElement;
    const file = new File(['video'], 'reordered-large-jump.mp4', { type: 'video/mp4' });

    handoffs.setTrackState('track-v1', {
      clipId: 'clip-prev',
      fileId: 'media-1',
      file,
      videoElement: previousVideo,
      outPoint: 1.4,
    });

    const clip = {
      id: 'clip-next',
      trackId: 'track-v1',
      file,
      inPoint: 6.8,
      outPoint: 8.4,
      source: {
        mediaFileId: 'media-1',
        videoElement: nextVideo,
      },
    };

    handoffs.compute({
      isPlaying: true,
      isDraggingPlayhead: false,
      getInterpolatedSpeed: () => 1,
      getSourceTimeForClip: (_clipId: string, localTime: number) => localTime,
    } as never, [clip] as never, getTestClipVideo);

    expect(handoffs.getHandoffVideoElement('clip-next')).toBeNull();
  });

  it('keeps the outgoing HTML video element across a real same-source cut even when playback drift is larger than 0.5s', () => {
    flags.useFullWebCodecsPlayback = false;

    const handoffs = createHandoffs();
    const previousVideo = {
      currentTime: 5.2,
    } as HTMLVideoElement;
    const nextVideo = {
      currentTime: 0,
    } as HTMLVideoElement;
    const file = new File(['video'], 'continuous-cut.mp4', { type: 'video/mp4' });

    handoffs.setTrackState('track-v1', {
      clipId: 'clip-prev',
      fileId: 'media-1',
      file,
      videoElement: previousVideo,
      outPoint: 6.04,
    });

    const clip = {
      id: 'clip-next',
      trackId: 'track-v1',
      file,
      inPoint: 6.04,
      outPoint: 9.26,
      source: {
        mediaFileId: 'media-1',
        videoElement: nextVideo,
      },
    };

    handoffs.compute({
      isPlaying: true,
      isDraggingPlayhead: false,
      getInterpolatedSpeed: () => 1,
      getSourceTimeForClip: (_clipId: string, localTime: number) => localTime,
    } as never, [clip] as never, getTestClipVideo);

    expect(handoffs.getHandoffVideoElement('clip-next')).toBe(previousVideo);
    expect(engine.markVideoFramePresented).toHaveBeenCalledWith(previousVideo, 5.2, 'clip-next');
    expect(engine.captureVideoFrameAtTime).toHaveBeenCalledWith(previousVideo, 5.2, 'clip-next');
  });

  it('reuses the previous same-source video element briefly while the next split clip is still cold', () => {
    vi.useFakeTimers();
    flags.useFullWebCodecsPlayback = false;

    const handoffs = createHandoffs();
    const previousVideo = {
      currentTime: 6.08,
      readyState: 4,
      seeking: false,
      played: { length: 1 },
    } as HTMLVideoElement;
    const nextVideo = {
      currentTime: 6.04,
      readyState: 1,
      seeking: true,
      played: { length: 0 },
    } as HTMLVideoElement;
    const file = new File(['video'], 'split-cut.mp4', { type: 'video/mp4' });

    handoffs.setTrackState('track-v1', {
      clipId: 'clip-prev',
      fileId: 'media-1',
      file,
      videoElement: previousVideo,
      outPoint: 6.04,
    });

    const clip = {
      id: 'clip-next',
      trackId: 'track-v1',
      file,
      inPoint: 6.04,
      outPoint: 9.26,
      source: {
        mediaFileId: 'media-1',
        videoElement: nextVideo,
      },
    };

    expect(handoffs.getPreviewContinuationVideoElement(clip as never, 6.08, nextVideo)).toBe(previousVideo);

    nextVideo.readyState = 4;
    nextVideo.seeking = false;
    nextVideo.played = { length: 1 };
    nextVideo.currentTime = 6.08;

    expect(handoffs.getPreviewContinuationVideoElement(clip as never, 6.08, nextVideo)).toBeNull();
    vi.useRealTimers();
  });

  it('reuses a warm nested video across wrapper split ids at nesting level two', () => {
    vi.useFakeTimers();
    const handoffs = createHandoffs();
    const previousVideo = {
      currentTime: 0.91,
      readyState: 4,
      seeking: false,
      played: { length: 1 },
    } as HTMLVideoElement;
    const coldVideo = {
      currentTime: 0.91,
      readyState: 1,
      seeking: true,
      played: { length: 0 },
    } as HTMLVideoElement;
    const file = new File(['video'], 'nested-source.mp4', { type: 'video/mp4' });
    const trackKey = '["outer-track","nested-comp","inner-track"]';
    const continuityKey = '["inner-comp","original-video-clip"]';
    const previousClip = {
      id: 'nested-outer-a-inner-video',
      trackId: 'inner-track',
      file,
      inPoint: 0,
      outPoint: 30,
      source: { mediaFileId: 'media-nested' },
    } as TimelineClip;
    const nextClip = {
      ...previousClip,
      id: 'nested-outer-b-inner-video',
      source: { mediaFileId: 'media-nested' },
    } as TimelineClip;

    handoffs.rememberPreviewVideo(trackKey, previousClip, previousVideo, continuityKey);

    expect(handoffs.getPreviewContinuationVideoElement(
      nextClip,
      0.91,
      coldVideo,
      { trackKey, continuityKey },
    )).toBe(previousVideo);
    expect(handoffs.getPreviewContinuationVideoElement(
      nextClip,
      0.91,
      coldVideo,
      { trackKey: 'parallel-instance', continuityKey },
    )).toBeNull();
    vi.useRealTimers();
  });

  it('derives equal nested continuity scopes for both halves of a split wrapper', () => {
    const createTree = (wrapperId: string) => {
      const parent = {
        id: wrapperId,
        trackId: 'outer-track',
        compositionId: 'nested-comp-lvl-2',
      } as TimelineClip;
      const childComp = {
        id: `nested-${wrapperId}-original-inner-comp`,
        trackId: 'inner-track',
        compositionId: 'nested-comp-lvl-1',
      } as TimelineClip;
      const childVideo = {
        id: `nested-${childComp.id}-original-video-clip`,
        trackId: 'deep-video-track',
      } as TimelineClip;
      const root = getNestedPreviewRootTrackKey(parent);
      const childTrack = getNestedPreviewTrackKey(root, parent, childComp);
      return {
        trackKey: getNestedPreviewTrackKey(childTrack, childComp, childVideo),
        continuityKey: getNestedClipContinuityKey(childComp, childVideo),
      };
    };

    expect(createTree('outer-a')).toEqual(createTree('outer-b'));
    const identity = createTree('outer-a');
    expect(getNestedPreviewSourceKey(identity.trackKey, identity.continuityKey).length).toBeLessThan(80);
  });

  it('passes the same preview continuation identity through level-two coordinator recursion', () => {
    const videoA = {
      currentTime: 0.5,
      paused: false,
      seeking: false,
      readyState: 4,
      playbackRate: 1,
      played: { length: 1 },
      pause: vi.fn(),
      play: vi.fn(() => Promise.resolve()),
    } as unknown as HTMLVideoElement;
    const videoB = { ...videoA, pause: vi.fn(), play: vi.fn(() => Promise.resolve()) } as unknown as HTMLVideoElement;
    const createWrapper = (wrapperId: string, video: HTMLVideoElement) => {
      const childCompId = `nested-${wrapperId}-original-child-comp`;
      const childVideo = {
        id: `nested-${childCompId}-original-video`,
        trackId: 'deep-video-track',
        startTime: 0,
        duration: 10,
        inPoint: 0,
        outPoint: 10,
        file: new File(['video'], 'same-source.mp4', { type: 'video/mp4' }),
        source: { type: 'video', mediaFileId: 'same-media', videoElement: video },
      } as TimelineClip;
      const childComp = {
        id: childCompId,
        trackId: 'child-comp-track',
        compositionId: 'child-composition',
        startTime: 0,
        duration: 10,
        inPoint: 0,
        outPoint: 10,
        isComposition: true,
        nestedTracks: [{ id: childVideo.trackId, type: 'video', visible: true }],
        nestedClips: [childVideo],
      } as TimelineClip;
      return {
        id: wrapperId,
        trackId: 'outer-track',
        compositionId: 'outer-composition',
        startTime: 0,
        duration: 10,
        inPoint: 0,
        outPoint: 10,
        isComposition: true,
        nestedTracks: [{ id: childComp.trackId, type: 'video', visible: true }],
        nestedClips: [childComp],
      } as TimelineClip;
    };
    const wrapperA = createWrapper('wrapper-a', videoA);
    const wrapperB = createWrapper('wrapper-b', videoB);
    const getPreviewContinuationVideoElement = vi.fn(() => null);
    const rememberPreviewVideo = vi.fn();
    const coordinator = new VideoSyncNestedCompositionCoordinator({
      getClipHtmlVideoElement: clip => clip.source?.videoElement ?? null,
      getClipRuntimeProvider: () => null,
      isPlaybackProviderReadyForAudioStart: () => true,
      shouldCorrectPlaybackAudioDrift: () => false,
      getPausedWebCodecsProvider: () => null,
      syncPausedWebCodecsProvider: vi.fn(),
      shouldSeekPausedWebCodecsProvider: () => false,
      forceVideoFrameDecode: vi.fn(),
      isForceDecodeInProgress: () => false,
      throttledSeek: vi.fn(),
      maybeRecoverScrubSettle: vi.fn(),
      beginOrQueueSettleSeek: vi.fn(),
      safeSeekTime: (_video, time) => time,
      activateFreeRunVideo: vi.fn(),
      stopFreeRunVideo: vi.fn(),
      getPreviewContinuationVideoElement,
      rememberPreviewVideo,
    });
    const ctx = {
      isPlaying: true,
      isDraggingPlayhead: false,
      hasClipDragPreview: false,
      playbackSpeed: 1,
      // Constant unit speed through the shared retime contract's store adapter.
      getInterpolatedSpeed: () => 1,
      getSourceTimeForClip: (_clipId: string, local: number) => local,
      playheadPosition: 0.5,
    } as FrameContext;

    coordinator.syncNestedCompVideos(wrapperA, ctx);
    coordinator.syncNestedCompVideos(wrapperB, ctx);

    const firstIdentity = getPreviewContinuationVideoElement.mock.calls[0]?.slice(2);
    const secondIdentity = getPreviewContinuationVideoElement.mock.calls[1]?.slice(2);
    expect(firstIdentity).toEqual(secondIdentity);
    expect(rememberPreviewVideo).toHaveBeenCalledTimes(2);
  });

  it('does not reuse the previous element as a paused preview continuation when it is too far from the cut target', () => {
    flags.useFullWebCodecsPlayback = false;

    const handoffs = createHandoffs();
    const previousVideo = {
      currentTime: 5.1,
      readyState: 4,
      seeking: false,
      played: { length: 1 },
    } as HTMLVideoElement;
    const nextVideo = {
      currentTime: 6.04,
      readyState: 1,
      seeking: true,
      played: { length: 0 },
    } as HTMLVideoElement;
    const file = new File(['video'], 'split-cut-far.mp4', { type: 'video/mp4' });

    handoffs.setTrackState('track-v1', {
      clipId: 'clip-prev',
      fileId: 'media-1',
      file,
      videoElement: previousVideo,
      outPoint: 6.04,
    });

    const clip = {
      id: 'clip-next',
      trackId: 'track-v1',
      file,
      inPoint: 6.04,
      outPoint: 9.26,
      source: {
        mediaFileId: 'media-1',
        videoElement: nextVideo,
      },
    };

    expect(handoffs.getPreviewContinuationVideoElement(clip as never, 6.08, nextVideo)).toBeNull();
  });
});
