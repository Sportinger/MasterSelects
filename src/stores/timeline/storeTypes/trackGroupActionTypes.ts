import type { LabelColor } from '../../mediaStore/types';
import type { TrackGroupDestination, TrackGroupItems } from '../trackGroups/trackGroupModel';

export type TrackGroupActionResult =
  | { ok: true; groupId?: string }
  | { ok: false; error: string };

export interface CreateTrackGroupActionOptions {
  name?: string;
  /** undefined = innermost group that already holds all items; null = top level. */
  parentGroupId?: string | null;
  labelColor?: LabelColor;
  collapsed?: boolean;
}

export type TrackRowSelectionMode = 'replace' | 'toggle' | 'range';

export interface TrackGroupActions {
  createTrackGroup: (items: TrackGroupItems, options?: CreateTrackGroupActionOptions) => TrackGroupActionResult;
  dissolveTrackGroup: (groupId: string) => TrackGroupActionResult;
  moveTrackGroupItems: (items: TrackGroupItems, destination: TrackGroupDestination) => TrackGroupActionResult;
  removeTracksFromTrackGroups: (trackIds: readonly string[]) => TrackGroupActionResult;
  renameTrackGroup: (groupId: string, name: string) => TrackGroupActionResult;
  setTrackGroupCollapsed: (groupId: string, collapsed: boolean) => TrackGroupActionResult;
  setTrackGroupLabelColor: (groupId: string, labelColor: LabelColor) => TrackGroupActionResult;
  setTrackGroupVisible: (groupId: string, visible: boolean) => TrackGroupActionResult;
  setTrackGroupMuted: (groupId: string, muted: boolean) => TrackGroupActionResult;
  setTrackGroupSolo: (groupId: string, solo: boolean) => TrackGroupActionResult;
  setTrackGroupLocked: (groupId: string, locked: boolean) => TrackGroupActionResult;
  /** Free run of a video group: its clips play on the group's own looping clock (preview only). */
  setTrackGroupFreeRun: (groupId: string, freeRun: boolean) => TrackGroupActionResult;
  /** Track header selection; row ids are track ids or `trackgroup:<groupId>`. */
  selectTimelineTrackRow: (rowId: string, mode?: TrackRowSelectionMode, orderedRowIds?: readonly string[]) => void;
  clearTimelineTrackRowSelection: () => void;
  /** Ctrl+G: groups the selected track rows, else the tracks of the selected clips. */
  groupSelectedTimelineTracks: () => TrackGroupActionResult;
  /** Ctrl+Shift+G: dissolves selected groups, else takes selected tracks out of their groups. */
  ungroupSelectedTimelineTracks: () => TrackGroupActionResult;
}
