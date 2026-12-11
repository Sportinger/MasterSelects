import { afterEach, expect, it, vi } from 'vitest';
import { tryCollectHtmlVideoPreview } from '../../src/engine/render/nestedComp/htmlVideoPreview';
import { useTimelineStore } from '../../src/stores/timeline';
import type { Layer } from '../../src/types/layers';
import type { ScrubbingCache } from '../../src/engine/texture/ScrubbingCache';
import type { TextureManager } from '../../src/engine/texture/TextureManager';

const initial = useTimelineStore.getState();
afterEach(() => {
  useTimelineStore.setState(initial);
  vi.restoreAllMocks();
});

/** The lazy HTML element a HAP, ProRes or HEVC clip can own: it never decodes a frame. */
function undecodableVideo(): HTMLVideoElement {
  const video = document.createElement('video');
  Object.defineProperties(video, {
    videoWidth: { value: 0 }, videoHeight: { value: 0 },
    readyState: { value: 0 }, paused: { value: true },
    seeking: { value: false }, currentTime: { value: 0 },
  });
  return video;
}

const codecProvider = { isFullMode: () => true, hasFrame: () => true, getCurrentFrame: () => ({}) };
const cache = {
  getLastPresentedTime: () => undefined,
  getLastPresentedOwner: () => undefined,
  getLastFrame: () => null,
  getLastFrameNearTime: () => null,
  getCachedFrameEntry: () => null,
  getNearestCachedFrameEntry: () => null,
} as unknown as ScrubbingCache;

function collect(source: Record<string, unknown>, runtimeProvider: unknown) {
  return tryCollectHtmlVideoPreview({
    layer: {
      id: 'nested-layer-hap', sourceClipId: 'nested-video:hap', effects: [],
      source: { type: 'video', videoElement: undecodableVideo(), mediaTime: 2.5, ...source },
    } as Layer,
    runtimeProvider: runtimeProvider as never,
    clipProvider: null,
    textureManager: {} as TextureManager,
    scrubbingCache: cache,
    htmlHoldUntil: new Map(),
    stableCanvasFrames: new Map(),
    debug: vi.fn(),
    warn: vi.fn(),
  });
}

it('leaves a nested codec-provider clip (HAP, ProRes, HEVC) to its decoder instead of its undecodable HTML element', () => {
  for (const isPlaying of [false, true]) {
    useTimelineStore.setState({ isPlaying, isDraggingPlayhead: false });
    // undefined = not an HTML preview: the nested collector goes on to the runtime provider's frame.
    expect(collect({ forceRuntimeFramePreview: true, runtimeSourceId: 'media:hap', runtimeSessionKey: 'interactive-track:t:media:hap' }, codecProvider)).toBeUndefined();
  }
});

it('keeps the HTML element for ordinary video and while the codec decoder has not started', () => {
  useTimelineStore.setState({ isPlaying: false, isDraggingPlayhead: false });
  // H.264: no forced runtime frame, default HTML preview path.
  expect(collect({}, null)).not.toBeUndefined();
  // Forced, but no decoder in full mode yet: the element is the only candidate.
  expect(collect({ forceRuntimeFramePreview: true }, null)).not.toBeUndefined();
  expect(collect({ forceRuntimeFramePreview: true }, { ...codecProvider, isFullMode: () => false })).not.toBeUndefined();
});
