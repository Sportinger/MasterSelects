// Drop of a dragged track or group header onto another header row. Plain
// track-on-track drops keep using reorderTrack (which also adopts the target's
// group); anything involving a group header goes through moveTrackGroupItems.

import { useTimelineStore } from '../../../stores/timeline';
import type { TrackGroupDestination } from '../../../stores/timeline/trackGroups/trackGroupModel';
import { trackGroupIdFromRowId } from '../../../types/trackGroup';
import { Logger } from '../../../services/logger';

const log = Logger.create('TrackGroupDrop');

export type TrackRowDropZone = 'before' | 'after' | 'into';

/** Where on a target header the pointer is: groups accept drops into them. */
export function resolveTrackRowDropZone(targetRowId: string, pointerY: number, rect: { top: number; height: number }): TrackRowDropZone {
  if (trackGroupIdFromRowId(targetRowId)) {
    return pointerY < rect.top + rect.height * 0.3 ? 'before' : 'into';
  }
  return pointerY > rect.top + rect.height / 2 ? 'after' : 'before';
}

export function applyTrackRowDrop(sourceRowId: string, targetRowId: string, zone: TrackRowDropZone): void {
  const store = useTimelineStore.getState();
  const sourceGroupId = trackGroupIdFromRowId(sourceRowId);
  const targetGroupId = trackGroupIdFromRowId(targetRowId);
  if (!sourceGroupId && !targetGroupId) {
    store.reorderTrack(sourceRowId, targetRowId, zone === 'after');
    return;
  }
  let destination: TrackGroupDestination;
  if (targetGroupId) {
    const targetGroup = store.trackGroups.find(group => group.id === targetGroupId);
    if (!targetGroup) return;
    destination = zone === 'into'
      ? { parentGroupId: targetGroupId }
      : {
          parentGroupId: targetGroup.parentGroupId ?? null,
          anchor: { id: targetGroupId, kind: 'group', placeBelow: zone === 'after' },
        };
  } else {
    const targetTrack = store.tracks.find(track => track.id === targetRowId);
    if (!targetTrack) return;
    destination = {
      parentGroupId: targetTrack.trackGroupId ?? null,
      anchor: { id: targetRowId, kind: 'track', placeBelow: zone === 'after' },
    };
  }
  const result = store.moveTrackGroupItems(
    sourceGroupId ? { groupIds: [sourceGroupId] } : { trackIds: [sourceRowId] },
    destination,
  );
  if (!result.ok) log.warn('Track group drop rejected', { error: result.error });
}
