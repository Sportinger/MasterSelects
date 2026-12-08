import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { LayerBuilderService } from '../../src/services/layerBuilder/LayerBuilderService';
import {
  buildLayersAtTime,
  cleanupLayerBuilder,
  initializeLayerBuilder,
} from '../../src/engine/export/ExportLayerBuilder';
import type { FrameContext as ExportFrameContext } from '../../src/engine/export/types';
import { freeRunClock } from '../../src/services/freeRun/freeRunClock';
import { createFrameContext } from '../../src/services/layerBuilder/FrameContext';
import { resolveFreeRunTrackFrames } from '../../src/services/layerBuilder/freeRunLayerTiming';
import {
  hasActiveFreeRunElement,
  resolveFreeRunTrackGroups,
} from '../../src/services/freeRun/freeRunTargets';
import { useTimelineStore } from '../../src/stores/timeline';
import { useMediaStore } from '../../src/stores/mediaStore';
import type { Keyframe } from '../../src/types/keyframes';
import type { Layer } from '../../src/types/layers';
import type { TimelineClip, TimelineTrack } from '../../src/types/timeline';
import type { TimelineTrackGroup } from '../../src/types/trackGroup';
import { createMockClip, createMockKeyframe, createMockTrack } from '../helpers/mockData';

const initialTimeline = useTimelineStore.getState();
const initialMedia = useMediaStore.getState();
let nowMs = 0;

function imageClip(overrides: Partial<TimelineClip>): TimelineClip {
  return createMockClip({
    source: { type: 'image', imageElement: new Image() },
    isLoading: false,
    ...overrides,
  });
}

function opacityRamp(clipId: string, from: number, to: number): Keyframe[] {
  return [
    createMockKeyframe({ clipId, time: 0, value: from }),
    createMockKeyframe({ clipId, time: 2, value: to }),
  ];
}

/** Parent composition with one clip of the nested composition "Noise" (4 s, 25 fps). */
function setNestedScene(freeRun: boolean, comp: Partial<TimelineClip> = {}, playheadPosition = 10) {
  const solid = imageClip({ id: 'nested-solid', trackId: 'nested-v1', startTime: 0, duration: 4, outPoint: 4 });
  useMediaStore.setState({
    activeCompositionId: 'parent',
    activeLayerSlots: {},
    layerOpacities: {},
    proxyEnabled: false,
    compositions: [
      { id: 'parent', name: 'Parent', type: 'composition', parentId: null, createdAt: 0, width: 3840, height: 2160, frameRate: 25, duration: 20, backgroundColor: '#000' },
      { id: 'noise', name: 'Noise', type: 'composition', parentId: null, createdAt: 0, width: 3840, height: 2160, frameRate: 25, duration: 4, backgroundColor: '#000' },
    ],
  });
  useTimelineStore.setState({
    tracks: [createMockTrack({ id: 'v1' })],
    trackGroups: [],
    clips: [createMockClip({
      id: 'comp-clip',
      trackId: 'v1',
      name: 'Noise',
      startTime: 0,
      duration: 20,
      inPoint: 0,
      outPoint: 4,
      source: { type: 'video', naturalDuration: 4 },
      isComposition: true,
      compositionId: 'noise',
      isLoading: false,
      freeRun,
      nestedTracks: [createMockTrack({ id: 'nested-v1' })],
      nestedClips: [solid],
      ...comp,
    })],
    clipKeyframes: new Map([['nested-solid', opacityRamp('nested-solid', 0, 1)]]),
    playheadPosition,
    isPlaying: false,
    isDraggingPlayhead: false,
    playbackSpeed: 1,
  });
}

function nestedInfo(layers: Layer[]) {
  const nested = layers[0]?.source?.nestedComposition;
  return { time: nested?.currentTime, opacity: nested?.layers[0]?.opacity };
}

beforeEach(() => {
  nowMs = 1000;
  vi.spyOn(performance, 'now').mockImplementation(() => nowMs);
  freeRunClock.reset();
});

afterEach(() => {
  vi.restoreAllMocks();
  freeRunClock.reset();
  useTimelineStore.setState(initialTimeline);
  useMediaStore.setState(initialMedia);
});

describe('free-run composition clip in the preview', () => {
  it('runs keyframes and effect time on its own clock while the timeline is paused', () => {
    setNestedScene(true);
    const service = new LayerBuilderService();

    expect(nestedInfo(service.buildLayersFromStore())).toEqual({ time: 0, opacity: 0 });
    nowMs = 2000;
    const second = nestedInfo(service.buildLayersFromStore());
    expect(second.time).toBeCloseTo(1, 6);
    expect(second.opacity).toBeCloseTo(0.5, 6);
    // Loops over the clip's In/Out range (4 s): 5 s after start it is 1 s in again.
    nowMs = 6000;
    expect(nestedInfo(service.buildLayersFromStore()).time).toBeCloseTo(1, 6);
    // The outer layer hands the clock to the nested renderer (effect time inside), and the
    // running composition previews at playback scale, as during playback.
    const outer = service.buildLayersFromStore()[0];
    expect(outer?.source?.mediaTime).toBeCloseTo(1, 6);
    expect(outer?.source?.nestedComposition?.realtimePreview).toBe(true);
    expect(useTimelineStore.getState().playheadPosition).toBe(10);
  });

  it('stays on the playhead without free run', () => {
    setNestedScene(false, {}, 1);
    const service = new LayerBuilderService();
    const first = nestedInfo(service.buildLayersFromStore());
    expect(first.time).toBeCloseTo(1, 6);
    expect(first.opacity).toBeCloseTo(0.5, 6);
    nowMs = 3000;
    const layers = service.buildLayersFromStore();
    expect(nestedInfo(layers)).toEqual(first);
    expect(layers[0]?.source?.nestedComposition?.realtimePreview).toBeUndefined();
    expect(freeRunClock.hasActive()).toBe(false);
  });

  it('loops over a trimmed In/Out range and restarts after leaving the picture', () => {
    setNestedScene(true, { inPoint: 1, outPoint: 2 });
    const service = new LayerBuilderService();
    expect(nestedInfo(service.buildLayersFromStore()).time).toBe(1);
    nowMs = 1000 + 1500;
    expect(nestedInfo(service.buildLayersFromStore()).time).toBeCloseTo(1.5, 6);

    useTimelineStore.setState({ playheadPosition: 25 });
    expect(service.buildLayersFromStore()).toHaveLength(0);
    expect(freeRunClock.hasActive()).toBe(false);
    useTimelineStore.setState({ playheadPosition: 10 });
    nowMs = 9000;
    expect(nestedInfo(service.buildLayersFromStore()).time).toBe(1);
  });

  it('gives a free-run composition nested inside another composition its own clock', () => {
    const inner = createMockClip({
      id: 'inner-comp',
      trackId: 'nested-v1',
      startTime: 0,
      duration: 4,
      inPoint: 0,
      outPoint: 2,
      source: { type: 'video', naturalDuration: 2 },
      isComposition: true,
      compositionId: 'noise',
      freeRun: true,
      isLoading: false,
      nestedTracks: [createMockTrack({ id: 'inner-v1' })],
      nestedClips: [imageClip({ id: 'inner-solid', trackId: 'inner-v1', startTime: 0, duration: 2, outPoint: 2 })],
    });
    setNestedScene(false, { nestedClips: [inner] }, 1);
    const service = new LayerBuilderService();
    const innerTime = (layers: Layer[]) => layers[0]?.source?.nestedComposition?.layers[0]?.source?.nestedComposition?.currentTime;
    expect(innerTime(service.buildLayersFromStore())).toBe(0);
    nowMs = 1000 + 1200;
    expect(innerTime(service.buildLayersFromStore())).toBeCloseTo(1.2, 6);
  });
});

describe('export with a free-run composition clip', () => {
  afterEach(() => cleanupLayerBuilder());

  it('stays on timeline time, whatever the wall clock says', () => {
    setNestedScene(true, {}, 1);
    const { clips, tracks } = useTimelineStore.getState();
    const [clip] = clips;
    const [track] = tracks;
    const ctx: ExportFrameContext = {
      time: 1,
      fps: 25,
      frameTolerance: 50_000,
      clipsAtTime: [clip],
      trackMap: new Map([[track.id, track]]),
      clipsByTrack: new Map([[track.id, clip]]),
      getInterpolatedTransform: () => ({
        position: { x: 0, y: 0, z: 0 },
        scale: { x: 1, y: 1 },
        rotation: { x: 0, y: 0, z: 0 },
        opacity: 1,
        blendMode: 'normal',
      }),
      getInterpolatedEffects: () => [],
      getSourceTimeForClip: (_clipId, localTime) => localTime,
      getInterpolatedSpeed: () => 1,
    };
    initializeLayerBuilder([track]);
    const nestedState = (layers: Layer[]) => {
      const nested = layers[0]?.source?.nestedComposition;
      return nested
        ? { time: nested.currentTime, opacity: nested.layers[0]?.opacity }
        : { time: undefined, opacity: layers[0]?.opacity };
    };

    const first = nestedState(buildLayersAtTime(ctx, new Map(), null, false));
    nowMs = 4321;
    const second = nestedState(buildLayersAtTime(ctx, new Map(), null, false));
    expect(first.opacity).toBeCloseTo(0.5, 6);
    expect(second).toEqual(first);
    if (first.time !== undefined) expect(first.time).toBeCloseTo(1, 6);
    expect(freeRunClock.hasActive()).toBe(false);
  });
});

describe('free-run track group in the preview', () => {
  function setGroupScene(freeRun: boolean) {
    useMediaStore.setState({
      activeCompositionId: 'parent',
      activeLayerSlots: {},
      layerOpacities: {},
      proxyEnabled: false,
      compositions: [
        { id: 'parent', name: 'Parent', type: 'composition', parentId: null, createdAt: 0, width: 1920, height: 1080, frameRate: 25, duration: 20, backgroundColor: '#000' },
      ],
    });
    const groups: TimelineTrackGroup[] = [{ id: 'g', name: 'Noise', ...(freeRun ? { freeRun: true } : {}) }];
    useTimelineStore.setState({
      tracks: [
        createMockTrack({ id: 'a', trackGroupId: 'g' }),
        createMockTrack({ id: 'b', trackGroupId: 'g' }),
        createMockTrack({ id: 'c' }),
      ],
      trackGroups: groups,
      clips: [
        imageClip({ id: 'clip-a', trackId: 'a', startTime: 4, duration: 2, outPoint: 2 }),
        imageClip({ id: 'clip-b', trackId: 'b', startTime: 6, duration: 2, outPoint: 2 }),
        imageClip({ id: 'clip-c', trackId: 'c', startTime: 0, duration: 20, outPoint: 20 }),
      ],
      clipKeyframes: new Map([['clip-a', opacityRamp('clip-a', 0, 1)]]),
      playheadPosition: 5,
      isPlaying: false,
      isDraggingPlayhead: false,
      playbackSpeed: 1,
    });
  }

  const layerFor = (layers: Layer[], clipId: string) => layers.find(layer => layer.sourceClipId === clipId);

  it('plays the group content range on the group clock while paused', () => {
    setGroupScene(true);
    const service = new LayerBuilderService();
    // Group content runs from 4 s to 8 s; its clock starts at 4 s.
    let layers = service.buildLayersFromStore();
    expect(layerFor(layers, 'clip-a')?.opacity).toBe(0);
    expect(layerFor(layers, 'clip-a')?.effectTimeSeconds).toBe(4);
    expect(layerFor(layers, 'clip-b')).toBeUndefined();
    // Clips outside the group keep the playhead and the frame's own effect time.
    expect(layerFor(layers, 'clip-c')?.effectTimeSeconds).toBeUndefined();

    nowMs = 2000;
    layers = service.buildLayersFromStore();
    expect(layerFor(layers, 'clip-a')?.opacity).toBeCloseTo(0.5, 6);
    expect(layerFor(layers, 'clip-a')?.effectTimeSeconds).toBeCloseTo(5, 6);

    nowMs = 1000 + 2500;
    layers = service.buildLayersFromStore();
    expect(layerFor(layers, 'clip-a')).toBeUndefined();
    expect(layerFor(layers, 'clip-b')?.effectTimeSeconds).toBeCloseTo(6.5, 6);

    // 4 s loop: back on the first clip.
    nowMs = 1000 + 4500;
    layers = service.buildLayersFromStore();
    expect(layerFor(layers, 'clip-a')?.effectTimeSeconds).toBeCloseTo(4.5, 6);
  });

  it('keeps the group clock running when video sync resolves the frame before the build', () => {
    setGroupScene(true);
    const service = new LayerBuilderService();
    // The engine frame: one context, video sync first, then the layer build.
    const frame = () => {
      const ctx = createFrameContext();
      resolveFreeRunTrackFrames(ctx);
      return service.buildLayersFromStore(ctx);
    };
    expect(layerFor(frame(), 'clip-a')?.effectTimeSeconds).toBe(4);
    nowMs = 1500;
    expect(layerFor(frame(), 'clip-a')?.effectTimeSeconds).toBeCloseTo(4.5, 6);
    nowMs = 2200;
    expect(layerFor(frame(), 'clip-a')?.effectTimeSeconds).toBeCloseTo(5.2, 6);
    expect(freeRunClock.hasActive()).toBe(true);
  });

  it('runs no clock for a hidden group', () => {
    setGroupScene(true);
    useTimelineStore.setState({ trackGroups: [{ id: 'g', name: 'Noise', freeRun: true, visible: false }] });
    const service = new LayerBuilderService();
    expect(service.buildLayersFromStore().map(layer => layer.sourceClipId)).toEqual(['clip-c']);
    expect(freeRunClock.hasActive()).toBe(false);
  });

  it('shows nothing of the group outside its content range and the playhead clip without free run', () => {
    setGroupScene(true);
    useTimelineStore.setState({ playheadPosition: 12 });
    const service = new LayerBuilderService();
    expect(service.buildLayersFromStore().map(layer => layer.sourceClipId)).toEqual(['clip-c']);

    setGroupScene(false);
    nowMs = 5000;
    const layers = service.buildLayersFromStore();
    expect(layerFor(layers, 'clip-a')?.opacity).toBeCloseTo(0.5, 6);
    expect(layerFor(layers, 'clip-a')?.effectTimeSeconds).toBeUndefined();
  });
});

describe('free-run targets', () => {
  const tracks: TimelineTrack[] = [
    createMockTrack({ id: 'a', trackGroupId: 'inner' }),
    createMockTrack({ id: 'b', trackGroupId: 'outer' }),
    createMockTrack({ id: 'au', type: 'audio', trackGroupId: 'audio' }),
  ];
  const groups: TimelineTrackGroup[] = [
    { id: 'outer', name: 'Outer', freeRun: true },
    { id: 'inner', name: 'Inner', parentGroupId: 'outer', freeRun: true },
    { id: 'audio', name: 'Audio', freeRun: true },
  ];
  const clips = [
    createMockClip({ id: 'x', trackId: 'a', startTime: 2, duration: 1 }),
    createMockClip({ id: 'y', trackId: 'b', startTime: 5, duration: 2 }),
    createMockClip({ id: 'z', trackId: 'au', startTime: 0, duration: 9 }),
  ];

  it('assigns tracks to their nearest free-run group and spans nested content', () => {
    const windows = resolveFreeRunTrackGroups(tracks, groups, clips);
    expect(windows.map(window => ({
      id: window.groupId,
      parent: window.parentGroupId,
      tracks: [...window.trackIds],
      all: [...window.allTrackIds],
      start: window.start,
      end: window.end,
    }))).toEqual([
      { id: 'outer', parent: undefined, tracks: ['b'], all: ['a', 'b'], start: 2, end: 7 },
      { id: 'inner', parent: 'outer', tracks: ['a'], all: ['a'], start: 2, end: 3 },
    ]);
  });

  it('reports render demand while a free-run element is in range and visible', () => {
    expect(hasActiveFreeRunElement(clips, tracks, groups, 4)).toBe(true);
    expect(hasActiveFreeRunElement(clips, tracks, groups, 8)).toBe(false);
    const hidden = groups.map(group => group.id === 'outer' ? { ...group, visible: false } : group);
    expect(hasActiveFreeRunElement(clips, tracks, hidden, 4)).toBe(false);

    const comp = createMockClip({ id: 'comp', trackId: 'v', isComposition: true, startTime: 0, duration: 3 });
    const nestedFreeRun = { ...comp, nestedClips: [{ ...comp, id: 'deep', freeRun: true }] };
    const videoTrack = [createMockTrack({ id: 'v' })];
    expect(hasActiveFreeRunElement([comp], videoTrack, [], 1)).toBe(false);
    expect(hasActiveFreeRunElement([nestedFreeRun], videoTrack, [], 1)).toBe(true);
    expect(hasActiveFreeRunElement([nestedFreeRun], videoTrack, [], 3)).toBe(false);
  });
});
