// Track list and track groups as a timeline load sets them. Data saved before
// track groups has none; dangling group references are dropped. The track
// header selection always starts empty.

import type { TimelineTrack } from '../../../types/timeline';
import type { TimelineTrackGroup } from '../../../types/trackGroup';
import { normalizeTrackGroupLayout } from '../trackGroups/trackGroupModel';

export function restoreTrackLayoutState(
  tracks: readonly TimelineTrack[],
  trackGroups?: readonly TimelineTrackGroup[],
) {
  const layout = normalizeTrackGroupLayout(
    tracks.map(track => ({ ...track })),
    (trackGroups ?? []).map(group => ({ ...group })),
  );
  return {
    tracks: layout.tracks,
    trackGroups: layout.trackGroups,
    selectedTrackIds: new Set<string>(),
    selectedTrackGroupIds: new Set<string>(),
  };
}
