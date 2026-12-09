import type { TimelineClip, TimelineTrack } from '../../../types/timeline';
import { getTrackOverlapPolicy } from '../helpers/overlapPolicy';
import { createOverlapResolution, doTimeRangesOverlap, isCoveredByRange } from './moveLeadResolution';
import { applyResolvedMoveOverlapTrims } from './moveOverlapTrim';
import type { ClipMoveOverlapTrimResolution } from './transactionTypes';

/** What a clip overwrites when it lands at a place: clips to shorten and clips to delete, with their linked partners. */
export function planClipOverwrite(
  clips: readonly TimelineClip[],
  clip: TimelineClip,
  startTime: number,
  trackId: string,
  keepClipIds: ReadonlySet<string>,
): ClipMoveOverlapTrimResolution {
  const overlappedClipIds: string[] = [];
  const trimClipIds = new Set<string>();
  const deleteClipIds = new Set<string>();

  for (const candidate of clips) {
    if (
      candidate.trackId !== trackId ||
      keepClipIds.has(candidate.id) ||
      candidate.id === clip.id ||
      candidate.id === clip.linkedClipId ||
      candidate.linkedClipId === clip.id ||
      !doTimeRangesOverlap(startTime, clip.duration, candidate.startTime, candidate.duration)
    ) {
      continue;
    }

    overlappedClipIds.push(candidate.id);
    const affected = isCoveredByRange(candidate, startTime, clip.duration) ? deleteClipIds : trimClipIds;
    affected.add(candidate.id);
    if (candidate.linkedClipId && !keepClipIds.has(candidate.linkedClipId) && candidate.linkedClipId !== clip.linkedClipId) {
      affected.add(candidate.linkedClipId);
    }
  }

  return createOverlapResolution(true, overlappedClipIds, [...trimClipIds], [...deleteClipIds]);
}

/**
 * The clips as they are once the moving clips have overwritten their own tracks.
 * Sound looks for room in this state: the sound of an overwritten clip is shortened
 * with its picture, so it must not push the moving sound to another track.
 */
export function projectClipOverwrites(
  clips: readonly TimelineClip[],
  tracks: readonly TimelineTrack[],
  movingClipIds: ReadonlySet<string>,
  timelineDelta: number,
  keepClipIds: Iterable<string> = [],
): TimelineClip[] {
  const keep = new Set([...movingClipIds, ...keepClipIds]);
  const overwriting = clips.filter(clip => movingClipIds.has(clip.id)
    && getTrackOverlapPolicy(tracks.find(track => track.id === clip.trackId)) === 'trim');
  if (overwriting.length === 0) return [...clips];
  const moved = clips.map(clip => overwriting.includes(clip)
    ? { ...clip, startTime: Math.max(0, clip.startTime + timelineDelta) }
    : clip);
  return applyResolvedMoveOverlapTrims(moved, overwriting.map(clip => ({
    clipId: clip.id,
    overlap: planClipOverwrite(clips, clip, Math.max(0, clip.startTime + timelineDelta), clip.trackId, keep),
  }))).clips;
}
