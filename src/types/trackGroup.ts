// Track groups: pure organisation of the timeline's track list (like folders in
// After Effects or group tracks in Ableton). A group holds a contiguous block of
// tracks of one section (video, or the audio section with audio/MIDI/score) and
// may contain further groups. The render order stays the track order.

import type { LabelColor } from '../stores/mediaStore/types';

export interface TimelineTrackGroup {
  id: string;
  name: string;
  /** Enclosing group; absent for a top-level group. */
  parentGroupId?: string;
  /** Collapsed groups show one summary row instead of their tracks. */
  collapsed?: boolean;
  labelColor?: LabelColor;
  /** Eye of a video group. `false` hides every contained track; absent = shown. */
  visible?: boolean;
  /** Mute of an audio-section group. Combined with each track's own mute. */
  muted?: boolean;
  /** Solo of the group: every contained track counts as soloed. */
  solo?: boolean;
  /** Lock of the group: every contained track counts as locked. */
  locked?: boolean;
  /**
   * Free run of a video group: its clips play on the group's own looping clock over the group's
   * content range instead of the playhead, also while the timeline is paused. Preview only.
   */
  freeRun?: boolean;
}

/** Id prefix of the header row a group occupies in the timeline track list. */
export const TRACK_GROUP_ROW_ID_PREFIX = 'trackgroup:';

export function trackGroupRowId(groupId: string): string {
  return `${TRACK_GROUP_ROW_ID_PREFIX}${groupId}`;
}

export function isTrackGroupRowId(id: string | null | undefined): id is string {
  return typeof id === 'string' && id.startsWith(TRACK_GROUP_ROW_ID_PREFIX);
}

export function trackGroupIdFromRowId(rowId: string): string | null {
  return isTrackGroupRowId(rowId) ? rowId.slice(TRACK_GROUP_ROW_ID_PREFIX.length) : null;
}
