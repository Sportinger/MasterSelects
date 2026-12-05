// Track group actions: create, dissolve, move, rename, collapse and the group
// switches (eye, mute, solo, lock), plus the track header selection that
// Ctrl+G / Ctrl+Shift+G act on. All tree work lives in trackGroups/trackGroupModel.

import type { StoreApi } from 'zustand';
import type { TimelineTrackGroup } from '../../types/trackGroup';
import { isTrackGroupRowId, trackGroupIdFromRowId } from '../../types/trackGroup';
import type { SliceCreator, TimelineStore } from './types';
import type { TrackGroupActionResult, TrackGroupActions } from './storeTypes/trackGroupActionTypes';
import {
  createTrackGroupInLayout,
  dissolveTrackGroupInLayout,
  getTrackGroupTrackIds,
  indexTrackGroups,
  moveTrackGroupItemsInLayout,
  normalizeTrackGroupLayout,
  removeTracksFromGroupsInLayout,
  type TrackGroupEditResult,
} from './trackGroups/trackGroupModel';
import { publishTrackGroupsForLockChecks } from './trackGroups/trackGroupEffectiveState';
import { stopTimelineAudioPlayback } from '../../services/audio/timelineAudioPlaybackStopper';
import { Logger } from '../../services/logger';

const log = Logger.create('TrackGroups');

function createTrackGroupId(): string {
  return `tg-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
}

type SetTimelineState = Parameters<SliceCreator<TrackGroupActions>>[0];

function applyLayout(set: SetTimelineState, get: () => TimelineStore, result: TrackGroupEditResult): TrackGroupActionResult {
  if (!result.ok) return result;
  const state = get();
  const patch: Partial<TimelineStore> = {};
  if (result.tracks !== state.tracks) patch.tracks = result.tracks;
  if (result.trackGroups !== state.trackGroups) patch.trackGroups = result.trackGroups;
  if (patch.tracks || patch.trackGroups) {
    const groupIds = new Set(result.trackGroups.map(group => group.id));
    const selectedTrackGroupIds = [...state.selectedTrackGroupIds].filter(id => groupIds.has(id));
    if (selectedTrackGroupIds.length !== state.selectedTrackGroupIds.size) {
      patch.selectedTrackGroupIds = new Set(selectedTrackGroupIds);
    }
    set(patch);
  }
  return { ok: true };
}

function updateGroup(
  set: SetTimelineState,
  get: () => TimelineStore,
  groupId: string,
  update: (group: TimelineTrackGroup) => TimelineTrackGroup,
): TrackGroupActionResult {
  const { trackGroups } = get();
  const group = trackGroups.find(candidate => candidate.id === groupId);
  if (!group) return { ok: false, error: `Track group not found: ${groupId}` };
  const next = update(group);
  if (next !== group) set({ trackGroups: trackGroups.map(candidate => candidate.id === groupId ? next : candidate) });
  return { ok: true, groupId };
}

function withFlag<K extends 'visible' | 'muted' | 'solo' | 'locked' | 'collapsed' | 'freeRun'>(
  group: TimelineTrackGroup,
  key: K,
  value: boolean,
  defaultValue: boolean,
): TimelineTrackGroup {
  const current = group[key] ?? defaultValue;
  if (current === value) return group;
  const next = { ...group };
  if (value === defaultValue) delete next[key];
  else next[key] = value as TimelineTrackGroup[K];
  return next;
}

function selectedGroupingItems(state: TimelineStore): { trackIds: string[]; groupIds: string[] } {
  const trackIds = [...state.selectedTrackIds].filter(id => state.tracks.some(track => track.id === id));
  const groupIds = [...state.selectedTrackGroupIds].filter(id => state.trackGroups.some(group => group.id === id));
  if (trackIds.length || groupIds.length) return { trackIds, groupIds };
  const clipTrackIds = new Set(
    state.clips.filter(clip => state.selectedClipIds.has(clip.id)).map(clip => clip.trackId),
  );
  return { trackIds: state.tracks.filter(track => clipTrackIds.has(track.id)).map(track => track.id), groupIds: [] };
}

export const createTrackGroupSlice: SliceCreator<TrackGroupActions> = (set, get) => ({
  createTrackGroup: (items, options = {}) => {
    const state = get();
    const result = createTrackGroupInLayout(
      { tracks: state.tracks, trackGroups: state.trackGroups },
      items,
      { id: createTrackGroupId(), ...options },
    );
    if (!result.ok) return result;
    applyLayout(set, get, result);
    if (result.groupId) {
      set({ selectedTrackIds: new Set(), selectedTrackGroupIds: new Set([result.groupId]) });
      log.info('Created track group', { groupId: result.groupId });
    }
    get().invalidateCache();
    return { ok: true, groupId: result.groupId };
  },

  dissolveTrackGroup: (groupId) => {
    const state = get();
    const result = applyLayout(set, get, dissolveTrackGroupInLayout(
      { tracks: state.tracks, trackGroups: state.trackGroups },
      groupId,
    ));
    if (result.ok) get().invalidateCache();
    return result;
  },

  moveTrackGroupItems: (items, destination) => {
    const state = get();
    const result = applyLayout(set, get, moveTrackGroupItemsInLayout(
      { tracks: state.tracks, trackGroups: state.trackGroups },
      items,
      destination,
    ));
    if (result.ok) get().invalidateCache();
    return result;
  },

  removeTracksFromTrackGroups: (trackIds) => {
    const state = get();
    const result = applyLayout(set, get, removeTracksFromGroupsInLayout(
      { tracks: state.tracks, trackGroups: state.trackGroups },
      trackIds,
    ));
    if (result.ok) get().invalidateCache();
    return result;
  },

  renameTrackGroup: (groupId, name) => {
    const trimmed = name.trim();
    if (!trimmed) return { ok: false, error: 'Group name must not be empty.' };
    return updateGroup(set, get, groupId, group => group.name === trimmed ? group : { ...group, name: trimmed });
  },

  setTrackGroupCollapsed: (groupId, collapsed) =>
    updateGroup(set, get, groupId, group => withFlag(group, 'collapsed', collapsed, false)),

  setTrackGroupLabelColor: (groupId, labelColor) =>
    updateGroup(set, get, groupId, (group) => {
      const next = labelColor === 'none' ? undefined : labelColor;
      if (group.labelColor === next) return group;
      const updated = { ...group };
      if (next) updated.labelColor = next;
      else delete updated.labelColor;
      return updated;
    }),

  setTrackGroupVisible: (groupId, visible) => {
    const result = updateGroup(set, get, groupId, group => withFlag(group, 'visible', visible, true));
    if (result.ok) get().invalidateCache();
    return result;
  },

  setTrackGroupMuted: (groupId, muted) => {
    const result = updateGroup(set, get, groupId, group => withFlag(group, 'muted', muted, false));
    if (result.ok && muted) stopTimelineAudioPlayback();
    return result;
  },

  setTrackGroupSolo: (groupId, solo) => {
    const result = updateGroup(set, get, groupId, group => withFlag(group, 'solo', solo, false));
    if (result.ok) get().invalidateCache();
    return result;
  },

  setTrackGroupLocked: (groupId, locked) =>
    updateGroup(set, get, groupId, group => withFlag(group, 'locked', locked, false)),

  setTrackGroupFreeRun: (groupId, freeRun) => {
    const { tracks, trackGroups } = get();
    if (freeRun) {
      const trackIds = new Set(getTrackGroupTrackIds(groupId, tracks, indexTrackGroups(trackGroups)));
      if (tracks.some(track => trackIds.has(track.id) && track.type !== 'video')) {
        return { ok: false, error: 'Free run is available for video track groups only.' };
      }
    }
    const result = updateGroup(set, get, groupId, group => withFlag(group, 'freeRun', freeRun, false));
    if (result.ok) get().invalidateCache();
    return result;
  },

  selectTimelineTrackRow: (rowId, mode = 'replace', orderedRowIds) => {
    const state = get();
    const isGroup = isTrackGroupRowId(rowId);
    const id = isGroup ? trackGroupIdFromRowId(rowId)! : rowId;
    const tracks = new Set(mode === 'replace' ? [] : state.selectedTrackIds);
    const groups = new Set(mode === 'replace' ? [] : state.selectedTrackGroupIds);
    const target = isGroup ? groups : tracks;
    if (mode === 'range' && orderedRowIds?.length) {
      const selectedRows = [
        ...[...state.selectedTrackIds],
        ...[...state.selectedTrackGroupIds].map(groupId => `trackgroup:${groupId}`),
      ];
      const indices = selectedRows.map(row => orderedRowIds.indexOf(row)).filter(index => index >= 0);
      const end = orderedRowIds.indexOf(rowId);
      const start = indices.length ? Math.min(...indices) : end;
      if (end >= 0 && start >= 0) {
        for (const row of orderedRowIds.slice(Math.min(start, end), Math.max(start, end) + 1)) {
          if (isTrackGroupRowId(row)) groups.add(trackGroupIdFromRowId(row)!);
          else tracks.add(row);
        }
      } else {
        target.add(id);
      }
    } else if (mode === 'toggle' && target.has(id)) {
      target.delete(id);
    } else {
      target.add(id);
    }
    set({ selectedTrackIds: tracks, selectedTrackGroupIds: groups });
  },

  clearTimelineTrackRowSelection: () => {
    const state = get();
    if (state.selectedTrackIds.size === 0 && state.selectedTrackGroupIds.size === 0) return;
    set({ selectedTrackIds: new Set(), selectedTrackGroupIds: new Set() });
  },

  groupSelectedTimelineTracks: () => {
    const items = selectedGroupingItems(get());
    if (items.trackIds.length === 0 && items.groupIds.length === 0) {
      return { ok: false, error: 'Select tracks (click their headers) or clips to group.' };
    }
    return get().createTrackGroup(items);
  },

  ungroupSelectedTimelineTracks: () => {
    const state = get();
    const groupIds = [...state.selectedTrackGroupIds].filter(id => state.trackGroups.some(group => group.id === id));
    if (groupIds.length > 0) {
      let result: TrackGroupActionResult = { ok: true };
      for (const groupId of groupIds) {
        result = get().dissolveTrackGroup(groupId);
        if (!result.ok) return result;
      }
      set({ selectedTrackGroupIds: new Set() });
      return result;
    }
    const { trackIds } = selectedGroupingItems(state);
    const grouped = trackIds.filter(id => state.tracks.find(track => track.id === id)?.trackGroupId);
    if (grouped.length === 0) return { ok: false, error: 'Select a group or grouped tracks to ungroup.' };
    return get().removeTracksFromTrackGroups(grouped);
  },
});

const guardedStores = new WeakSet<object>();

/**
 * Keeps the group layout valid whatever edited the tracks (track removal, AI
 * tools, paste, other slices) and clears the track header selection as soon as
 * clips get selected, so Ctrl+G acts on what the user selected last.
 */
export function installTrackGroupStoreGuards(store: Pick<StoreApi<TimelineStore>, 'getState' | 'setState' | 'subscribe'>): void {
  if (guardedStores.has(store)) return;
  guardedStores.add(store);
  let previousTracks = store.getState().tracks;
  let previousGroups = store.getState().trackGroups;
  publishTrackGroupsForLockChecks(previousGroups);
  let previousClipSelection = store.getState().selectedClipIds;
  store.subscribe((state) => {
    if (state.tracks !== previousTracks || state.trackGroups !== previousGroups) {
      previousTracks = state.tracks;
      previousGroups = state.trackGroups;
      publishTrackGroupsForLockChecks(state.trackGroups);
      const hasGroupData = state.trackGroups.length > 0 || state.tracks.some(track => track.trackGroupId !== undefined);
      if (hasGroupData) {
        const normalized = normalizeTrackGroupLayout(state.tracks, state.trackGroups);
        if (normalized.tracks !== state.tracks || normalized.trackGroups !== state.trackGroups) {
          previousTracks = normalized.tracks;
          previousGroups = normalized.trackGroups;
          publishTrackGroupsForLockChecks(normalized.trackGroups);
          store.setState({ tracks: normalized.tracks, trackGroups: normalized.trackGroups });
          return;
        }
      }
    }
    if (state.selectedClipIds !== previousClipSelection) {
      previousClipSelection = state.selectedClipIds;
      if (state.selectedClipIds.size > 0 && (state.selectedTrackIds.size > 0 || state.selectedTrackGroupIds.size > 0)) {
        store.setState({ selectedTrackIds: new Set(), selectedTrackGroupIds: new Set() });
      }
    }
  });
}
