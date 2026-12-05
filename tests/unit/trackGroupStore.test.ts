import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { useTimelineStore } from '../../src/stores/timeline';
import { useMediaStore } from '../../src/stores/mediaStore';
import {
  captureSnapshot,
  getHistoryStateView,
  initHistoryStoreRefs,
  setHistoryCallbacks,
  setHistoryDisabledForDebug,
} from '../../src/stores/historyStore';
import { applyHistorySnapshot } from '../../src/stores/historyStore/snapshotApply';
import { createHistorySnapshot } from '../../src/stores/historyStore/snapshotCapture';
import type { TimelineStoreState } from '../../src/stores/historyStore/historyStoreTypes';
import { isTimelineTrackLocked } from '../../src/stores/timeline/trackGroups/trackGroupEffectiveState';
import { createSerializableTimelineState } from '../../src/stores/timeline/serialization/serializableTimelineState';
import { convertCompositions } from '../../src/services/project/projectCompositionSerialization';
import { convertProjectCompositionToStore } from '../../src/services/project/load/loadTimelineHydration';
import { decodeProjectDomains, encodeProjectDomains } from '../../src/services/project/repository/domains/projectDomains';
import type { Composition } from '../../src/stores/mediaStore/types';
import type { TimelineTrack } from '../../src/types/timeline';
import type { TimelineTrackGroup } from '../../src/types/trackGroup';
import { createMockClip, createMockTrack } from '../helpers/mockData';

const initialTimeline = useTimelineStore.getState();
const initialMedia = useMediaStore.getState();

function videoTracks(count: number): TimelineTrack[] {
  return Array.from({ length: count }, (_, index) => createMockTrack({ id: `v${index + 1}`, name: `Video ${index + 1}` }));
}

function setTracks(tracks: TimelineTrack[], trackGroups: TimelineTrackGroup[] = []) {
  useTimelineStore.setState({
    tracks,
    trackGroups,
    clips: [],
    clipKeyframes: new Map(),
    selectedClipIds: new Set(),
    selectedTrackIds: new Set(),
    selectedTrackGroupIds: new Set(),
  });
}

const store = () => useTimelineStore.getState();
const trackOrder = () => store().tracks.map(track => track.id);
const membership = () => Object.fromEntries(store().tracks.map(track => [track.id, track.trackGroupId ?? null]));

beforeEach(() => {
  setHistoryDisabledForDebug(false);
  setHistoryCallbacks({ flushPendingCapture: () => undefined, suppressCaptures: () => undefined });
  initHistoryStoreRefs({
    timeline: { getState: useTimelineStore.getState, setState: useTimelineStore.setState },
    media: { getState: useMediaStore.getState, setState: useMediaStore.setState },
    dock: { getState: () => ({ layout: null }), setState: () => undefined },
  });
  setTracks(videoTracks(4));
  getHistoryStateView().clearHistory();
});

afterEach(() => {
  getHistoryStateView().clearHistory();
  useTimelineStore.setState(initialTimeline);
  useMediaStore.setState(initialMedia);
});

describe('track group store actions', () => {
  it('Ctrl+G groups the selected header rows, Ctrl+Shift+G dissolves the selected group', () => {
    store().selectTimelineTrackRow('v2', 'replace');
    store().selectTimelineTrackRow('v4', 'toggle');
    const grouped = store().groupSelectedTimelineTracks();
    expect(grouped).toMatchObject({ ok: true });
    const groupId = (grouped as { groupId: string }).groupId;
    expect(trackOrder()).toEqual(['v1', 'v2', 'v4', 'v3']);
    expect(membership()).toEqual({ v1: null, v2: groupId, v4: groupId, v3: null });
    expect(store().trackGroups).toEqual([{ id: groupId, name: 'Group 1' }]);
    // The new group header becomes the selection, so Ctrl+Shift+G undoes the grouping.
    expect([...store().selectedTrackGroupIds]).toEqual([groupId]);

    expect(store().ungroupSelectedTimelineTracks()).toMatchObject({ ok: true });
    expect(store().trackGroups).toEqual([]);
    expect(trackOrder()).toEqual(['v1', 'v2', 'v4', 'v3']);
  });

  it('Ctrl+G without a header selection groups the tracks of the selected clips', () => {
    useTimelineStore.setState({
      clips: [createMockClip({ id: 'c1', trackId: 'v1' }), createMockClip({ id: 'c3', trackId: 'v3' })],
      selectedClipIds: new Set(['c1', 'c3']),
    });
    expect(store().groupSelectedTimelineTracks()).toMatchObject({ ok: true });
    expect(trackOrder()).toEqual(['v1', 'v3', 'v2', 'v4']);
  });

  it('renames, collapses and colours a group; empty names are refused', () => {
    const { groupId } = store().createTrackGroup({ trackIds: ['v1', 'v2'] }, { name: 'Lights' }) as { groupId: string };
    expect(store().renameTrackGroup(groupId, '  ')).toMatchObject({ ok: false });
    store().renameTrackGroup(groupId, 'Spots');
    store().setTrackGroupCollapsed(groupId, true);
    store().setTrackGroupLabelColor(groupId, 'orange');
    expect(store().trackGroups).toEqual([{ id: groupId, name: 'Spots', collapsed: true, labelColor: 'orange' }]);
  });

  it('a locked group locks its tracks for edits without touching their own lock', () => {
    const { groupId } = store().createTrackGroup({ trackIds: ['v1', 'v2'] }) as { groupId: string };
    expect(isTimelineTrackLocked(store().tracks, 'v1')).toBe(false);
    store().setTrackGroupLocked(groupId, true);
    expect(isTimelineTrackLocked(store().tracks, 'v1')).toBe(true);
    expect(isTimelineTrackLocked(store().tracks, 'v3')).toBe(false);
    expect(store().tracks.find(track => track.id === 'v1')?.locked).toBeFalsy();
  });

  it('a track dragged next to another track adopts that track\'s group', () => {
    const { groupId } = store().createTrackGroup({ trackIds: ['v1', 'v2'] }) as { groupId: string };
    store().reorderTrack('v1', 'v4', true);
    expect(trackOrder()).toEqual(['v2', 'v3', 'v4', 'v1']);
    expect(membership()).toEqual({ v2: groupId, v3: null, v4: null, v1: null });
    store().reorderTrack('v4', 'v2', true);
    expect(trackOrder()).toEqual(['v2', 'v4', 'v3', 'v1']);
    expect(membership()).toMatchObject({ v2: groupId, v4: groupId });
  });

  it('drops a deleted track from its group and removes the empty group', () => {
    store().createTrackGroup({ trackIds: ['v3'] });
    expect(store().trackGroups).toHaveLength(1);
    store().removeTrack('v3');
    expect(store().trackGroups).toEqual([]);
  });
});

describe('track group undo', () => {
  it('grouping and collapsing are each one undo step', () => {
    // useGlobalHistory captures after each change ('Modify track groups'); the test does the same.
    captureSnapshot('Initial');
    const { groupId } = store().createTrackGroup({ trackIds: ['v2', 'v4'] }) as { groupId: string };
    captureSnapshot('Modify track');
    store().setTrackGroupCollapsed(groupId, true);
    captureSnapshot('Modify track groups');

    expect(getHistoryStateView().undo()).toMatchObject({ operation: 'undo' });
    expect(store().trackGroups).toEqual([{ id: groupId, name: 'Group 1' }]);
    expect(getHistoryStateView().undo()).toMatchObject({ operation: 'undo' });
    expect(store().trackGroups).toEqual([]);
    expect(trackOrder()).toEqual(['v1', 'v2', 'v3', 'v4']);
    expect(membership()).toEqual({ v1: null, v2: null, v3: null, v4: null });

    expect(getHistoryStateView().redo()).toMatchObject({ operation: 'redo' });
    expect(trackOrder()).toEqual(['v1', 'v2', 'v4', 'v3']);
    expect(membership()).toMatchObject({ v2: groupId, v4: groupId });
    expect(getHistoryStateView().redo()).toMatchObject({ operation: 'redo' });
    expect(store().trackGroups[0]?.collapsed).toBe(true);
  });

  it('history snapshots carry groups, and legacy snapshots without them restore no groups', () => {
    const tracks = [createMockTrack({ id: 'a', trackGroupId: 'g' }), createMockTrack({ id: 'b' })];
    const groups: TimelineTrackGroup[] = [{ id: 'g', name: 'G', solo: true }];
    const base = {
      clips: [], tracks, trackGroups: groups, selectedClipIds: new Set<string>(), zoom: 50, scrollX: 0,
      layers: [], selectedLayerId: null, clipKeyframes: new Map(), markers: [],
    } as unknown as TimelineStoreState;
    const snapshot = createHistorySnapshot('Group', { getTimelineState: () => base });
    expect(snapshot.timeline.trackGroups).toEqual(groups);

    let live = { ...base, tracks: [createMockTrack({ id: 'a' }), createMockTrack({ id: 'b' })], trackGroups: [] } as TimelineStoreState;
    applyHistorySnapshot(snapshot, { getTimelineState: () => live, setTimelineState: next => { live = { ...live, ...next }; } });
    expect(live.trackGroups).toEqual(groups);
    expect(live.tracks.map(track => track.trackGroupId)).toEqual(['g', undefined]);

    // Snapshots written before groups existed have no trackGroups field.
    const legacy = createHistorySnapshot('Legacy', { getTimelineState: () => ({ ...base, tracks: [createMockTrack({ id: 'a' })] }) });
    delete legacy.timeline.trackGroups;
    if (legacy.timelineEditState) delete legacy.timelineEditState.timeline.trackGroups;
    applyHistorySnapshot(legacy, { getTimelineState: () => live, setTimelineState: next => { live = { ...live, ...next }; } });
    expect(live.trackGroups).toEqual([]);
    delete legacy.timelineEditState;
    live = { ...live, trackGroups: groups };
    applyHistorySnapshot(legacy, { getTimelineState: () => live, setTimelineState: next => { live = { ...live, ...next }; } });
    expect(live.trackGroups).toEqual([]);
  });
});

describe('track group persistence', () => {
  function composition(): Composition {
    return {
      id: 'comp', name: 'Comp', type: 'composition', parentId: null, createdAt: 0,
      width: 1920, height: 1080, frameRate: 25, duration: 5, backgroundColor: '#000',
      timelineData: createSerializableTimelineState(store()),
    };
  }

  it('round-trips nested groups through serialize and load', async () => {
    const inner = store().createTrackGroup({ trackIds: ['v2', 'v3'] }, { name: 'Inner' }) as { groupId: string };
    const outer = store().createTrackGroup({ groupIds: [inner.groupId], trackIds: ['v4'] }, { name: 'Outer', labelColor: 'blue' }) as { groupId: string };
    store().setTrackGroupCollapsed(outer.groupId, true);
    store().setTrackGroupVisible(inner.groupId, false);
    const serialized = store().getSerializableState();
    expect(serialized.trackGroups).toHaveLength(2);
    const orderBefore = trackOrder();
    const membershipBefore = membership();

    setTracks(videoTracks(2));
    expect(store().trackGroups).toEqual([]);
    await store().loadState(serialized);
    expect(trackOrder()).toEqual(orderBefore);
    expect(membership()).toEqual(membershipBefore);
    expect(store().trackGroups).toEqual(serialized.trackGroups);
  });

  it('loads old timeline data without groups unchanged', async () => {
    const serialized = store().getSerializableState();
    expect(serialized.trackGroups).toBeUndefined();
    const legacy = { ...serialized };
    delete (legacy as { trackGroups?: unknown }).trackGroups;
    await store().loadState(legacy);
    expect(trackOrder()).toEqual(['v1', 'v2', 'v3', 'v4']);
    expect(store().trackGroups).toEqual([]);
    expect(store().tracks.every(track => track.trackGroupId === undefined)).toBe(true);
  });

  it('saves groups into the project file and its repository domains, and loads them back', () => {
    const inner = store().createTrackGroup({ trackIds: ['v2', 'v3'] }, { name: 'Inner' }) as { groupId: string };
    store().createTrackGroup({ groupIds: [inner.groupId] }, { name: 'Outer', collapsed: true });
    store().setTrackGroupMuted(inner.groupId, true);
    const comp = composition();
    const [projectComp] = convertCompositions([comp]);
    expect(projectComp.trackGroups?.map(group => group.name)).toEqual(['Inner', 'Outer']);
    expect(projectComp.tracks.filter(track => track.trackGroupId).map(track => track.id)).toEqual(['v2', 'v3']);

    const encoded = encodeProjectDomains({
      version: 1, name: 'Groups', createdAt: '2026-12-05', updatedAt: '2026-12-05',
      settings: { width: 1920, height: 1080, frameRate: 25, sampleRate: 48000 }, media: [], folders: [],
      compositions: [projectComp], activeCompositionId: comp.id, openCompositionIds: [comp.id], expandedFolderIds: [],
    });
    const decoded = decodeProjectDomains(encoded.entities, encoded.workspace, encoded.journals);
    const [restored] = convertProjectCompositionToStore(decoded.compositions);
    expect(restored.timelineData?.trackGroups).toEqual(comp.timelineData?.trackGroups);
    expect(restored.timelineData?.tracks.map(track => [track.id, track.trackGroupId ?? null]))
      .toEqual(comp.timelineData?.tracks.map(track => [track.id, track.trackGroupId ?? null]));
  });

  it('writes no group fields for projects without groups', () => {
    const [projectComp] = convertCompositions([composition()]);
    expect(projectComp).not.toHaveProperty('trackGroups');
    expect(projectComp.tracks.some(track => 'trackGroupId' in track)).toBe(false);
  });
});
