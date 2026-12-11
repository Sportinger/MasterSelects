import type { TimelineClip, TimelineTrack } from '../../../types';
import type { DeleteAllGapsOperation, DeleteGapAtTimeOperation, RippleDeleteSelectionOperation, TimelineEditWarning } from './types';
import { isTimelineTrackLocked } from '../trackGroups/trackGroupEffectiveState';
import { msg } from '../../../i18n';

const EPSILON = 0.0001;

export interface GapDeletionApplyResult {
  clips: TimelineClip[];
  changedClipIds: string[];
  warnings: TimelineEditWarning[];
  /** Disjoint removed intervals in the original timeline coordinates, per track. */
  removedTimeRanges: Map<string, Array<{ start: number; end: number }>>;
}

export interface RippleDeleteSelectionApplyResult {
  clips: TimelineClip[];
  deletedClips: TimelineClip[];
  selectedClipIds: Set<string>;
  changedClipIds: string[];
  warnings: TimelineEditWarning[];
}

function isTrackLocked(tracks: TimelineTrack[], trackId: string): boolean {
  // Own lock or a locked track group.
  return isTimelineTrackLocked(tracks, trackId);
}

function getClipEnd(clip: TimelineClip): number {
  return clip.startTime + clip.duration;
}

function collectLinkedIds(clips: TimelineClip[], clipIds: Iterable<string>): Set<string> {
  const ids = new Set(clipIds);
  for (const clip of clips) {
    if (ids.has(clip.id) && clip.linkedClipId) ids.add(clip.linkedClipId);
    if (clip.linkedClipId && ids.has(clip.linkedClipId)) ids.add(clip.id);
  }
  return ids;
}

/** The time each track loses: the deleted clips' spans, merged where they touch or overlap. */
function getRippleDeleteRangesByTrack(deletedClips: TimelineClip[]): Map<string, Array<{ start: number; end: number }>> {
  const rangesByTrack = new Map<string, Array<{ start: number; end: number }>>();
  for (const clip of deletedClips.toSorted((a, b) => a.startTime - b.startTime)) {
    const ranges = rangesByTrack.get(clip.trackId) ?? [];
    const last = ranges.at(-1);
    if (last && clip.startTime <= last.end + EPSILON) last.end = Math.max(last.end, getClipEnd(clip));
    else ranges.push({ start: clip.startTime, end: getClipEnd(clip) });
    rangesByTrack.set(clip.trackId, ranges);
  }
  return rangesByTrack;
}

/** How far a kept clip moves left: only the deleted time before it, not the gaps or clips between deleted clips. */
function getRippleShift(startTime: number, ranges: Array<{ start: number; end: number }>): number {
  return ranges.reduce((shift, range) => shift + Math.max(0, Math.min(startTime, range.end) - range.start), 0);
}

function findLinkedClip(clip: TimelineClip, clips: TimelineClip[]): TimelineClip | undefined {
  return clips.find((candidate) => candidate.id === clip.linkedClipId || candidate.linkedClipId === clip.id);
}

function addLinkedShiftTargets(
  targetStartByClipId: Map<string, number>,
  clips: TimelineClip[],
  tracks: TimelineTrack[],
  warnings: TimelineEditWarning[],
): void {
  for (const [clipId, targetStart] of [...targetStartByClipId.entries()]) {
    const clip = clips.find((candidate) => candidate.id === clipId);
    if (!clip) continue;

    const linkedClip = findLinkedClip(clip, clips);
    if (!linkedClip || targetStartByClipId.has(linkedClip.id)) continue;

    if (isTrackLocked(tracks, linkedClip.trackId)) {
      warnings.push({
        code: 'track-locked',
        message: msg('Skipped locked linked clip while deleting gap.'),
        clipId: linkedClip.id,
        trackId: linkedClip.trackId,
      });
      continue;
    }

    const delta = targetStart - clip.startTime;
    if (Math.abs(delta) <= EPSILON) continue;
    targetStartByClipId.set(linkedClip.id, Math.max(0, linkedClip.startTime + delta));
  }
}

export function applyRippleDeleteSelectionOperation(
  operation: RippleDeleteSelectionOperation,
  clips: TimelineClip[],
  tracks: TimelineTrack[],
  selectedClipIds: Set<string>,
): RippleDeleteSelectionApplyResult {
  const requestedIds = operation.clipIds && operation.clipIds.length > 0
    ? new Set(operation.clipIds)
    : new Set(selectedClipIds);
  const idsToDelete = operation.includeLinked === false ? requestedIds : collectLinkedIds(clips, requestedIds);
  const deletedClips = clips.filter((clip) => idsToDelete.has(clip.id));
  const warnings: TimelineEditWarning[] = [];

  if (deletedClips.length === 0) {
    return {
      clips,
      deletedClips: [],
      selectedClipIds,
      changedClipIds: [],
      warnings: [{ code: 'no-op', message: msg('No selected clips to ripple delete.') }],
    };
  }

  const lockedClip = deletedClips.find((clip) => isTrackLocked(tracks, clip.trackId));
  if (lockedClip) {
    return {
      clips,
      deletedClips: [],
      selectedClipIds,
      changedClipIds: [],
      warnings: [{
        code: 'track-locked',
        message: msg('Cannot ripple delete clips on locked tracks.'),
        clipId: lockedClip.id,
        trackId: lockedClip.trackId,
      }],
    };
  }

  // A kept clip between two deleted ones moves by the first gap only; moving everything
  // behind the first deleted clip by the whole span put later clips on top of it.
  const rangesByTrack = getRippleDeleteRangesByTrack(deletedClips);
  const changedClipIds = new Set<string>(deletedClips.map((clip) => clip.id));
  const nextClips = clips
    .filter((clip) => !idsToDelete.has(clip.id))
    .map((clip) => {
      const shift = getRippleShift(clip.startTime, rangesByTrack.get(clip.trackId) ?? []);
      if (shift <= EPSILON) return clip;
      changedClipIds.add(clip.id);
      return { ...clip, startTime: Math.max(0, clip.startTime - shift) };
    });

  return {
    clips: nextClips,
    deletedClips,
    selectedClipIds: new Set(),
    changedClipIds: [...changedClipIds],
    warnings,
  };
}

function findGapAroundTime(trackClips: TimelineClip[], time: number): { start: number; end: number } | null {
  const sorted = trackClips.toSorted((a, b) => a.startTime - b.startTime);
  let previousEnd = 0;

  for (const clip of sorted) {
    if (time > previousEnd + EPSILON && time < clip.startTime - EPSILON) {
      return { start: previousEnd, end: clip.startTime };
    }
    previousEnd = Math.max(previousEnd, getClipEnd(clip));
  }

  return null;
}

export function applyDeleteGapAtTimeOperation(
  operation: DeleteGapAtTimeOperation,
  clips: TimelineClip[],
  tracks: TimelineTrack[],
): GapDeletionApplyResult {
  const warnings: TimelineEditWarning[] = [];
  const removedTimeRanges: GapDeletionApplyResult['removedTimeRanges'] = new Map();
  const allowedTrackIds = operation.trackIds
    ? new Set(operation.trackIds)
    : new Set(tracks.filter((track) => track.locked !== true && track.visible !== false).map((track) => track.id));
  const shiftByTrack = new Map<string, { start: number; delta: number }>();

  for (const track of tracks) {
    if (!allowedTrackIds.has(track.id)) continue;
    if (track.locked) {
      warnings.push({ code: 'track-locked', message: msg('Skipped locked track while deleting gap.'), trackId: track.id });
      continue;
    }
    const gap = findGapAroundTime(clips.filter((clip) => clip.trackId === track.id), operation.time);
    if (!gap) continue;
    shiftByTrack.set(track.id, { start: gap.end, delta: gap.end - gap.start });
    removedTimeRanges.set(track.id, [gap]);
  }

  if (shiftByTrack.size === 0) {
    return {
      clips,
      changedClipIds: [],
      warnings: [{ code: 'no-op', message: msg('No timeline gap found at the requested time.') }],
      removedTimeRanges,
    };
  }

  const targetStartByClipId = new Map<string, number>();
  for (const clip of clips) {
    const shift = shiftByTrack.get(clip.trackId);
    if (!shift || clip.startTime < shift.start - EPSILON) continue;
    targetStartByClipId.set(clip.id, Math.max(0, clip.startTime - shift.delta));
  }

  addLinkedShiftTargets(targetStartByClipId, clips, tracks, warnings);

  const nextClips = clips.map((clip) => {
    const nextStart = targetStartByClipId.get(clip.id);
    return nextStart === undefined ? clip : { ...clip, startTime: nextStart };
  });

  return { clips: nextClips, changedClipIds: [...targetStartByClipId.keys()], warnings, removedTimeRanges };
}

export function applyDeleteAllGapsOperation(
  operation: DeleteAllGapsOperation,
  clips: TimelineClip[],
  tracks: TimelineTrack[],
): GapDeletionApplyResult {
  const warnings: TimelineEditWarning[] = [];
  const removedTimeRanges: GapDeletionApplyResult['removedTimeRanges'] = new Map();
  const allowedTrackIds = operation.trackIds
    ? new Set(operation.trackIds)
    : new Set(tracks.filter((track) => track.locked !== true && track.visible !== false).map((track) => track.id));
  const nextStartByClipId = new Map<string, number>();

  for (const track of tracks) {
    if (!allowedTrackIds.has(track.id)) continue;
    if (track.locked) {
      warnings.push({ code: 'track-locked', message: msg('Skipped locked track while deleting all gaps.'), trackId: track.id });
      continue;
    }

    const sorted = clips
      .filter((clip) => clip.trackId === track.id)
      .toSorted((a, b) => a.startTime - b.startTime || a.id.localeCompare(b.id));
    let coveredEnd = 0;
    let removedDuration = 0;
    const ranges: Array<{ start: number; end: number }> = [];
    const startTime = operation.startTime;

    for (const clip of sorted) {
      const currentStart = clip.startTime;
      if ((startTime === undefined || currentStart >= startTime - EPSILON)
        && currentStart > coveredEnd + EPSILON) {
        ranges.push({ start: coveredEnd, end: currentStart });
        removedDuration += currentStart - coveredEnd;
      }
      // Shift every clip by removed empty time, keeping existing overlaps intact.
      const targetStart = currentStart - removedDuration;
      if (Math.abs(targetStart - currentStart) > EPSILON) {
        nextStartByClipId.set(clip.id, targetStart);
      }
      coveredEnd = Math.max(coveredEnd, currentStart + clip.duration);
    }
    if (ranges.length > 0) removedTimeRanges.set(track.id, ranges);
  }

  if (nextStartByClipId.size === 0) {
    return {
      clips,
      changedClipIds: [],
      warnings: warnings.length > 0
        ? warnings
        : [{ code: 'no-op', message: msg('No timeline gaps found.') }],
      removedTimeRanges,
    };
  }

  addLinkedShiftTargets(nextStartByClipId, clips, tracks, warnings);

  const nextClips = clips.map((clip) => {
    const nextStart = nextStartByClipId.get(clip.id);
    return nextStart === undefined ? clip : { ...clip, startTime: Math.max(0, nextStart) };
  });

  return { clips: nextClips, changedClipIds: [...nextStartByClipId.keys()], warnings, removedTimeRanges };
}
