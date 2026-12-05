// Track group tree: pure functions over (tracks, trackGroups).
//
// The track array stays the single source of the render order. A group owns a
// contiguous block of that array (its direct tracks plus the blocks of its child
// groups); `normalizeTrackGroupLayout` restores that invariant after any edit by
// pulling stray members up to the group's first track, which keeps the order of
// everything else unchanged.

import type { TimelineTrack } from '../../../types/timeline';
import type { TimelineTrackGroup } from '../../../types/trackGroup';

export type TrackGroupSection = 'video' | 'audio';

export interface TrackGroupLayout {
  tracks: TimelineTrack[];
  trackGroups: TimelineTrackGroup[];
}

export function trackGroupSectionOf(track: Pick<TimelineTrack, 'type'>): TrackGroupSection {
  return track.type === 'video' ? 'video' : 'audio';
}

export function indexTrackGroups(groups: readonly TimelineTrackGroup[]): Map<string, TimelineTrackGroup> {
  return new Map(groups.map(group => [group.id, group]));
}

/** Ancestors of a group, outermost first, ending with the group itself. Stops at cycles. */
export function getTrackGroupChain(
  groupId: string | undefined,
  groupsById: ReadonlyMap<string, TimelineTrackGroup>,
): string[] {
  const chain: string[] = [];
  const seen = new Set<string>();
  let current = groupId ? groupsById.get(groupId) : undefined;
  while (current && !seen.has(current.id)) {
    seen.add(current.id);
    chain.unshift(current.id);
    current = current.parentGroupId ? groupsById.get(current.parentGroupId) : undefined;
  }
  return chain;
}

export function isTrackGroupDescendant(
  groupId: string,
  ancestorId: string,
  groupsById: ReadonlyMap<string, TimelineTrackGroup>,
): boolean {
  return getTrackGroupChain(groupId, groupsById).includes(ancestorId);
}

/** Track ids inside a group (directly or in nested groups), in track order. */
export function getTrackGroupTrackIds(
  groupId: string,
  tracks: readonly TimelineTrack[],
  groupsById: ReadonlyMap<string, TimelineTrackGroup>,
): string[] {
  return tracks
    .filter(track => getTrackGroupChain(track.trackGroupId, groupsById).includes(groupId))
    .map(track => track.id);
}

interface TreeGroupNode {
  id: string;
  children: Array<TreeGroupNode | TimelineTrack>;
}

function isTreeGroupNode(value: TreeGroupNode | TimelineTrack): value is TreeGroupNode {
  return 'children' in value;
}

/** Tracks in group-contiguous order: each group sits at its first member's position. */
function flattenTrackGroupTree(
  tracks: readonly TimelineTrack[],
  groupsById: ReadonlyMap<string, TimelineTrackGroup>,
): TimelineTrack[] {
  const root: TreeGroupNode = { id: '', children: [] };
  const nodes = new Map<string, TreeGroupNode>();
  for (const track of tracks) {
    let node = root;
    for (const groupId of getTrackGroupChain(track.trackGroupId, groupsById)) {
      let child = nodes.get(groupId);
      if (!child) {
        child = { id: groupId, children: [] };
        nodes.set(groupId, child);
        node.children.push(child);
      }
      node = child;
    }
    node.children.push(track);
  }
  const ordered: TimelineTrack[] = [];
  const visit = (node: TreeGroupNode) => {
    for (const child of node.children) {
      if (isTreeGroupNode(child)) visit(child);
      else ordered.push(child);
    }
  };
  visit(root);
  return ordered;
}

function sameItems<T>(left: readonly T[], right: readonly T[]): boolean {
  return left.length === right.length && left.every((item, index) => item === right[index]);
}

/**
 * Repairs references, cycles, mixed sections, empty groups and broken
 * contiguity. Returns the given arrays unchanged when nothing needed repair.
 */
export function normalizeTrackGroupLayout(
  tracks: TimelineTrack[],
  trackGroups: TimelineTrackGroup[] | undefined,
): TrackGroupLayout {
  const inputGroups = trackGroups ?? [];
  if (inputGroups.length === 0 && !tracks.some(track => track.trackGroupId !== undefined)) {
    return { tracks, trackGroups: trackGroups ?? [] };
  }

  // 1. Unique groups; parents must exist and must not close a cycle.
  const uniqueGroups: TimelineTrackGroup[] = [];
  const knownIds = new Set<string>();
  for (const group of inputGroups) {
    if (!group || typeof group.id !== 'string' || !group.id || knownIds.has(group.id)) continue;
    knownIds.add(group.id);
    uniqueGroups.push(group);
  }
  let groupsById = indexTrackGroups(uniqueGroups);
  let groups = uniqueGroups.map((group) => {
    if (group.parentGroupId === undefined) return group;
    const parentExists = groupsById.has(group.parentGroupId);
    const closesCycle = parentExists && getTrackGroupChain(group.parentGroupId, groupsById).includes(group.id);
    if (parentExists && !closesCycle) return group;
    const { parentGroupId: _dropped, ...rest } = group;
    return rest;
  });
  groupsById = indexTrackGroups(groups);

  // 2. Track references must exist; a group's tracks share the section of its first track.
  const groupSection = new Map<string, TrackGroupSection>();
  let nextTracks = tracks.map((track) => {
    if (track.trackGroupId === undefined) return track;
    const chain = getTrackGroupChain(track.trackGroupId, groupsById);
    const section = trackGroupSectionOf(track);
    const fits = chain.length > 0 && chain.every(groupId => (groupSection.get(groupId) ?? section) === section);
    if (fits) {
      for (const groupId of chain) if (!groupSection.has(groupId)) groupSection.set(groupId, section);
      return track;
    }
    const { trackGroupId: _dropped, ...rest } = track;
    return rest as TimelineTrack;
  });

  // 3. Groups without any track disappear.
  const usedGroupIds = new Set<string>();
  for (const track of nextTracks) {
    for (const groupId of getTrackGroupChain(track.trackGroupId, groupsById)) usedGroupIds.add(groupId);
  }
  groups = groups.filter(group => usedGroupIds.has(group.id));

  // 4. Contiguous blocks.
  nextTracks = flattenTrackGroupTree(nextTracks, groupsById);

  return {
    tracks: sameItems(nextTracks, tracks) ? tracks : nextTracks,
    trackGroups: trackGroups && sameItems(groups, trackGroups) ? trackGroups : groups,
  };
}

// ---------------------------------------------------------------------------
// Edits

export interface TrackGroupItems {
  trackIds?: readonly string[];
  groupIds?: readonly string[];
}

export interface TrackGroupDestination {
  /** Group that receives the items; null = top level of the section. */
  parentGroupId: string | null;
  /** Item (track id or group id) the moved block is placed next to. */
  anchor?: { id: string; kind: 'track' | 'group'; placeBelow: boolean };
}

export type TrackGroupEditResult =
  | ({ ok: true } & TrackGroupLayout)
  | { ok: false; error: string };

interface ResolvedItems {
  trackIds: string[];
  groupIds: string[];
  /** All tracks that move, in track order. */
  movingTrackIds: string[];
  section: TrackGroupSection;
}

function resolveItems(
  layout: TrackGroupLayout,
  items: TrackGroupItems,
  groupsById: ReadonlyMap<string, TimelineTrackGroup>,
): ResolvedItems | { error: string } {
  const trackById = new Map(layout.tracks.map(track => [track.id, track]));
  const requestedGroups = [...new Set(items.groupIds ?? [])];
  const requestedTracks = [...new Set(items.trackIds ?? [])];
  for (const id of requestedGroups) if (!groupsById.has(id)) return { error: `Track group not found: ${id}` };
  for (const id of requestedTracks) if (!trackById.has(id)) return { error: `Track not found: ${id}` };
  // A group or track inside another moving group moves with it.
  const groupIds = requestedGroups.filter(id =>
    !getTrackGroupChain(groupsById.get(id)?.parentGroupId, groupsById).some(ancestor => requestedGroups.includes(ancestor)));
  const trackIds = requestedTracks.filter(id =>
    !getTrackGroupChain(trackById.get(id)?.trackGroupId, groupsById).some(ancestor => groupIds.includes(ancestor)));
  const moving = new Set(trackIds);
  for (const groupId of groupIds) {
    for (const id of getTrackGroupTrackIds(groupId, layout.tracks, groupsById)) moving.add(id);
  }
  const movingTrackIds = layout.tracks.filter(track => moving.has(track.id)).map(track => track.id);
  if (movingTrackIds.length === 0) return { error: 'No tracks to group.' };
  const sections = new Set(movingTrackIds.map(id => trackGroupSectionOf(trackById.get(id)!)));
  if (sections.size > 1) return { error: 'Video tracks and audio tracks cannot share a group.' };
  return { trackIds, groupIds, movingTrackIds, section: [...sections][0] };
}

/** Insert index for a block that is placed next to `anchorTrackIds` within `remaining`. */
function anchorInsertIndex(remaining: readonly TimelineTrack[], anchorTrackIds: readonly string[], placeBelow: boolean): number | null {
  const anchorSet = new Set(anchorTrackIds);
  let first = -1;
  let last = -1;
  remaining.forEach((track, index) => {
    if (!anchorSet.has(track.id)) return;
    if (first < 0) first = index;
    last = index;
  });
  if (first < 0) return null;
  return placeBelow ? last + 1 : first;
}

function reinsert(tracks: readonly TimelineTrack[], movingTrackIds: readonly string[], insertIndex: (remaining: TimelineTrack[]) => number): TimelineTrack[] {
  const moving = new Set(movingTrackIds);
  const movingTracks = tracks.filter(track => moving.has(track.id));
  const remaining = tracks.filter(track => !moving.has(track.id));
  const index = Math.max(0, Math.min(remaining.length, insertIndex(remaining)));
  return [...remaining.slice(0, index), ...movingTracks, ...remaining.slice(index)];
}

/** Index the first moving track would have among the remaining tracks (keeps its place). */
function stayIndex(tracks: readonly TimelineTrack[], movingTrackIds: readonly string[]): number {
  const moving = new Set(movingTrackIds);
  const first = tracks.findIndex(track => moving.has(track.id));
  return tracks.slice(0, Math.max(0, first)).filter(track => !moving.has(track.id)).length;
}

function assignParent(
  layout: TrackGroupLayout,
  trackIds: readonly string[],
  groupIds: readonly string[],
  parentGroupId: string | null,
): TrackGroupLayout {
  const trackSet = new Set(trackIds);
  const groupSet = new Set(groupIds);
  return {
    tracks: layout.tracks.map((track) => {
      if (!trackSet.has(track.id)) return track;
      if (parentGroupId) return track.trackGroupId === parentGroupId ? track : { ...track, trackGroupId: parentGroupId };
      if (track.trackGroupId === undefined) return track;
      const { trackGroupId: _removed, ...rest } = track;
      return rest as TimelineTrack;
    }),
    trackGroups: layout.trackGroups.map((group) => {
      if (!groupSet.has(group.id)) return group;
      if (parentGroupId) return group.parentGroupId === parentGroupId ? group : { ...group, parentGroupId };
      if (group.parentGroupId === undefined) return group;
      const { parentGroupId: _removed, ...rest } = group;
      return rest;
    }),
  };
}

function finish(layout: TrackGroupLayout): TrackGroupEditResult {
  return { ok: true, ...normalizeTrackGroupLayout(layout.tracks, layout.trackGroups) };
}

export function nextTrackGroupName(groups: readonly TimelineTrackGroup[]): string {
  const names = new Set(groups.map(group => group.name));
  let index = groups.length + 1;
  while (names.has(`Group ${index}`)) index += 1;
  return `Group ${index}`;
}

export interface CreateTrackGroupOptions {
  id: string;
  name?: string;
  /** Explicit parent; undefined = the innermost group that already holds all items. */
  parentGroupId?: string | null;
  labelColor?: TimelineTrackGroup['labelColor'];
  collapsed?: boolean;
}

/** Wraps tracks and groups into a new group placed where the first of them was. */
export function createTrackGroupInLayout(
  layout: TrackGroupLayout,
  items: TrackGroupItems,
  options: CreateTrackGroupOptions,
): TrackGroupEditResult & { groupId?: string } {
  const groupsById = indexTrackGroups(layout.trackGroups);
  if (groupsById.has(options.id)) return { ok: false, error: `Track group already exists: ${options.id}` };
  const resolved = resolveItems(layout, items, groupsById);
  if ('error' in resolved) return { ok: false, error: resolved.error };
  const trackById = new Map(layout.tracks.map(track => [track.id, track]));

  let parentGroupId: string | null;
  if (options.parentGroupId !== undefined) {
    parentGroupId = options.parentGroupId;
    if (parentGroupId !== null && !groupsById.has(parentGroupId)) {
      return { ok: false, error: `Parent track group not found: ${parentGroupId}` };
    }
  } else {
    const chains = [
      ...resolved.trackIds.map(id => getTrackGroupChain(trackById.get(id)?.trackGroupId, groupsById)),
      ...resolved.groupIds.map(id => getTrackGroupChain(groupsById.get(id)?.parentGroupId, groupsById)),
    ];
    const common: string[] = [];
    for (let depth = 0; chains.every(chain => depth < chain.length && chain[depth] === chains[0][depth]); depth += 1) {
      common.push(chains[0][depth]);
    }
    parentGroupId = common.at(-1) ?? null;
  }
  if (parentGroupId && resolved.groupIds.some(id => isTrackGroupDescendant(parentGroupId!, id, groupsById))) {
    return { ok: false, error: 'A group cannot be placed inside itself.' };
  }
  if (parentGroupId) {
    const parentTracks = getTrackGroupTrackIds(parentGroupId, layout.tracks, groupsById);
    const parentSection = parentTracks.length ? trackGroupSectionOf(trackById.get(parentTracks[0])!) : resolved.section;
    if (parentSection !== resolved.section) return { ok: false, error: 'Video tracks and audio tracks cannot share a group.' };
  }

  const group: TimelineTrackGroup = {
    id: options.id,
    name: options.name?.trim() || nextTrackGroupName(layout.trackGroups),
    ...(parentGroupId ? { parentGroupId } : {}),
    ...(options.labelColor && options.labelColor !== 'none' ? { labelColor: options.labelColor } : {}),
    ...(options.collapsed ? { collapsed: true } : {}),
  };
  const placedTracks = reinsert(layout.tracks, resolved.movingTrackIds, remaining => {
    const index = stayIndex(layout.tracks, resolved.movingTrackIds);
    return Math.min(index, remaining.length);
  });
  const result = finish(assignParent(
    { tracks: placedTracks, trackGroups: [...layout.trackGroups, group] },
    resolved.trackIds,
    resolved.groupIds,
    group.id,
  ));
  return result.ok ? { ...result, groupId: group.id } : result;
}

/** Removes a group; its tracks and child groups move up to its parent. */
export function dissolveTrackGroupInLayout(layout: TrackGroupLayout, groupId: string): TrackGroupEditResult {
  const group = layout.trackGroups.find(candidate => candidate.id === groupId);
  if (!group) return { ok: false, error: `Track group not found: ${groupId}` };
  const parentGroupId = group.parentGroupId ?? null;
  const directTracks = layout.tracks.filter(track => track.trackGroupId === groupId).map(track => track.id);
  const directGroups = layout.trackGroups.filter(candidate => candidate.parentGroupId === groupId).map(candidate => candidate.id);
  const reassigned = assignParent(layout, directTracks, directGroups, parentGroupId);
  return finish({ tracks: reassigned.tracks, trackGroups: reassigned.trackGroups.filter(candidate => candidate.id !== groupId) });
}

/** Moves tracks and/or whole groups into a group (or to the top level) at an optional anchor. */
export function moveTrackGroupItemsInLayout(
  layout: TrackGroupLayout,
  items: TrackGroupItems,
  destination: TrackGroupDestination,
): TrackGroupEditResult {
  const groupsById = indexTrackGroups(layout.trackGroups);
  const resolved = resolveItems(layout, items, groupsById);
  if ('error' in resolved) return { ok: false, error: resolved.error };
  const trackById = new Map(layout.tracks.map(track => [track.id, track]));
  const parentGroupId = destination.parentGroupId;
  if (parentGroupId !== null) {
    if (!groupsById.has(parentGroupId)) return { ok: false, error: `Track group not found: ${parentGroupId}` };
    if (resolved.groupIds.some(id => isTrackGroupDescendant(parentGroupId, id, groupsById))) {
      return { ok: false, error: 'A group cannot be placed inside itself.' };
    }
    const parentTracks = getTrackGroupTrackIds(parentGroupId, layout.tracks, groupsById)
      .filter(id => !resolved.movingTrackIds.includes(id));
    if (parentTracks.length && trackGroupSectionOf(trackById.get(parentTracks[0])!) !== resolved.section) {
      return { ok: false, error: 'Video tracks and audio tracks cannot share a group.' };
    }
  }

  let anchorTrackIds: string[] | null = null;
  if (destination.anchor) {
    const { id, kind } = destination.anchor;
    if (kind === 'group') {
      if (!groupsById.has(id)) return { ok: false, error: `Track group not found: ${id}` };
      if (resolved.groupIds.some(movingId => isTrackGroupDescendant(id, movingId, groupsById))) {
        return { ok: false, error: 'A group cannot be placed inside itself.' };
      }
      anchorTrackIds = getTrackGroupTrackIds(id, layout.tracks, groupsById);
    } else {
      const anchorTrack = trackById.get(id);
      if (!anchorTrack) return { ok: false, error: `Track not found: ${id}` };
      if (trackGroupSectionOf(anchorTrack) !== resolved.section) {
        return { ok: false, error: 'Video tracks and audio tracks cannot share a group.' };
      }
      anchorTrackIds = [id];
    }
    anchorTrackIds = anchorTrackIds.filter(trackId => !resolved.movingTrackIds.includes(trackId));
  }

  const placedTracks = reinsert(layout.tracks, resolved.movingTrackIds, (remaining) => {
    if (anchorTrackIds && destination.anchor) {
      const index = anchorInsertIndex(remaining, anchorTrackIds, destination.anchor.placeBelow);
      if (index !== null) return index;
    }
    if (!destination.anchor && parentGroupId) {
      const parentTrackIds = getTrackGroupTrackIds(parentGroupId, remaining, groupsById);
      const index = anchorInsertIndex(remaining, parentTrackIds, true);
      if (index !== null) return index;
    }
    if (!destination.anchor && parentGroupId === null) {
      // Leaving a group without an anchor: land right after the outermost group that held the items.
      const firstTrack = trackById.get(resolved.movingTrackIds[0]);
      const outermost = getTrackGroupChain(firstTrack?.trackGroupId, groupsById)
        .find(groupId => !resolved.groupIds.includes(groupId));
      if (outermost) {
        const index = anchorInsertIndex(remaining, getTrackGroupTrackIds(outermost, remaining, groupsById), true);
        if (index !== null) return index;
      }
    }
    return stayIndex(layout.tracks, resolved.movingTrackIds);
  });
  return finish(assignParent(
    { tracks: placedTracks, trackGroups: layout.trackGroups },
    resolved.trackIds,
    resolved.groupIds,
    parentGroupId,
  ));
}

/** Takes tracks out of their direct group and places them right below that group. */
export function removeTracksFromGroupsInLayout(layout: TrackGroupLayout, trackIds: readonly string[]): TrackGroupEditResult {
  const trackById = new Map(layout.tracks.map(track => [track.id, track]));
  for (const id of trackIds) if (!trackById.has(id)) return { ok: false, error: `Track not found: ${id}` };
  const byGroup = new Map<string, string[]>();
  for (const track of layout.tracks) {
    if (!trackIds.includes(track.id) || !track.trackGroupId) continue;
    const list = byGroup.get(track.trackGroupId) ?? [];
    list.push(track.id);
    byGroup.set(track.trackGroupId, list);
  }
  let current: TrackGroupLayout = layout;
  for (const [groupId, ids] of byGroup) {
    const group = current.trackGroups.find(candidate => candidate.id === groupId);
    if (!group) continue;
    const result = moveTrackGroupItemsInLayout(current, { trackIds: ids }, {
      parentGroupId: group.parentGroupId ?? null,
      anchor: { id: groupId, kind: 'group', placeBelow: true },
    });
    if (!result.ok) return result;
    current = { tracks: result.tracks, trackGroups: result.trackGroups };
  }
  return finish(current);
}

/** Group ids that a track sits in, innermost last. Unknown groups are ignored. */
export function getTrackGroupChainForTrack(
  track: Pick<TimelineTrack, 'trackGroupId'>,
  groupsById: ReadonlyMap<string, TimelineTrackGroup>,
): string[] {
  return getTrackGroupChain(track.trackGroupId, groupsById);
}
