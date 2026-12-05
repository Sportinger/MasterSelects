import { describe, expect, it, vi } from 'vitest';
vi.mock('../../src/services/project/relinkMedia', () => ({ mediaNeedsRelink: () => false }));
vi.mock('../../src/stores/timeline/nestedCompositionLoader', () => ({
  calculateNestedClipBoundaries: vi.fn(),
  loadNestedClips: vi.fn(),
  scheduleNestedClipSegmentBuild: vi.fn(),
}));
vi.mock('../../src/stores/timeline/nestedRestore', () => ({ restorePersistedClipVideoState: () => undefined }));
vi.mock('../../src/services/nodeGraph', () => ({ cloneClipNodeGraph: () => undefined }));
vi.mock('../../src/transitions', () => ({ normalizeTransitionInstanceParams: (value: unknown) => value }));
import { restoreLoadStateCompositionClip } from '../../src/stores/timeline/serialization/loadStateCompositionClipRestore';

describe('composition clip restore', () => {
  it('keeps the 3D plane mode and source region of a composition clip', async () => {
    const sourceRect = { x: 0.25, y: 0.5, width: 0.25, height: 0.25 };
    const serializedClip = {
      id: 'tv-3', name: '01 Rauschen', trackId: 'video-1', isComposition: true, compositionId: 'noise',
      sourceType: 'video', startTime: 0, duration: 10, inPoint: 0, outPoint: 10,
      transform: { opacity: 1, blendMode: 'normal', position: { x: 1, y: 2, z: -3 }, scale: { x: 1, y: 1, z: 1 }, rotation: { x: 0, y: 12, z: 0 } },
      effects: [], is3D: true, sourceRect,
    };
    const pushRestoredClip = vi.fn();

    await restoreLoadStateCompositionClip({
      serializedClip: serializedClip as never,
      mediaStore: { compositions: [{ id: 'noise' }] } as never,
      get: vi.fn() as never,
      set: vi.fn(),
      pushRestoredClip,
      flushRestoredClipBuffer: vi.fn(),
      isCurrentTimelineSession: () => true,
      wakePreviewAfterRestore: vi.fn(),
      restoreSourceThumbnails: vi.fn(),
    });

    const restored = pushRestoredClip.mock.calls[0][0];
    expect(restored.is3D).toBe(true);
    expect(restored.sourceRect).toEqual(sourceRect);
    expect(restored.sourceRect).not.toBe(sourceRect);
  });

  it('keeps free run, so a free-running composition survives reload, undo and redo', async () => {
    const pushRestoredClip = vi.fn();
    await restoreLoadStateCompositionClip({
      serializedClip: {
        id: 'stage', name: '01a Rauschen', trackId: 'video-1', isComposition: true, compositionId: 'noise',
        sourceType: 'video', startTime: 0, duration: 10, inPoint: 0, outPoint: 10,
        transform: { opacity: 1, blendMode: 'normal', position: { x: 0, y: 0, z: 0 }, scale: { x: 1, y: 1 }, rotation: { x: 0, y: 0, z: 0 } },
        effects: [], freeRun: true,
      } as never,
      mediaStore: { compositions: [{ id: 'noise' }] } as never,
      get: vi.fn() as never,
      set: vi.fn(),
      pushRestoredClip,
      flushRestoredClipBuffer: vi.fn(),
      isCurrentTimelineSession: () => true,
      wakePreviewAfterRestore: vi.fn(),
      restoreSourceThumbnails: vi.fn(),
    });
    expect(pushRestoredClip.mock.calls[0][0].freeRun).toBe(true);
  });
});
