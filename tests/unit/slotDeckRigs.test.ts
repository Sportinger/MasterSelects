import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('../../src/services/layerPlayback/slotRig', () => ({
  createSlotRig: vi.fn(async (composition: { id: string; timelineData?: unknown }) => ({
    id: `rig-${composition.id}-${Math.random()}`,
    compositionId: composition.id,
    timelineData: composition.timelineData,
    composition,
    duration: 10,
    status: 'ready',
    lastError: null,
    store: { clips: [] },
    sourceIds: new Map([['x', 'x']]),
    disposeMedia: null,
  })),
  disposeSlotRig: vi.fn((rig: { status: string }) => { rig.status = 'disposed'; }),
}));

const mediaCounts = new Map<string, number>();
vi.mock('../../src/services/layerPlayback/slotRigMedia', () => ({
  attachSlotRigMedia: vi.fn(),
  pauseSlotRigMedia: vi.fn(),
  countSlotRigMediaClips: vi.fn((rig: { compositionId: string }) => mediaCounts.get(rig.compositionId) ?? 0),
}));

import { flags } from '../../src/engine/featureFlags';
import { useMediaStore } from '../../src/stores/mediaStore';
import { SLOT_DECK_MEDIA_CAP, slotDeckManager } from '../../src/services/slotDeckManager';
import { createSlotRig, disposeSlotRig } from '../../src/services/layerPlayback/slotRig';

function composition(id: string) {
  return { id, name: id, timelineData: { clips: [{ id: `${id}-clip` }], tracks: [] } };
}

let mediaState: { compositions: ReturnType<typeof composition>[]; files: never[]; setSlotDeckState: ReturnType<typeof vi.fn> };

async function flush(): Promise<void> {
  for (let index = 0; index < 6; index++) await Promise.resolve();
}

describe('slot decks with prepared rigs', () => {
  beforeEach(() => {
    flags.useWarmSlotDecks = true;
    mediaCounts.clear();
    mediaState = {
      compositions: Array.from({ length: 12 }, (_, index) => composition(`c${index}`)),
      files: [],
      setSlotDeckState: vi.fn(),
    };
    vi.mocked(useMediaStore.getState).mockImplementation(() => mediaState as unknown as ReturnType<typeof useMediaStore.getState>);
    vi.mocked(createSlotRig).mockClear();
    vi.mocked(disposeSlotRig).mockClear();
  });

  afterEach(() => {
    slotDeckManager.disposeAll();
  });

  it('prepares a slot once and hands the rig to a live layer and back', async () => {
    slotDeckManager.prepareSlot(0, 'c0');
    expect(slotDeckManager.getSlotState(0)).toMatchObject({ status: 'warming', compositionId: 'c0' });
    await flush();
    expect(slotDeckManager.getSlotState(0)).toMatchObject({ status: 'warm', firstFrameReady: true });
    slotDeckManager.prepareSlot(0, 'c0');
    expect(createSlotRig).toHaveBeenCalledTimes(1);

    const rig = slotDeckManager.adoptRig(0, 'c0', 2);
    expect(rig).toMatchObject({ compositionId: 'c0' });
    expect(slotDeckManager.getSlotState(0)).toMatchObject({ status: 'hot', pinnedLayerIndex: 2 });
    expect(slotDeckManager.adoptRig(0, 'c0', 3)).toBeNull();

    slotDeckManager.releaseLayerPin(0, 2, rig!);
    expect(slotDeckManager.getSlotState(0)).toMatchObject({ status: 'warm', pinnedLayerIndex: null });
    expect(disposeSlotRig).not.toHaveBeenCalled();
  });

  it('does not hand over a rig built from an older version of the composition', async () => {
    slotDeckManager.prepareSlot(0, 'c0');
    await flush();
    mediaState.compositions[0] = { ...mediaState.compositions[0], timelineData: { clips: [], tracks: [] } };
    expect(slotDeckManager.adoptRig(0, 'c0', 0)).toBeNull();
    slotDeckManager.prepareSlot(0, 'c0');
    await flush();
    expect(slotDeckManager.adoptRig(0, 'c0', 0)).toMatchObject({ timelineData: mediaState.compositions[0].timelineData });
  });

  it('keeps at most the cap of media rigs, releasing the least recently used first', async () => {
    for (let index = 0; index <= SLOT_DECK_MEDIA_CAP; index++) {
      mediaCounts.set(`c${index}`, 1);
      slotDeckManager.prepareSlot(index, `c${index}`);
      await flush();
    }
    const states = slotDeckManager.getSnapshot().states;
    expect(states.filter((state) => state.status === 'warm')).toHaveLength(SLOT_DECK_MEDIA_CAP);
    expect(slotDeckManager.getSlotState(0)).toMatchObject({ status: 'cold' });
  });

  it('disposes a released rig when its slot was emptied while it played', async () => {
    slotDeckManager.prepareSlot(0, 'c0');
    await flush();
    const rig = slotDeckManager.adoptRig(0, 'c0', 0)!;
    slotDeckManager.disposeSlot(0);
    expect(disposeSlotRig).not.toHaveBeenCalled();
    slotDeckManager.releaseLayerPin(0, 0, rig);
    expect(disposeSlotRig).toHaveBeenCalledWith(rig);
  });
});
