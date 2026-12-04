import { beforeEach, describe, expect, it, vi } from 'vitest';
import { handleSetClipSourceRect, handleSetTransform } from '../../src/services/aiTools/handlers/transform';
import { useMediaStore } from '../../src/stores/mediaStore';
import { DEFAULT_TRANSFORM, useTimelineStore } from '../../src/stores/timeline';
import type { TimelineClip } from '../../src/types/timeline';

const initialTimelineState = useTimelineStore.getState();
const initialMediaState = useMediaStore.getState();

function createClip(overrides: Partial<TimelineClip> = {}): TimelineClip {
  return {
    id: 'clip-1',
    trackId: 'video-1',
    name: 'Clip',
    file: new File([], 'clip.mp4'),
    startTime: 0,
    duration: 5,
    inPoint: 0,
    outPoint: 5,
    source: { type: 'video' },
    transform: structuredClone(DEFAULT_TRANSFORM),
    effects: [],
    ...overrides,
  };
}

describe('AI tool setTransform', () => {
  beforeEach(() => {
    useTimelineStore.setState(initialTimelineState);
    vi.mocked(useMediaStore.getState).mockReturnValue({
      ...initialMediaState,
      activeCompositionId: 'comp-1',
      compositions: [{ id: 'comp-1', width: 1920, height: 1080 } as never],
    });
  });

  it('updates 3D position, scale, and rotation fields', async () => {
    const clip = createClip();
    useTimelineStore.setState({ clips: [clip] });

    const result = await handleSetTransform({
      clipId: clip.id,
      x: 192,
      y: -108,
      z: -0.5,
      scaleZ: 2,
      rotationX: 10,
      rotationY: 20,
      rotationZ: 30,
    }, useTimelineStore.getState());

    const updated = useTimelineStore.getState().clips.find((entry) => entry.id === clip.id)!;
    expect(result.success).toBe(true);
    expect(updated.transform.position.x).toBeCloseTo(0.2);
    expect(updated.transform.position.y).toBeCloseTo(-0.2);
    expect(updated.transform.position.z).toBeCloseTo(-0.5 / (1920 / 2));
    expect(updated.transform.scale).toEqual({ x: 1, y: 1, z: 2 });
    expect(updated.transform.rotation).toEqual({ x: 10, y: 20, z: 30 });
  });

  it('keeps legacy rotation mapped to Z while preserving X and Y', async () => {
    const clip = createClip({
      transform: {
        ...structuredClone(DEFAULT_TRANSFORM),
        rotation: { x: 8, y: -12, z: 0 },
      },
    });
    useTimelineStore.setState({ clips: [clip] });

    await handleSetTransform({
      clipId: clip.id,
      rotation: 45,
    }, useTimelineStore.getState());

    const updated = useTimelineStore.getState().clips.find((entry) => entry.id === clip.id)!;
    expect(updated.transform.rotation).toEqual({ x: 8, y: -12, z: 45 });
  });

  it('rejects an invalid blend mode without applying sibling transform writes', async () => {
    const clip = createClip();
    useTimelineStore.setState({ clips: [clip] });

    const result = await handleSetTransform({
      clipId: clip.id,
      x: 192,
      blendMode: 'not-a-blend-mode',
    }, useTimelineStore.getState());

    const updated = useTimelineStore.getState().clips.find((entry) => entry.id === clip.id)!;
    expect(result.success).toBe(false);
    expect(updated.transform).toEqual(clip.transform);
  });

  it.each([
    ['3D clip', createClip({ is3D: true })],
    ['camera clip', createClip({ source: { type: 'camera' } })],
  ])('keeps %s position values in scene units', async (_label, clip) => {
    useTimelineStore.setState({ clips: [clip] });

    const result = await handleSetTransform({
      clipId: clip.id,
      x: 2,
      y: -3,
      z: 4,
    }, useTimelineStore.getState());

    const updated = useTimelineStore.getState().clips.find((entry) => entry.id === clip.id)!;
    expect(result.success).toBe(true);
    expect(updated.transform.position).toEqual({ x: 2, y: -3, z: 4 });
  });

  it('switches a composition clip into the 3D scene like a video clip', async () => {
    const clip = createClip({ isComposition: true, compositionId: 'comp-noise', source: { type: 'video', naturalDuration: 10 } });
    useTimelineStore.setState({ clips: [clip] });

    const result = await handleSetTransform({ clipId: clip.id, is3D: true, x: 1.5, rotationY: 12 }, useTimelineStore.getState());

    const updated = useTimelineStore.getState().clips.find((entry) => entry.id === clip.id)!;
    expect(result.success).toBe(true);
    expect(result.data).toEqual(expect.objectContaining({ toggled3D: true, updatedProperties: ['is3D', 'position', 'rotation'] }));
    expect(updated.is3D).toBe(true);
    // 3D position fields are scene units.
    expect(updated.transform.position.x).toBe(1.5);
    expect(updated.transform.rotation.y).toBe(12);
  });
});

describe('AI tool setClipSourceRect', () => {
  beforeEach(() => {
    useTimelineStore.setState(initialTimelineState);
  });

  it('sets and clears the source region of a composition clip', async () => {
    const clip = createClip({ isComposition: true, compositionId: 'comp-noise', is3D: true });
    useTimelineStore.setState({ clips: [clip] });

    const set = await handleSetClipSourceRect({ clipId: clip.id, sourceRect: { x: 0.25, y: 0.5, width: 0.25, height: 0.25 } }, useTimelineStore.getState());
    expect(set).toEqual({ success: true, data: {
      clipId: clip.id, sourceRect: { x: 0.25, y: 0.5, width: 0.25, height: 0.25 }, previousSourceRect: null, is3D: true,
    } });
    expect(useTimelineStore.getState().clips[0].sourceRect).toEqual({ x: 0.25, y: 0.5, width: 0.25, height: 0.25 });

    const cleared = await handleSetClipSourceRect({ clipId: clip.id, sourceRect: null }, useTimelineStore.getState());
    expect(cleared.success).toBe(true);
    expect(cleared.data).toEqual(expect.objectContaining({ sourceRect: null, previousSourceRect: { x: 0.25, y: 0.5, width: 0.25, height: 0.25 } }));
    expect(useTimelineStore.getState().clips[0].sourceRect).toBeUndefined();
  });

  it('rejects an out-of-range region and leaves the clip unchanged', async () => {
    const clip = createClip({ sourceRect: { x: 0, y: 0, width: 0.5, height: 0.5 } });
    useTimelineStore.setState({ clips: [clip] });

    const result = await handleSetClipSourceRect({ clipId: clip.id, sourceRect: { x: 0.9, y: 0, width: 0.2, height: 1 } }, useTimelineStore.getState());

    expect(result.success).toBe(false);
    expect(result.error).toContain('x + width <= 1');
    expect(useTimelineStore.getState().clips[0].sourceRect).toEqual({ x: 0, y: 0, width: 0.5, height: 0.5 });
  });

  it.each([
    [{ source: { type: 'camera' as const } }, 'not camera'],
    [{}, 'sourceRect is required'],
  ])('rejects clips without source pixels and a missing region (%j)', async (overrides, message) => {
    const clip = createClip(overrides);
    useTimelineStore.setState({ clips: [clip] });

    const result = await handleSetClipSourceRect(
      { clipId: clip.id, ...('source' in overrides ? { sourceRect: { x: 0, y: 0, width: 0.5, height: 0.5 } } : {}) },
      useTimelineStore.getState(),
    );

    expect(result.success).toBe(false);
    expect(result.error).toContain(message);
  });
});
