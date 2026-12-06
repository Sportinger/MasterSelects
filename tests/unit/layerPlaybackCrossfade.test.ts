import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('../../src/services/layerPlayback/slotRig', () => ({
  createSlotRig: vi.fn(async (composition: { id: string }) => ({
    id: `rig-${composition.id}`,
    compositionId: composition.id,
    timelineData: (composition as { timelineData?: unknown }).timelineData,
    composition,
    duration: 10,
    status: 'ready',
    lastError: null,
    store: { clips: [] },
    sourceIds: new Map(),
    disposeMedia: null,
  })),
  disposeSlotRig: vi.fn((rig: { status: string }) => { rig.status = 'disposed'; }),
  forEachSlotRigClip: vi.fn(),
  getSlotRigRoot: vi.fn(() => undefined),
}));

vi.mock('../../src/services/layerPlayback/slotRigMedia', () => ({
  attachSlotRigMedia: vi.fn(),
  pauseSlotRigMedia: vi.fn(),
  syncSlotRigMedia: vi.fn(),
  countSlotRigMediaClips: vi.fn(() => 0),
}));

vi.mock('../../src/services/layerPlayback/slotRigRender', () => ({
  buildSlotRigLayer: vi.fn((params: { id: string; opacity: number; frame: { rig: { compositionId: string } } }) => ({
    id: params.id,
    name: params.frame.rig.compositionId,
    opacity: params.opacity,
  })),
}));

vi.mock('../../src/services/slotDeckManager', () => ({
  slotDeckManager: {
    adoptRig: vi.fn(() => null),
    releaseLayerPin: vi.fn(),
    replacePinnedRig: vi.fn(),
  },
}));

vi.mock('../../src/services/render/renderHostPort', () => ({
  renderHostPort: { requestRender: vi.fn() },
}));

import { useMediaStore } from '../../src/stores/mediaStore';
import { layerPlaybackManager } from '../../src/services/layerPlaybackManager';
import { createSlotRig, disposeSlotRig } from '../../src/services/layerPlayback/slotRig';
import { slotDeckManager } from '../../src/services/slotDeckManager';
import type { FrameContext } from '../../src/services/layerBuilder/types';
import type { LayerBuilderProxyFrames } from '../../src/services/layerBuilder/layerBuilderProxyFrames';

type DrawnLayer = { name: string; opacity: number };

function composition(id: string) {
  return {
    id,
    name: id,
    type: 'composition',
    width: 3840,
    height: 2160,
    frameRate: 25,
    duration: 10,
    timelineData: { clips: [{ id: `${id}-solid` }], tracks: [], duration: 10, playheadPosition: 0 },
  };
}

let now = 0;
let mediaState: Record<string, unknown>;

function draw(layerIndex = 0): DrawnLayer[] {
  return layerPlaybackManager
    .buildLayersForLayer(layerIndex, {} as FrameContext, {} as LayerBuilderProxyFrames)
    .map((layer) => ({ name: layer.name, opacity: Number(layer.opacity.toFixed(4)) }));
}

async function flush(): Promise<void> {
  for (let index = 0; index < 6; index++) await Promise.resolve();
}

function setTransition(compositionId: string, transitionTime: number): void {
  (mediaState.slotClipSettings as Record<string, unknown>)[compositionId] = {
    trimIn: 0,
    trimOut: 10,
    endBehavior: 'loop',
    transitionTime,
  };
}

describe('live slot layers crossfade', () => {
  beforeEach(() => {
    now = 1000;
    vi.spyOn(performance, 'now').mockImplementation(() => now);
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    mediaState = {
      compositions: [composition('A'), composition('B')],
      slotClipSettings: {},
      layerOpacities: {},
      masterLayerOpacity: 1,
      files: [],
      deactivateLayer: vi.fn(),
    };
    setTransition('A', 1);
    setTransition('B', 1);
    vi.mocked(useMediaStore.getState).mockImplementation(() => mediaState as unknown as ReturnType<typeof useMediaStore.getState>);
    vi.mocked(createSlotRig).mockClear();
    vi.mocked(disposeSlotRig).mockClear();
    vi.mocked(slotDeckManager.adoptRig).mockReset().mockReturnValue(null);
    vi.mocked(slotDeckManager.releaseLayerPin).mockClear();
  });

  afterEach(() => {
    layerPlaybackManager.deactivateAll();
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it('fades the triggered slot in over the playing one, which keeps playing until the end', async () => {
    layerPlaybackManager.activateLayer(0, 'A', undefined, { slotIndex: 0 });
    await flush();
    expect(draw()).toEqual([{ name: 'A', opacity: 1 }]);

    layerPlaybackManager.activateLayer(0, 'B', undefined, { slotIndex: 1, transition: true });
    // B is still loading: A stays as it is.
    expect(draw()).toEqual([{ name: 'A', opacity: 1 }]);

    await flush();
    // The fade starts when B renders (B at 0 draws nothing yet).
    expect(draw()).toEqual([{ name: 'A', opacity: 1 }]);
    now += 500;
    expect(draw()).toEqual([{ name: 'B', opacity: 0.5 }, { name: 'A', opacity: 0.9375 }]);
    now += 500;
    expect(draw()).toEqual([{ name: 'B', opacity: 1 }]);
    expect(disposeSlotRig).toHaveBeenCalledWith(expect.objectContaining({ compositionId: 'A' }));
  });

  it('reports the running crossfade for the Slot Clip tab range', async () => {
    layerPlaybackManager.activateLayer(0, 'A', undefined, { slotIndex: 0 });
    await flush();
    draw();
    expect(layerPlaybackManager.getLayerTransition(0)).toBeNull();

    layerPlaybackManager.activateLayer(0, 'B', undefined, { slotIndex: 1, transition: true });
    await flush();
    draw();
    now += 500;
    expect(layerPlaybackManager.getLayerTransition(0)).toEqual({
      compositionId: 'B',
      outgoingCompositionIds: ['A'],
      progress: 0.5,
      durationMs: 1000,
      loading: false,
    });
    now += 600;
    expect(layerPlaybackManager.getLayerTransition(0)).toBeNull();
  });

  it('cuts at 0 s: the playing slot stays until the new one renders, then leaves', async () => {
    setTransition('B', 0);
    layerPlaybackManager.activateLayer(0, 'A', undefined, { slotIndex: 0 });
    await flush();
    layerPlaybackManager.activateLayer(0, 'B', undefined, { slotIndex: 1, transition: true });
    expect(draw()).toEqual([{ name: 'A', opacity: 1 }]);
    await flush();
    now += 1;
    expect(draw()).toEqual([{ name: 'B', opacity: 1 }]);
  });

  it('fades a cleared layer out over the transition time of its slot', async () => {
    setTransition('A', 2);
    layerPlaybackManager.activateLayer(0, 'A', undefined, { slotIndex: 0 });
    await flush();
    layerPlaybackManager.releaseLayer(0, { transition: true });
    expect(layerPlaybackManager.getRenderLayerIndices()).toEqual([0]);
    now += 1000;
    expect(draw()).toEqual([{ name: 'A', opacity: 0.5 }]);
    now += 1000;
    expect(draw()).toEqual([]);
    expect(layerPlaybackManager.hasActiveLayers()).toBe(false);
  });

  it('plays a prepared slot at once and hands its rig back to the deck', () => {
    const preparedRig = {
      id: 'deck-rig',
      compositionId: 'B',
      timelineData: (mediaState.compositions as ReturnType<typeof composition>[])[1].timelineData,
      composition: composition('B'),
      duration: 10,
      status: 'ready',
      lastError: null,
      store: { clips: [] },
      sourceIds: new Map(),
      disposeMedia: null,
    };
    vi.mocked(slotDeckManager.adoptRig).mockReturnValue(preparedRig as never);

    layerPlaybackManager.activateLayer(0, 'B', undefined, { slotIndex: 1, transition: true });
    // No await: the first frame after the click already shows the slot (fading in from empty).
    now += 1000;
    expect(draw()).toEqual([{ name: 'B', opacity: 1 }]);
    expect(createSlotRig).not.toHaveBeenCalled();

    layerPlaybackManager.deactivateLayer(0);
    expect(slotDeckManager.releaseLayerPin).toHaveBeenCalledWith(1, 0, preparedRig);
    expect(disposeSlotRig).not.toHaveBeenCalled();
  });

  it('brings back the slot that is fading out with its rig, from its current level', async () => {
    layerPlaybackManager.activateLayer(0, 'A', undefined, { slotIndex: 0 });
    await flush();
    layerPlaybackManager.activateLayer(0, 'B', undefined, { slotIndex: 1, transition: true });
    await flush();
    now += 900;
    vi.mocked(createSlotRig).mockClear();

    layerPlaybackManager.activateLayer(0, 'A', undefined, { slotIndex: 0, transition: true });
    expect(createSlotRig).not.toHaveBeenCalled();
    // No jump: A comes back on top at about the share it still had, B fades out under it.
    const [incoming, outgoing] = draw();
    expect(incoming.name).toBe('A');
    expect(incoming.opacity).toBeGreaterThan(0);
    expect(incoming.opacity).toBeLessThan(0.1);
    expect(outgoing).toMatchObject({ name: 'B' });
    expect(outgoing.opacity).toBeGreaterThan(0.9);
    now += 1000;
    expect(draw()).toEqual([{ name: 'A', opacity: 1 }]);
  });

  it('scales a live layer by its layer opacity and the master opacity', async () => {
    mediaState.layerOpacities = { 0: 0.5 };
    mediaState.masterLayerOpacity = 0.5;
    layerPlaybackManager.activateLayer(0, 'A', undefined, { slotIndex: 0 });
    await flush();
    expect(draw()).toEqual([{ name: 'A', opacity: 0.25 }]);
  });
});
