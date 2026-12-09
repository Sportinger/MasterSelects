import { describe, expect, it, vi } from 'vitest';

// HAP, ProRes, HEVC and MXF are decoded only by a codec provider. A HAP clip still owns a lazy HTML
// element that cannot decode it; inside a nested composition that element used to win and the
// decoder never started, so the nested preview stayed black.
const runtime = vi.hoisted(() => ({
  codecSync: vi.fn(() => true),
}));
vi.mock('../../src/services/mediaRuntime/runtimePlayback', () => ({
  ensureRuntimeFrameProvider: vi.fn(async () => null),
  getRuntimeFrameProvider: () => null,
  getScrubRuntimeSource: (source: unknown) => source,
  isProviderBackedRuntimeSource: (source: { codec?: string } | null) => source?.codec === 'hap',
  updateRuntimePlaybackTime: vi.fn(),
}));
vi.mock('../../src/services/layerBuilder/videoSyncNestedCodecProvider', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../src/services/layerBuilder/videoSyncNestedCodecProvider')>()),
  syncNestedCodecProviderClip: runtime.codecSync,
}));

import { VideoSyncNestedCompositionCoordinator } from '../../src/services/layerBuilder/videoSyncNestedCompositionCoordinator';
import type { TimelineClip } from '../../src/types/timeline';
import type { FrameContext } from '../../src/services/layerBuilder/types';

const element = () => ({ currentTime: 0, paused: true, readyState: 4, seeking: false, loop: false, pause: vi.fn(),
  addEventListener: vi.fn() }) as unknown as HTMLVideoElement;
const videoClip = (id: string, codec: string) => ({ id, name: id, trackId: 'v1', startTime: 0, duration: 2, inPoint: 0,
  outPoint: 2, source: { type: 'video', codec } }) as unknown as TimelineClip;
const comp = (id: string, nestedClips: TimelineClip[]) => ({ id, name: id, trackId: 'v1', startTime: 0, duration: 2,
  inPoint: 0, outPoint: 2, isComposition: true, nestedClips, nestedTracks: [{ id: 'v1', type: 'video' }],
  source: { type: 'composition' } }) as unknown as TimelineClip;

function coordinator(elements: Map<string, HTMLVideoElement>) {
  const throttledSeek = vi.fn();
  const deps = new Proxy({} as Record<string, unknown>, {
    get: (target, key: string) => {
      if (key === 'getClipHtmlVideoElement') return (clip: TimelineClip) => elements.get(clip.id) ?? null;
      if (key === 'throttledSeek') return throttledSeek;
      if (key === 'safeSeekTime') return (_video: HTMLVideoElement, time: number) => time;
      if (key in target) return target[key];
      if (key === 'then') return undefined;
      target[key] = vi.fn(() => null);
      return target[key];
    },
  });
  return { sync: new VideoSyncNestedCompositionCoordinator(deps as never), throttledSeek };
}
const paused = { isPlaying: false, isDraggingPlayhead: false, hasClipDragPreview: false, playheadPosition: 0.5,
  clips: [], clipsAtTime: [], getInterpolatedSpeed: () => 1, getSourceTimeForClip: (_id: string, local: number) => local,
} as unknown as FrameContext;

describe('HAP inside a nested composition', () => {
  it('starts the codec decoder even though the clip owns an HTML element that cannot decode HAP', () => {
    const hap = videoClip('hap', 'hap');
    const { sync, throttledSeek } = coordinator(new Map([['hap', element()]]));
    runtime.codecSync.mockClear();
    sync.syncNestedCompVideos(comp('comp', [hap]), paused);
    expect(runtime.codecSync).toHaveBeenCalledWith(expect.objectContaining({ nestedClip: hap }));
    expect(throttledSeek).not.toHaveBeenCalled();
  });

  it('does the same two nesting levels deep', () => {
    const hap = videoClip('hap', 'hap');
    const { sync } = coordinator(new Map([['hap', element()]]));
    runtime.codecSync.mockClear();
    sync.syncNestedCompVideos(comp('outer', [comp('inner', [hap])]), paused);
    expect(runtime.codecSync).toHaveBeenCalledWith(expect.objectContaining({ nestedClip: hap }));
  });

  it('keeps browser-decodable video (VP9) on its HTML element', () => {
    const vp9 = videoClip('vp9', 'vp9');
    const { sync } = coordinator(new Map([['vp9', element()]]));
    runtime.codecSync.mockClear();
    sync.syncNestedCompVideos(comp('comp', [vp9]), paused);
    expect(runtime.codecSync).not.toHaveBeenCalledWith(expect.objectContaining({ nestedClip: vp9 }));
  });
});
