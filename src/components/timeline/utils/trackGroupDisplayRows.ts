// Rows the timeline shows for one track section once track groups are folded
// in: a header row per group (a pseudo track with id `trackgroup:<id>`), then
// its members unless the group is collapsed. The pseudo rows have no clips, so
// every existing height/offset walk over the section's tracks keeps working.

import type { TimelineClip, TimelineTrack } from '../../../types/timeline';
import { trackGroupRowId, type TimelineTrackGroup } from '../../../types/trackGroup';
import { getTrackGroupChain, indexTrackGroups } from '../../../stores/timeline/trackGroups/trackGroupModel';

export const TRACK_GROUP_ROW_HEIGHT = 28;

export interface TrackGroupRowInfo {
  group: TimelineTrackGroup;
  depth: number;
  /** Every track inside the group (nested groups included), in track order. */
  trackIds: string[];
  /** Direct child count (tracks and groups) for the header badge. */
  childCount: number;
  collapsed: boolean;
}

export interface TrackGroupMemberInfo {
  depth: number;
  /** Innermost enclosing group. */
  groupId: string;
}

export interface TrackGroupDisplay {
  /** Section rows: real tracks interleaved with group pseudo tracks. */
  rows: TimelineTrack[];
  groupRows: Map<string, TrackGroupRowInfo>;
  members: Map<string, TrackGroupMemberInfo>;
}

const EMPTY_DISPLAY_MAPS = {
  groupRows: new Map<string, TrackGroupRowInfo>(),
  members: new Map<string, TrackGroupMemberInfo>(),
};

interface DisplayNode {
  group: TimelineTrackGroup | null;
  children: Array<DisplayNode | TimelineTrack>;
  trackIds: string[];
}

function isDisplayNode(value: DisplayNode | TimelineTrack): value is DisplayNode {
  return 'children' in value;
}

export function createTrackGroupRowTrack(group: TimelineTrackGroup, sectionType: TimelineTrack['type']): TimelineTrack {
  return {
    id: trackGroupRowId(group.id),
    name: group.name,
    type: sectionType === 'video' ? 'video' : 'audio',
    height: TRACK_GROUP_ROW_HEIGHT,
    labelColor: group.labelColor,
    muted: false,
    visible: true,
    solo: false,
  };
}

export function buildTrackGroupDisplay(
  sectionTracks: TimelineTrack[],
  trackGroups: readonly TimelineTrackGroup[] | undefined,
): TrackGroupDisplay {
  if (!trackGroups?.length || !sectionTracks.some(track => track.trackGroupId)) {
    return { rows: sectionTracks, ...EMPTY_DISPLAY_MAPS };
  }
  const groupsById = indexTrackGroups(trackGroups);
  const root: DisplayNode = { group: null, children: [], trackIds: [] };
  const nodes = new Map<string, DisplayNode>();
  for (const track of sectionTracks) {
    let node = root;
    for (const groupId of getTrackGroupChain(track.trackGroupId, groupsById)) {
      let child = nodes.get(groupId);
      if (!child) {
        child = { group: groupsById.get(groupId)!, children: [], trackIds: [] };
        nodes.set(groupId, child);
        node.children.push(child);
      }
      child.trackIds.push(track.id);
      node = child;
    }
    node.children.push(track);
  }

  const rows: TimelineTrack[] = [];
  const groupRows = new Map<string, TrackGroupRowInfo>();
  const members = new Map<string, TrackGroupMemberInfo>();
  const visit = (node: DisplayNode, depth: number) => {
    for (const child of node.children) {
      if (!isDisplayNode(child)) {
        rows.push(child);
        if (node.group) members.set(child.id, { depth, groupId: node.group.id });
        continue;
      }
      const group = child.group!;
      const rowTrack = createTrackGroupRowTrack(group, sectionTracks[0]?.type ?? 'video');
      const collapsed = group.collapsed === true;
      rows.push(rowTrack);
      groupRows.set(rowTrack.id, {
        group,
        depth,
        trackIds: child.trackIds,
        childCount: child.children.length,
        collapsed,
      });
      if (!collapsed) visit(child, depth + 1);
    }
  };
  visit(root, 0);
  return { rows, groupRows, members };
}

/**
 * The timeline's view track list with group header rows folded in, per
 * section. Returns the given list itself while no group shows anything, so
 * timelines without groups render exactly as before.
 */
export function buildTrackGroupViewTracks(
  viewTracks: TimelineTrack[],
  trackGroups: readonly TimelineTrackGroup[] | undefined,
): TimelineTrack[] {
  if (!trackGroups?.length) return viewTracks;
  const videoTracks = viewTracks.filter(track => track.type === 'video');
  const audioTracks = viewTracks.filter(track => track.type !== 'video');
  const video = buildTrackGroupDisplay(videoTracks, trackGroups);
  const audio = buildTrackGroupDisplay(audioTracks, trackGroups);
  if (video.rows === videoTracks && audio.rows === audioTracks) return viewTracks;
  return [...video.rows, ...audio.rows];
}

export interface TrackGroupSummaryBar {
  start: number;
  end: number;
  clipCount: number;
}

/** Merges the clips of the given tracks into non-overlapping time spans. */
export function buildTrackGroupSummaryBars(clips: readonly TimelineClip[], trackIds: readonly string[]): TrackGroupSummaryBar[] {
  const memberIds = new Set(trackIds);
  const spans = clips
    .filter(clip => memberIds.has(clip.trackId) && clip.duration > 0)
    .map(clip => ({ start: clip.startTime, end: clip.startTime + clip.duration }))
    .toSorted((a, b) => a.start - b.start);
  const bars: TrackGroupSummaryBar[] = [];
  for (const span of spans) {
    const last = bars.at(-1);
    if (last && span.start <= last.end + 1e-6) {
      last.end = Math.max(last.end, span.end);
      last.clipCount += 1;
    } else {
      bars.push({ ...span, clipCount: 1 });
    }
  }
  return bars;
}
