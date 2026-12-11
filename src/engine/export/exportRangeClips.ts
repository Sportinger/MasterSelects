import type { MediaFile } from '../../stores/mediaStore/types';
import type { TimelineClip, TimelineTrack } from '../../stores/timeline/types';
import {
  DEFAULT_TRANSITION_PLACEMENT,
  findTransitionPlansOverlappingRange,
} from '../../stores/timeline/editOperations/transitionPlanner';
import { createTransitionMediaDurationResolver } from '../../stores/timeline/editOperations/transitionMediaDurationResolver';

function overlapsRange(clip: TimelineClip, startTime: number, endTime: number): boolean {
  return clip.startTime < endTime && clip.startTime + clip.duration > startTime;
}

/**
 * Ids of the clips an export range shows only through a transition: both participants
 * of every transition whose body overlaps [startTime, endTime). A range that starts in
 * the second half of a crossfade still draws the outgoing clip, although its own span
 * ended before the range; the export must prepare its source like any other.
 */
export function collectTransitionParticipantIdsInRange(input: {
  clips: readonly TimelineClip[];
  trackIds: ReadonlySet<string>;
  mediaFiles: readonly MediaFile[];
  startTime: number;
  endTime: number;
}): Set<string> {
  const ids = new Set<string>();
  const plans = findTransitionPlansOverlappingRange({
    clips: input.clips,
    trackIds: input.trackIds,
    startTime: input.startTime,
    endTime: input.endTime,
    placement: DEFAULT_TRANSITION_PLACEMENT,
    edgePolicy: 'hold',
    getMediaDuration: createTransitionMediaDurationResolver(input.mediaFiles),
  });
  for (const { outgoingClip, incomingClip } of plans) {
    if (input.trackIds.has(incomingClip.trackId)) {
      ids.add(outgoingClip.id);
      ids.add(incomingClip.id);
    }
  }
  return ids;
}

/**
 * The clips on the given tracks that draw at any time in [startTime, endTime): clips whose
 * own span overlaps the range, and transition participants whose transition overlaps it.
 * Keeps the order of `clips`.
 */
export function collectClipsVisibleInExportRange(input: {
  clips: readonly TimelineClip[];
  trackIds: ReadonlySet<string>;
  mediaFiles: readonly MediaFile[];
  startTime: number;
  endTime: number;
}): TimelineClip[] {
  const participants = collectTransitionParticipantIdsInRange(input);
  return input.clips.filter(clip =>
    input.trackIds.has(clip.trackId) &&
    (overlapsRange(clip, input.startTime, input.endTime) || participants.has(clip.id)),
  );
}

export function visibleVideoTrackIds(tracks: readonly TimelineTrack[]): Set<string> {
  return new Set(tracks.filter(track => track.type === 'video' && track.visible).map(track => track.id));
}
