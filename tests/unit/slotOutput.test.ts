import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { LayerBuilderService } from '../../src/services/layerBuilder/LayerBuilderService';
import { layerPlaybackManager } from '../../src/services/layerPlaybackManager';
import {
  buildSlotOutputLayers,
  clipsContainSlotOutput,
  registerSlotProgramSource,
  resetSlotOutputStateForTests,
  type SlotProgramSource,
} from '../../src/services/layerPlayback/slotOutput';
import { SLOT_RIG_ROOT_TRACK_ID } from '../../src/services/layerPlayback/slotRig';
import type { LayerBuilderProxyFrames } from '../../src/services/layerBuilder/layerBuilderProxyFrames';
import type { FrameContext } from '../../src/services/layerBuilder/types';
import { Logger } from '../../src/services/logger';
import { useMediaStore } from '../../src/stores/mediaStore';
import type { Composition } from '../../src/stores/mediaStore/types';
import { useSlotGridPanelStore } from '../../src/stores/slotGridPanelStore';
import { useTimelineStore } from '../../src/stores/timeline';
import type { Layer } from '../../src/types/layers';
import type { TimelineClip } from '../../src/types/timeline';
import { createMockClip, createMockTrack } from '../helpers/mockData';

const initialTimeline = useTimelineStore.getState();
const initialSlotPanel = useSlotGridPanelStore.getState();
// The media store is mocked for every suite (tests/setup.ts): this suite serves its own state.
const mediaGetState = vi.mocked(useMediaStore.getState);
const defaultMediaGetState = mediaGetState.getMockImplementation();
let mediaState: Record<string, unknown> = {};
let nowMs = 1000;

function composition(id: string, overrides: Partial<Composition> = {}): Composition {
  return {
    id, name: id, type: 'composition', parentId: null, createdAt: 0,
    width: 1920, height: 1080, frameRate: 25, duration: 20, backgroundColor: '#000',
    ...overrides,
  };
}

function programLayer(id: string): Layer {
  return {
    id, name: id, visible: true, opacity: 1, blendMode: 'normal',
    source: { type: 'image' }, effects: [],
    position: { x: 0, y: 0, z: 0 }, scale: { x: 1, y: 1 }, rotation: { x: 0, y: 0, z: 0 },
  };
}

const ownSolid = createMockClip({
  id: 'own-solid', trackId: 'screens-v1', startTime: 0, duration: 20, outPoint: 20,
  source: { type: 'image', imageElement: new Image() }, isLoading: false,
});

/** Stage composition (open in the editor) with one screen clip of `screenCompId`. */
function setStage(screenCompId: string, screen: Partial<TimelineClip> = {}) {
  mediaState = {
    ...defaultMediaGetState?.(),
    files: [],
    activeCompositionId: 'stage',
    activeLayerSlots: { 0: 'noise' },
    layerOpacities: {},
    masterLayerOpacity: 1,
    proxyEnabled: false,
    compositions: [
      composition('stage'),
      composition('screens', { width: 3840, height: 800, slotOutput: true }),
      composition('plain', { width: 3840, height: 800 }),
      composition('noise'),
    ],
  };
  useTimelineStore.setState({
    tracks: [createMockTrack({ id: 'v1' })],
    trackGroups: [],
    clips: [createMockClip({
      id: 'screen-clip', trackId: 'v1', name: 'Screen', startTime: 0, duration: 20, outPoint: 20,
      source: { type: 'video', naturalDuration: 20 },
      isComposition: true, compositionId: screenCompId, isLoading: false,
      nestedTracks: [createMockTrack({ id: 'screens-v1' })],
      nestedClips: [ownSolid],
      ...screen,
    })],
    clipKeyframes: new Map(),
    playheadPosition: 1,
    isPlaying: false,
    isDraggingPlayhead: false,
    playbackSpeed: 1,
  });
}

function fakeProgram(live = true, build: SlotProgramSource['buildProgramLayers'] = () => [programLayer('program-A')]) {
  const source = { isLive: vi.fn(() => live), buildProgramLayers: vi.fn(build) };
  registerSlotProgramSource(source);
  return source;
}

beforeEach(() => {
  nowMs = 1000;
  vi.spyOn(performance, 'now').mockImplementation(() => nowMs);
  resetSlotOutputStateForTests();
  mediaGetState.mockImplementation(() => mediaState as never);
  useSlotGridPanelStore.setState({ modes: { 'timeline-main': 'slot-grid' }, slotPreviewSource: null });
  vi.spyOn(layerPlaybackManager, 'hasActiveLayers').mockReturnValue(true);
  vi.spyOn(layerPlaybackManager, 'getRenderLayerIndices').mockReturnValue([0]);
  // What the preview merges on its own (program-only view or layers on top).
  vi.spyOn(layerPlaybackManager, 'buildLayersForLayer').mockImplementation(() => [programLayer('merged-A')]);
});

afterEach(() => {
  vi.restoreAllMocks();
  resetSlotOutputStateForTests();
  registerSlotProgramSource({
    isLive: () => layerPlaybackManager.hasActiveLayers(),
    buildProgramLayers: (ctx, proxyFrames, frame) => layerPlaybackManager.buildProgramLayers(ctx, proxyFrames, frame),
  });
  useTimelineStore.setState(initialTimeline);
  if (defaultMediaGetState) mediaGetState.mockImplementation(defaultMediaGetState);
  useSlotGridPanelStore.setState(initialSlotPanel);
});

describe('clipsContainSlotOutput', () => {
  const byId = (comps: Composition[]) => new Map(comps.map((comp) => [comp.id, comp]));
  const nest = (compositionId: string) => ({ isComposition: true, compositionId }) as TimelineClip;

  it('finds a slot output nested directly or deeper, and visits each composition once', () => {
    const deep = composition('deep', { timelineData: { clips: [nest('out')] } as never });
    const loopA = composition('loop-a', { timelineData: { clips: [nest('loop-b')] } as never });
    const loopB = composition('loop-b', { timelineData: { clips: [nest('loop-a')] } as never });
    const comps = byId([composition('out', { slotOutput: true }), deep, loopA, loopB, composition('plain')]);

    expect(clipsContainSlotOutput([nest('out')], comps)).toBe(true);
    expect(clipsContainSlotOutput([nest('plain'), nest('deep')], comps)).toBe(true);
    expect(clipsContainSlotOutput([nest('plain'), nest('loop-a')], comps)).toBe(false);
    expect(clipsContainSlotOutput([{ id: 'video' } as TimelineClip], comps)).toBe(false);
  });
});

describe('slot output composition in the preview', () => {
  it('keeps the stage in the slot view and shows the slot program on its screen', () => {
    setStage('screens');
    const program = fakeProgram();

    const layers = new LayerBuilderService().buildLayersFromStore();

    expect(layers.map((layer) => layer.id)).toEqual([expect.stringContaining('screen-clip')]);
    expect(layers[0].source?.nestedComposition?.layers.map((layer) => layer.id)).toEqual(['program-A']);
    expect(program.buildProgramLayers).toHaveBeenCalledWith(expect.anything(), expect.anything(), { width: 3840, height: 800 });
    // Nothing merged on top: the program shows only inside the stage.
    expect(layerPlaybackManager.buildLayersForLayer).not.toHaveBeenCalled();
  });

  it('still shows only the program in the slot view when the composition nests no slot output', () => {
    setStage('plain');
    fakeProgram();

    const layers = new LayerBuilderService().buildLayersFromStore();

    expect(layers.map((layer) => layer.id)).toEqual(['merged-A']);
  });

  it('shows the composition\'s own clips while no slot plays', () => {
    setStage('screens');
    vi.mocked(layerPlaybackManager.hasActiveLayers).mockReturnValue(false);
    vi.mocked(layerPlaybackManager.getRenderLayerIndices).mockReturnValue([]);
    const program = fakeProgram(false);

    const layers = new LayerBuilderService().buildLayersFromStore();

    expect(layers[0].source?.nestedComposition?.layers.map((layer) => layer.id)).toEqual(['nested-layer-own-solid']);
    expect(program.buildProgramLayers).not.toHaveBeenCalled();
  });

  it('shows the program in a slot output without clips of its own', () => {
    setStage('screens', { nestedClips: [], nestedTracks: [] });
    fakeProgram();

    const layers = new LayerBuilderService().buildLayersFromStore();

    expect(layers[0].source?.nestedComposition?.layers.map((layer) => layer.id)).toEqual(['program-A']);
  });

  it('shows the composition picked under Preview in the slot view, also one without a slot output', () => {
    setStage('plain');
    fakeProgram();
    useSlotGridPanelStore.setState({ slotPreviewSource: 'composition' });

    const layers = new LayerBuilderService().buildLayersFromStore();

    // The stage with the live slots over it, as in the timeline view.
    expect(layers.map((layer) => layer.id)).toEqual(['merged-A', expect.stringContaining('screen-clip')]);
  });

  it('shows the flat program when Slot program is picked, also for a stage with a slot output', () => {
    setStage('screens');
    const program = fakeProgram();
    useSlotGridPanelStore.setState({ slotPreviewSource: 'program' });

    const layers = new LayerBuilderService().buildLayersFromStore();

    expect(layers.map((layer) => layer.id)).toEqual(['merged-A']);
    expect(program.buildProgramLayers).not.toHaveBeenCalled();
  });

  it('follows the slots every frame while the editor is paused', () => {
    setStage('screens');
    let frame = 0;
    fakeProgram(true, () => [programLayer(`program-${++frame}`)]);
    const service = new LayerBuilderService();

    const first = service.buildLayersFromStore();
    nowMs += 40;
    const second = service.buildLayersFromStore();

    expect(first[0].source?.nestedComposition?.layers[0].id).toBe('program-1');
    expect(second[0].source?.nestedComposition?.layers[0].id).toBe('program-2');
  });
});

describe('buildSlotOutputLayers', () => {
  const proxyFrames = {} as LayerBuilderProxyFrames;
  const slotClip = { isComposition: true, compositionId: 'screens' } as TimelineClip;
  const ctxAt = (now: number) => ({
    now,
    compositionById: new Map([['screens', composition('screens', { width: 3840, height: 800, slotOutput: true })]]),
  }) as unknown as FrameContext;

  it('builds the program once per frame for all screens of one stage', () => {
    const program = fakeProgram();

    const a = buildSlotOutputLayers(slotClip, ctxAt(1), proxyFrames);
    const b = buildSlotOutputLayers(slotClip, ctxAt(1), proxyFrames);
    buildSlotOutputLayers(slotClip, ctxAt(2), proxyFrames);

    expect(b).toBe(a);
    expect(program.buildProgramLayers).toHaveBeenCalledTimes(2);
  });

  it('stays empty inside a slot that plays the stage itself, and says so once', () => {
    const inner: Array<Layer[] | null> = [];
    fakeProgram(true, (ctx) => {
      inner.push(buildSlotOutputLayers(slotClip, ctx, proxyFrames));
      return [programLayer('program-A')];
    });
    const warningsBefore = Logger.search('inside a playing slot').length;

    expect(buildSlotOutputLayers(slotClip, ctxAt(1), proxyFrames)?.map((layer) => layer.id)).toEqual(['program-A']);
    buildSlotOutputLayers(slotClip, ctxAt(2), proxyFrames);

    expect(inner).toEqual([[], []]);
    expect(Logger.search('inside a playing slot').length - warningsBefore).toBe(1);
  });

  it('leaves clips that nest no slot output to the regular builder', () => {
    fakeProgram();
    expect(buildSlotOutputLayers({ isComposition: true, compositionId: 'other' } as TimelineClip, ctxAt(1), proxyFrames)).toBeNull();
    expect(buildSlotOutputLayers({ id: 'video' } as TimelineClip, ctxAt(1), proxyFrames)).toBeNull();
    // A slot that plays the slot output itself shows its own clips.
    const rigRoot = { ...slotClip, trackId: SLOT_RIG_ROOT_TRACK_ID } as TimelineClip;
    expect(buildSlotOutputLayers(rigRoot, ctxAt(1), proxyFrames)).toBeNull();
  });
});

describe('layerPlaybackManager.buildProgramLayers', () => {
  it('stacks every live layer with A on top, fitted into the given frame', () => {
    vi.mocked(layerPlaybackManager.getRenderLayerIndices).mockReturnValue([2, 0]);
    vi.mocked(layerPlaybackManager.buildLayersForLayer).mockImplementation((index) => [programLayer(`layer-${index}`)]);
    const frame = { width: 3840, height: 800 };
    const ctx = {} as FrameContext;
    const proxyFrames = {} as LayerBuilderProxyFrames;

    const layers = layerPlaybackManager.buildProgramLayers(ctx, proxyFrames, frame);

    expect(layers.map((layer) => layer.id)).toEqual(['layer-0', 'layer-2']);
    expect(layerPlaybackManager.buildLayersForLayer).toHaveBeenCalledWith(0, ctx, proxyFrames, frame);
    expect(layerPlaybackManager.buildLayersForLayer).toHaveBeenCalledWith(2, ctx, proxyFrames, frame);
  });
});
