// Track group (folder) tool handlers.

import { useTimelineStore } from '../../../stores/timeline';
import type { LabelColor } from '../../../stores/mediaStore/types';
import type { TrackGroupDestination } from '../../../stores/timeline/trackGroups/trackGroupModel';
import type { TimelineTrack } from '../../../types/timeline';
import type { TimelineTrackGroup } from '../../../types/trackGroup';
import type { ToolResult } from '../types';

type TimelineStore = ReturnType<typeof useTimelineStore.getState>;

const LABEL_COLORS: ReadonlySet<string> = new Set([
  'none', 'red', 'yellow', 'blue', 'green', 'purple', 'orange', 'pink',
  'cyan', 'brown', 'lavender', 'peach', 'seafoam', 'fuchsia', 'tan', 'aqua',
]);

/** Groups as getTimelineState reports them: tree links plus direct members. */
export function describeTrackGroups(tracks: readonly TimelineTrack[], trackGroups: readonly TimelineTrackGroup[]) {
  return trackGroups.map((group) => {
    const firstTrack = tracks.find(track => track.trackGroupId === group.id);
    return {
      id: group.id,
      name: group.name,
      parentGroupId: group.parentGroupId ?? null,
      section: firstTrack ? (firstTrack.type === 'video' ? 'video' : 'audio') : null,
      collapsed: group.collapsed === true,
      visible: group.visible !== false,
      muted: group.muted === true,
      solo: group.solo === true,
      locked: group.locked === true,
      freeRun: group.freeRun === true,
      labelColor: group.labelColor ?? 'none',
      trackIds: tracks.filter(track => track.trackGroupId === group.id).map(track => track.id),
      childGroupIds: trackGroups.filter(child => child.parentGroupId === group.id).map(child => child.id),
    };
  });
}

function stringList(value: unknown, field: string): string[] | { error: string } {
  if (value === undefined) return [];
  if (!Array.isArray(value) || value.some(item => typeof item !== 'string' || !item)) {
    return { error: `${field} must be an array of IDs.` };
  }
  return value as string[];
}

function groupsResult(extra: Record<string, unknown>): ToolResult {
  const state = useTimelineStore.getState();
  return {
    success: true,
    data: { ...extra, trackGroups: describeTrackGroups(state.tracks, state.trackGroups) },
  };
}

export async function handleCreateTrackGroup(args: Record<string, unknown>, store: TimelineStore): Promise<ToolResult> {
  const trackIds = stringList(args.trackIds, 'trackIds');
  if ('error' in trackIds) return { success: false, error: trackIds.error };
  const groupIds = stringList(args.groupIds, 'groupIds');
  if ('error' in groupIds) return { success: false, error: groupIds.error };
  if (trackIds.length === 0 && groupIds.length === 0) return { success: false, error: 'Give trackIds (or groupIds) to group.' };
  if (args.labelColor !== undefined && !LABEL_COLORS.has(String(args.labelColor))) {
    return { success: false, error: `Unknown labelColor: ${String(args.labelColor)}` };
  }
  if (args.parentGroupId !== undefined && args.parentGroupId !== null && typeof args.parentGroupId !== 'string') {
    return { success: false, error: 'parentGroupId must be a group ID or null.' };
  }
  const result = store.createTrackGroup({ trackIds, groupIds }, {
    ...(typeof args.name === 'string' ? { name: args.name } : {}),
    ...(args.parentGroupId !== undefined ? { parentGroupId: args.parentGroupId as string | null } : {}),
    ...(args.collapsed === true ? { collapsed: true } : {}),
    ...(args.labelColor !== undefined ? { labelColor: args.labelColor as LabelColor } : {}),
  });
  if (!result.ok) return { success: false, error: result.error };
  return groupsResult({ groupId: result.groupId });
}

export async function handleSetTrackGroupCollapsed(args: Record<string, unknown>, store: TimelineStore): Promise<ToolResult> {
  const groupId = typeof args.groupId === 'string' ? args.groupId : '';
  if (typeof args.collapsed !== 'boolean') return { success: false, error: 'collapsed must be true or false.' };
  const result = store.setTrackGroupCollapsed(groupId, args.collapsed);
  if (!result.ok) return { success: false, error: result.error };
  return groupsResult({ groupId, collapsed: args.collapsed });
}

export async function handleMoveTracksToGroup(args: Record<string, unknown>, store: TimelineStore): Promise<ToolResult> {
  if (args.groupId !== null && typeof args.groupId !== 'string') {
    return { success: false, error: 'groupId must be a group ID or null for the top level.' };
  }
  const trackIds = stringList(args.trackIds, 'trackIds');
  if ('error' in trackIds) return { success: false, error: trackIds.error };
  const groupIds = stringList(args.groupIds, 'groupIds');
  if ('error' in groupIds) return { success: false, error: groupIds.error };
  if (trackIds.length === 0 && groupIds.length === 0) return { success: false, error: 'Give trackIds and/or groupIds to move.' };
  if (args.beforeId !== undefined && args.afterId !== undefined) {
    return { success: false, error: 'Give beforeId or afterId, not both.' };
  }
  const anchorId = typeof args.beforeId === 'string' ? args.beforeId : typeof args.afterId === 'string' ? args.afterId : null;
  const destination: TrackGroupDestination = { parentGroupId: args.groupId };
  if (anchorId) {
    const isGroup = store.trackGroups.some(group => group.id === anchorId);
    destination.anchor = { id: anchorId, kind: isGroup ? 'group' : 'track', placeBelow: typeof args.afterId === 'string' };
  }
  const result = store.moveTrackGroupItems({ trackIds, groupIds }, destination);
  if (!result.ok) return { success: false, error: result.error };
  return groupsResult({ groupId: args.groupId });
}

export async function handleUngroupTracks(args: Record<string, unknown>, store: TimelineStore): Promise<ToolResult> {
  if (typeof args.groupId === 'string' && args.groupId) {
    const result = store.dissolveTrackGroup(args.groupId);
    if (!result.ok) return { success: false, error: result.error };
    return groupsResult({ dissolvedGroupId: args.groupId });
  }
  const trackIds = stringList(args.trackIds, 'trackIds');
  if ('error' in trackIds) return { success: false, error: trackIds.error };
  if (trackIds.length === 0) return { success: false, error: 'Give groupId to dissolve a group or trackIds to take tracks out.' };
  const result = store.removeTracksFromTrackGroups(trackIds);
  if (!result.ok) return { success: false, error: result.error };
  return groupsResult({ ungroupedTrackIds: trackIds });
}

export async function handleRenameTrackGroup(args: Record<string, unknown>, store: TimelineStore): Promise<ToolResult> {
  const groupId = typeof args.groupId === 'string' ? args.groupId : '';
  const result = store.renameTrackGroup(groupId, typeof args.name === 'string' ? args.name : '');
  if (!result.ok) return { success: false, error: result.error };
  return groupsResult({ groupId });
}

export async function handleSetTrackGroupState(args: Record<string, unknown>, store: TimelineStore): Promise<ToolResult> {
  const groupId = typeof args.groupId === 'string' ? args.groupId : '';
  if (!store.trackGroups.some(group => group.id === groupId)) return { success: false, error: `Track group not found: ${groupId}` };
  const switches = ['visible', 'muted', 'solo', 'locked', 'freeRun'] as const;
  for (const key of switches) {
    if (args[key] !== undefined && typeof args[key] !== 'boolean') return { success: false, error: `${key} must be true or false.` };
  }
  if (args.labelColor !== undefined && !LABEL_COLORS.has(String(args.labelColor))) {
    return { success: false, error: `Unknown labelColor: ${String(args.labelColor)}` };
  }
  if (switches.every(key => args[key] === undefined) && args.labelColor === undefined) {
    return { success: false, error: 'Give at least one of visible, muted, solo, locked, freeRun, labelColor.' };
  }
  if (typeof args.freeRun === 'boolean') {
    const freeRunResult = store.setTrackGroupFreeRun(groupId, args.freeRun);
    if (!freeRunResult.ok) return { success: false, error: freeRunResult.error };
  }
  const state = useTimelineStore.getState();
  if (typeof args.visible === 'boolean') state.setTrackGroupVisible(groupId, args.visible);
  if (typeof args.muted === 'boolean') state.setTrackGroupMuted(groupId, args.muted);
  if (typeof args.solo === 'boolean') state.setTrackGroupSolo(groupId, args.solo);
  if (typeof args.locked === 'boolean') state.setTrackGroupLocked(groupId, args.locked);
  if (args.labelColor !== undefined) state.setTrackGroupLabelColor(groupId, args.labelColor as LabelColor);
  return groupsResult({ groupId });
}
