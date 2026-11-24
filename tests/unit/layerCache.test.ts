import { afterEach, describe, expect, it } from 'vitest';

import { LayerCache } from '../../src/services/layerBuilder/LayerCache';
import { mediaRuntimeRegistry } from '../../src/services/mediaRuntime/registry';
import type { RuntimeFrameProvider } from '../../src/services/mediaRuntime/types';
import { scrubSettleState } from '../../src/services/scrubSettleState';
import type { FrameContext } from '../../src/services/layerBuilder/types';
import type { Layer } from '../../src/types';

function createFrameContext(overrides: Partial<FrameContext> = {}): FrameContext {
  return {
    clips: [],
    tracks: [],
    isPlaying: true,
    isDraggingPlayhead: false,
    hasClipDragPreview: false,
    playheadPosition: 1,
    playbackSpeed: 1,
    activeCompId: 'default',
    proxyEnabled: false,
    getInterpolatedTransform: () => ({
      position: { x: 0, y: 0, z: 0 },
      scale: { x: 1, y: 1 },
      rotation: { x: 0, y: 0, z: 0 },
      opacity: 1,
      blendMode: 'normal',
    }),
    getInterpolatedEffects: () => [],
    getInterpolatedNodeGraphParams: () => ({}),
    getInterpolatedColorCorrection: () => undefined,
    getInterpolatedVectorAnimationSettings: () => ({
      enabled: false,
      playbackRate: 1,
      loop: true,
      direction: 'forward',
      remapMode: 'clip',
    }),
    getInterpolatedTextBounds: () => undefined,
    getInterpolatedSpeed: () => 1,
    getSourceTimeForClip: () => 0,
    hasKeyframes: () => false,
    now: 0,
    frameNumber: 30,
    videoTracks: [],
    audioTracks: [],
    visibleVideoTrackIds: new Set(),
    unmutedAudioTrackIds: new Set(),
    anyVideoSolo: false,
    anyAudioSolo: false,
    clipsAtTime: [],
    clipsByTrackId: new Map(),
    mediaFiles: [],
    mediaFileById: new Map(),
    mediaFileByName: new Map(),
    compositionById: new Map(),
    masterAudioState: undefined,
    ...overrides,
  };
}

describe('LayerCache', () => {
  it('invalidates cached layers when playback speed changes', () => {
    const cache = new LayerCache();
    const layer = { id: 'cached-layer' } as Layer;
    const stableClips = [];
    const stableTracks = [];
    const initialContext = createFrameContext({
      clips: stableClips,
      tracks: stableTracks,
    });

    expect(cache.checkCache(initialContext).useCache).toBe(false);
    cache.setCachedLayers([layer]);

    expect(cache.checkCache(createFrameContext({
      clips: stableClips,
      tracks: stableTracks,
    })).useCache).toBe(true);
    expect(cache.checkCache(createFrameContext({
      clips: stableClips,
      tracks: stableTracks,
      playbackSpeed: -1,
    })).useCache).toBe(false);
  });

  afterEach(() => {
    mediaRuntimeRegistry.clear();
    scrubSettleState.clear();
  });

  function primeCache(cache: LayerCache, ctx: FrameContext): void {
    expect(cache.checkCache(ctx).useCache).toBe(false);
    cache.setCachedLayers([{ id: 'cached-layer' } as Layer]);
    expect(cache.checkCache(ctx).useCache).toBe(true);
  }

  it('rebuilds at the same playhead when a session frame provider attaches or goes away', () => {
    // A ProRes (TurboRes) provider loads asynchronously after the first build at
    // a playhead; the layer built without it must not stay cached (black preview).
    const runtime = mediaRuntimeRegistry.retainRuntime(
      { kind: 'video', mediaFileId: 'media-prores', file: new File(['x'], 'clip.mov') },
      'clip-prores',
    )!;
    const sessionKey = 'interactive-track:track-v1:' + runtime.sourceId;
    runtime.getSession(sessionKey, { policy: 'interactive' });
    const cache = new LayerCache();
    const ctx = createFrameContext({ isPlaying: false });
    primeCache(cache, ctx);

    const provider = { destroy: () => {} } as unknown as RuntimeFrameProvider;
    mediaRuntimeRegistry.setSessionFrameProvider(runtime.sourceId, sessionKey, provider);
    expect(cache.checkCache(ctx).useCache).toBe(false);
    cache.setCachedLayers([{ id: 'with-provider' } as Layer]);
    expect(cache.checkCache(ctx).useCache).toBe(true);

    // Re-attaching the same provider is not a change.
    mediaRuntimeRegistry.setSessionFrameProvider(runtime.sourceId, sessionKey, provider);
    expect(cache.checkCache(ctx).useCache).toBe(true);

    mediaRuntimeRegistry.releaseSession(runtime.sourceId, sessionKey);
    expect(cache.checkCache(ctx).useCache).toBe(false);
  });

  it('rebuilds when a clip gains or loses its pending scrub settle', () => {
    // The layer builder presents the scrub session only while a settle is
    // pending; resolving it must switch back to the paused playback session.
    const cache = new LayerCache();
    const ctx = createFrameContext({ isPlaying: false });
    primeCache(cache, ctx);

    scrubSettleState.begin('clip-1', 22.4, 800, 'scrub-stop');
    expect(cache.checkCache(ctx).useCache).toBe(false);
    cache.setCachedLayers([{ id: 'scrub-session' } as Layer]);

    // Retargeting an already pending settle does not change the presented session.
    scrubSettleState.begin('clip-1', 22.36, 800, 'scrub-stop');
    expect(cache.checkCache(ctx).useCache).toBe(true);

    scrubSettleState.resolve('clip-1');
    expect(cache.checkCache(ctx).useCache).toBe(false);
  });
});
