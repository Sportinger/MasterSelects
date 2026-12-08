import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { executeAITool } from '../../src/services/aiTools';
import { useTimelineStore } from '../../src/stores/timeline';
import { useMediaStore } from '../../src/stores/mediaStore';
import {
  captureSnapshot,
  getHistoryStateView,
  initHistoryStoreRefs,
  setHistoryCallbacks,
  setHistoryDisabledForDebug,
} from '../../src/stores/historyStore';
import { createSerializableTimelineState } from '../../src/stores/timeline/serialization/serializableTimelineState';
import { convertCompositions } from '../../src/services/project/projectCompositionSerialization';
import { convertProjectCompositionToStore } from '../../src/services/project/load/loadTimelineHydration';
import { decodeProjectDomains, encodeProjectDomains } from '../../src/services/project/repository/domains/projectDomains';
import { createRestoredNestedMediaClip } from '../../src/stores/timeline/nestedRestore';
import type { Composition } from '../../src/stores/mediaStore/types';
import type { SerializableClip } from '../../src/types/timeline';
import { createMockClip, createMockTrack } from '../helpers/mockData';

const initialTimeline = useTimelineStore.getState();
const initialMedia = useMediaStore.getState();
const store = () => useTimelineStore.getState();

beforeEach(() => {
  setHistoryDisabledForDebug(false);
  setHistoryCallbacks({ flushPendingCapture: () => undefined, suppressCaptures: () => undefined });
  initHistoryStoreRefs({
    timeline: { getState: useTimelineStore.getState, setState: useTimelineStore.setState },
    media: { getState: useMediaStore.getState, setState: useMediaStore.setState },
    dock: { getState: () => ({ layout: null }), setState: () => undefined },
  });
  useTimelineStore.setState({
    tracks: [
      createMockTrack({ id: 'v1' }),
      createMockTrack({ id: 'v2' }),
      createMockTrack({ id: 'a1', type: 'audio' }),
    ],
    trackGroups: [],
    clips: [createMockClip({ id: 'c1', trackId: 'v1' })],
    clipKeyframes: new Map(),
    selectedClipIds: new Set(),
    selectedTrackIds: new Set(),
    selectedTrackGroupIds: new Set(),
    isExporting: false,
  });
  getHistoryStateView().clearHistory();
});

afterEach(() => {
  getHistoryStateView().clearHistory();
  useTimelineStore.setState(initialTimeline);
  useMediaStore.setState(initialMedia);
});

function videoGroup(): string {
  return (store().createTrackGroup({ trackIds: ['v1', 'v2'] }, { name: 'Noise' }) as { groupId: string }).groupId;
}

describe('track group free run', () => {
  it('switches on for video groups only and is one undo step', () => {
    const groupId = videoGroup();
    const audio = (store().createTrackGroup({ trackIds: ['a1'] }) as { groupId: string }).groupId;
    captureSnapshot('Grouped');

    expect(store().setTrackGroupFreeRun(groupId, true)).toEqual({ ok: true, groupId });
    captureSnapshot('Modify track groups');
    expect(store().trackGroups.find(group => group.id === groupId)?.freeRun).toBe(true);
    expect(store().setTrackGroupFreeRun(audio, true)).toMatchObject({ ok: false });
    expect(store().trackGroups.find(group => group.id === audio)?.freeRun).toBeUndefined();

    expect(getHistoryStateView().undo()).toMatchObject({ operation: 'undo' });
    expect(store().trackGroups.find(group => group.id === groupId)?.freeRun).toBeUndefined();
    expect(getHistoryStateView().redo()).toMatchObject({ operation: 'redo' });
    expect(store().trackGroups.find(group => group.id === groupId)?.freeRun).toBe(true);

    // Off is the default and leaves no field behind.
    store().setTrackGroupFreeRun(groupId, false);
    expect(store().trackGroups.find(group => group.id === groupId)).not.toHaveProperty('freeRun');
  });

  it('saves the switch into the project file and repository domains and loads it back', async () => {
    const groupId = videoGroup();
    store().setTrackGroupFreeRun(groupId, true);
    const serialized = store().getSerializableState();
    expect(serialized.trackGroups).toEqual([{ id: groupId, name: 'Noise', freeRun: true }]);

    const comp: Composition = {
      id: 'comp', name: 'Comp', type: 'composition', parentId: null, createdAt: 0,
      width: 3840, height: 2160, frameRate: 25, duration: 5, backgroundColor: '#000',
      timelineData: createSerializableTimelineState(store()),
    };
    const [projectComp] = convertCompositions([comp]);
    expect(projectComp.trackGroups).toEqual([{ id: groupId, name: 'Noise', freeRun: true }]);
    const encoded = encodeProjectDomains({
      version: 1, name: 'FreeRun', createdAt: '2026-12-05', updatedAt: '2026-12-05',
      settings: { width: 3840, height: 2160, frameRate: 25, sampleRate: 48000 }, media: [], folders: [],
      compositions: [projectComp], activeCompositionId: comp.id, openCompositionIds: [comp.id], expandedFolderIds: [],
    });
    const decoded = decodeProjectDomains(encoded.entities, encoded.workspace, encoded.journals);
    const [restored] = convertProjectCompositionToStore(decoded.compositions);
    expect(restored.timelineData?.trackGroups).toEqual([{ id: groupId, name: 'Noise', freeRun: true }]);

    store().setTrackGroupFreeRun(groupId, false);
    await store().loadState(serialized);
    expect(store().trackGroups.find(group => group.id === groupId)?.freeRun).toBe(true);
  });

  it('is set and reported by the AI tools', async () => {
    const groupId = videoGroup();
    const result = await executeAITool('setTrackGroupState', { groupId, freeRun: true }, 'devBridge');
    expect(result.success, JSON.stringify(result)).toBe(true);
    const groups = (result.data as { trackGroups: Array<{ id: string; freeRun: boolean }> }).trackGroups;
    expect(groups.find(group => group.id === groupId)?.freeRun).toBe(true);
    expect(await executeAITool('setTrackGroupState', { groupId, freeRun: 'yes' }, 'devBridge')).toMatchObject({ success: false });
  });
});

describe('composition clip free run inside nested compositions', () => {
  it('keeps the flag when a nested clip is restored', () => {
    const serialized = { ...createMockClip({ id: 'nested', freeRun: true }), sourceType: 'video' } as unknown as SerializableClip;
    const restored = createRestoredNestedMediaClip(serialized, {
      clipId: 'nested-copy',
      file: new File([], 'nested'),
      source: { type: 'video', naturalDuration: 5 },
      isLoading: false,
    });
    expect(restored.freeRun).toBe(true);
  });
});
