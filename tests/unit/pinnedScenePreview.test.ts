import { describe, expect, it } from 'vitest';
import { resolvePinnedRenderSize } from '../../src/engine/render/dispatcher/targetPreviewRenderer';
import {
  createSceneControlClips,
  followsActiveComposition,
  isSceneComposition,
  sharedContentKey,
} from '../../src/services/pinnedScene/pinnedSceneComposition';
import { resolveBorrowedLayers } from '../../src/services/pinnedScene/pinnedSceneRig';
import type { Composition } from '../../src/stores/mediaStore/types';
import type { Layer } from '../../src/types/layers';

const clip = (id: string, patch: Record<string, unknown> = {}) => ({
  id, trackId: 'v1', name: id, startTime: 0, duration: 10, inPoint: 0, outPoint: 10, transform: {}, ...patch,
});
const composition = (clips: unknown[]) => ({ timelineData: { clips } }) as unknown as Composition;
const screen = (id: string, patch: Record<string, unknown> = {}) => (
  clip(id, { sourceType: 'video', isComposition: true, compositionId: 'strip', is3D: true, ...patch })
);

describe('preview pinned to a 3D composition', () => {
  it('detects 3D content of the composition itself', () => {
    expect(isSceneComposition(composition([clip('a', { sourceType: 'video' })]))).toBe(false);
    expect(isSceneComposition(composition([clip('a', { sourceType: 'light' })]))).toBe(true);
    expect(isSceneComposition(composition([screen('a')]))).toBe(true);
  });

  it('restores camera, light and effector clips with rig ids, parents and keyframes', () => {
    const keyframes = [{ id: 'k', clipId: 'cam', property: 'position.x', time: 1, value: 2, easing: 'linear' }];
    const restored = createSceneControlClips('rig', composition([
      clip('cam', { sourceType: 'camera', parentClipId: 'null-1', cameraSettings: { fov: 35, near: 0.1, far: 100 }, keyframes }),
      clip('lamp', { sourceType: 'light' }), clip('push', { sourceType: 'splat-effector' }), clip('film', { sourceType: 'video' }),
    ]));
    expect(restored.map((entry) => [entry.id, entry.source?.type])).toEqual([
      ['nested-rig-cam', 'camera'], ['nested-rig-lamp', 'light'], ['nested-rig-push', 'splat-effector'],
    ]);
    expect(restored[0]).toMatchObject({ parentClipId: 'nested-rig-null-1', source: { cameraSettings: { fov: 35 } }, keyframes });
  });

  it('follows the open composition only when every use shows the editor frame', () => {
    expect(followsActiveComposition(composition([screen('a'), screen('b')]), 'strip')).toBe(true);
    expect(followsActiveComposition(composition([screen('a'), screen('b', { startTime: 2 })]), 'strip')).toBe(false);
    expect(followsActiveComposition(composition([screen('a', { speed: 2 })]), 'strip')).toBe(false);
    expect(followsActiveComposition(composition([screen('a')]), 'other')).toBe(false);
    expect(sharedContentKey(screen('a') as never)).toBe(sharedContentKey(screen('b') as never));
    expect(sharedContentKey(screen('a', { reversed: true }) as never)).toBeNull();
  });

  it('puts live and shared pictures on the borrowing screens', () => {
    const layer = (id: string, inner: string) => ({
      id, sourceClipId: id, source: { type: 'image', nestedComposition: { compositionId: 'strip', layers: [{ id: inner }] } },
    }) as unknown as Layer;
    const inner = (layers: Layer[] | null) => layers?.map((entry) => entry.source?.nestedComposition?.layers[0]?.id);
    const live = { compositionId: 'strip', layers: [{ id: 'editor' } as Layer] };
    const layers = [layer('a', 'own'), layer('b', 'placeholder')];
    expect(inner(resolveBorrowedLayers(layers, new Map([['b', 'live']]), live, () => false))).toEqual(['own', 'editor']);
    expect(inner(resolveBorrowedLayers(layers, new Map([['b', 'a']]), null, () => false))).toEqual(['own', 'own']);
    expect(resolveBorrowedLayers(layers, new Map([['b', 'live']]), null, () => false)).toBeNull();
    // The nested builder already put the slot program there.
    expect(inner(resolveBorrowedLayers(layers, new Map([['b', 'live']]), live, () => true))).toEqual(['own', 'placeholder']);
  });

  it('renders at the pinned composition size and the editor preview quality', () => {
    const stage = { width: 1920, height: 1080 };
    const strip = { width: 3840, height: 800 };
    expect(resolvePinnedRenderSize(stage, strip, strip)).toEqual(stage);
    expect(resolvePinnedRenderSize(stage, strip, { width: 1920, height: 400 })).toEqual({ width: 960, height: 540 });
    expect(resolvePinnedRenderSize(stage, { ...stage }, stage)).toBeNull();
    expect(resolvePinnedRenderSize(strip, strip, stage)).toBeNull();
  });
});
