// Timeline positioning utilities - snap, overlap, resistance, trimming
// Extracted from index.ts for maintainability

import type { SliceCreator, TimelineClip, TimelineUtils } from './types';
import {
  AUDIO_OVERLAP_FREE_SPACE_JUMP_PIXELS,
  SNAP_THRESHOLD_SECONDS,
  TIMELINE_GRID_SNAP_THRESHOLD_PX,
} from './constants';
import { collectBarsGridSnapTimes } from '../../timeline/tempo/barsGrid';
import { getTrackOverlapPolicy } from './helpers/overlapPolicy';

type PositioningUtils = Pick<
  TimelineUtils,
  'getSnappedPosition' | 'findNonOverlappingPosition' | 'getPositionWithResistance' | 'trimOverlappingClips'
>;

/** Times this close are the same place. */
const ROUNDING_S = 0.0001;

function timeRangesOverlap(
  startA: number,
  durationA: number,
  startB: number,
  durationB: number,
): boolean {
  return startA + durationA > startB + ROUNDING_S && startA < startB + durationB - ROUNDING_S;
}

function findClosestFreeStartTime(
  clips: readonly TimelineClip[],
  desiredStartTime: number,
  duration: number,
): number | null {
  const candidates = new Set<number>([0]);
  for (const clip of clips) {
    candidates.add(clip.startTime - duration);
    candidates.add(clip.startTime + clip.duration);
  }

  let closestStartTime: number | null = null;
  let closestDistance = Number.POSITIVE_INFINITY;
  for (const candidate of candidates) {
    if (candidate < 0) continue;
    if (clips.some(clip => timeRangesOverlap(candidate, duration, clip.startTime, clip.duration))) {
      continue;
    }
    const distance = Math.abs(candidate - desiredStartTime);
    if (
      distance < closestDistance ||
      (distance === closestDistance && (closestStartTime === null || candidate < closestStartTime))
    ) {
      closestStartTime = candidate;
      closestDistance = distance;
    }
  }
  return closestStartTime;
}

export const createPositioningUtils: SliceCreator<PositioningUtils> = (set, get) => ({
  getSnappedPosition: (clipId: string, desiredStartTime: number, _trackId: string) => {
    const { clips, playheadPosition } = get();
    const movingClip = clips.find(c => c.id === clipId);
    if (!movingClip) return { startTime: desiredStartTime, snapped: false, snapEdgeTime: 0 };

    // Note: Caller decides whether to call this based on snappingEnabled + Alt key
    // This function always attempts to snap when called

    const clipDuration = movingClip.duration;
    const desiredEndTime = desiredStartTime + clipDuration;

    // Get clips from all timeline tracks so video and audio layers can snap to
    // each other's edges. Exclude the moving clip and its linked partner.
    const otherClips = clips.filter(c =>
      c.id !== clipId &&
      c.id !== movingClip.linkedClipId &&
      c.linkedClipId !== clipId
    );

    let snappedStart = desiredStartTime;
    let snapped = false;
    let snapEdgeTime = 0; // The actual edge time where the snap occurs (for indicator)
    let minSnapDistance = SNAP_THRESHOLD_SECONDS;

    // `threshold` lets tempo-grid candidates use a zoom-derived window while
    // clip edges and the playhead keep the fixed seconds one.
    const trySnapToTime = (edgeTime: number, threshold = SNAP_THRESHOLD_SECONDS) => {
      const distStart = Math.abs(desiredStartTime - edgeTime);
      if (distStart < Math.min(minSnapDistance, threshold)) {
        snappedStart = edgeTime;
        snapEdgeTime = edgeTime;
        minSnapDistance = distStart;
        snapped = true;
      }

      const distEnd = Math.abs(desiredEndTime - edgeTime);
      if (distEnd < Math.min(minSnapDistance, threshold)) {
        snappedStart = edgeTime - clipDuration;
        snapEdgeTime = edgeTime;
        minSnapDistance = distEnd;
        snapped = true;
      }
    };

    // Check snap points
    for (const clip of otherClips) {
      const clipEnd = clip.startTime + clip.duration;

      trySnapToTime(clipEnd);
      trySnapToTime(clip.startTime);
    }

    // Snap start/end of moving clip to playhead
    trySnapToTime(playheadPosition);

    // Tempo grid (issue #299, §3.5): candidates only when a Bars+Beats ruler is
    // enabled, so what is drawn behind the clips is exactly what snaps. The
    // threshold is PIXEL-derived, unlike the clip-edge/playhead candidates
    // above: a 1/16 at 120 BPM is 0.125 s apart, narrower than the fixed
    // SNAP_THRESHOLD_SECONDS, which would leave grid snapping permanently
    // engaged with overlapping capture zones.
    const { rulerLanes, tempoMap, timelineGridSubdivision, zoom } = get();
    if (rulerLanes.some(lane => lane.format === 'bars')) {
      const gridThresholdSeconds = TIMELINE_GRID_SNAP_THRESHOLD_PX / Math.max(1e-6, zoom);
      const gridCandidates = new Set<number>();
      for (const time of [desiredStartTime, desiredEndTime]) {
        for (const candidate of collectBarsGridSnapTimes({
          tempoMap,
          zoom,
          centerTime: time,
          radiusSeconds: gridThresholdSeconds,
          subdivision: timelineGridSubdivision,
        })) {
          gridCandidates.add(candidate);
        }
      }
      for (const candidate of gridCandidates) {
        trySnapToTime(candidate, gridThresholdSeconds);
      }
    }

    // Also snap to timeline start (0)
    const distToTimelineStart = Math.abs(desiredStartTime);
    if (distToTimelineStart < minSnapDistance) {
      snappedStart = 0;
      snapEdgeTime = 0;
      minSnapDistance = distToTimelineStart;
      snapped = true;
    }

    return { startTime: Math.max(0, snappedStart), snapped, snapEdgeTime };
  },

  findNonOverlappingPosition: (clipId: string, desiredStartTime: number, trackId: string, duration: number) => {
    const { clips } = get();
    const movingClip = clips.find(c => c.id === clipId);

    // Get other clips on the same track (excluding the moving clip and its linked clip)
    const otherClips = clips.filter(c =>
      c.trackId === trackId &&
      c.id !== clipId &&
      (movingClip ? c.id !== movingClip.linkedClipId && c.linkedClipId !== clipId : true)
    ).sort((a, b) => a.startTime - b.startTime);

    const desiredEndTime = desiredStartTime + duration;

    // Check if desired position overlaps with any clip
    let overlappingClip: TimelineClip | null = null;
    for (const clip of otherClips) {
      const clipEnd = clip.startTime + clip.duration;
      // Check if time ranges overlap
      if (!(desiredEndTime <= clip.startTime || desiredStartTime >= clipEnd)) {
        overlappingClip = clip;
        break;
      }
    }

    // If no overlap, use desired position
    if (!overlappingClip) {
      return Math.max(0, desiredStartTime);
    }

    // There's an overlap - push clip to the nearest edge
    const overlappingEnd = overlappingClip.startTime + overlappingClip.duration;

    // Check which side is closer
    const distToStart = Math.abs(desiredStartTime - overlappingClip.startTime);
    const distToEnd = Math.abs(desiredStartTime - overlappingEnd);

    if (distToStart < distToEnd) {
      // Push to left side (end at overlapping clip's start)
      const newStart = overlappingClip.startTime - duration;

      // Check if this position overlaps with another clip
      const wouldOverlap = otherClips.some(c => {
        if (c.id === overlappingClip!.id) return false;
        const cEnd = c.startTime + c.duration;
        const newEnd = newStart + duration;
        return !(newEnd <= c.startTime || newStart >= cEnd);
      });

      if (!wouldOverlap && newStart >= 0) {
        return newStart;
      }
    }

    // Push to right side (start at overlapping clip's end)
    const newStart = overlappingEnd;

    // Check if this position overlaps with another clip
    const wouldOverlap = otherClips.some(c => {
      if (c.id === overlappingClip!.id) return false;
      const cEnd = c.startTime + c.duration;
      const newEnd = newStart + duration;
      return !(newEnd <= c.startTime || newStart >= cEnd);
    });

    if (!wouldOverlap) {
      return newStart;
    }

    // As a fallback, return the desired position (shouldn't happen often)
    return Math.max(0, desiredStartTime);
  },

  // Apply magnetic resistance at clip edges during drag
  // Returns position with resistance applied, and whether user has "broken through" to force overlap
  // Uses PIXEL-based resistance so it works regardless of clip duration
  // Audio looks for room in clipsAfterOverwrite when given: sound that is shortened with its picture is out of the way.
  getPositionWithResistance: (clipId: string, desiredStartTime: number, trackId: string, duration: number, zoom?: number, excludeClipIds?: string[], clipsAfterOverwrite?: readonly TimelineClip[]) => {
    const { clips, tracks, zoom: storeZoom } = get();
    const movingClip = clips.find(c => c.id === clipId);
    const excludeSet = new Set(excludeClipIds || []);
    const isTrackChange = movingClip ? movingClip.trackId !== trackId : false;
    const overlapPolicy = getTrackOverlapPolicy(tracks.find(t => t.id === trackId));

    // Stack tracks (e.g. MIDI) let clips coexist: overlap is legal, never trimmed
    // and never bounced to another track. Drop the clip exactly where requested.
    if (overlapPolicy === 'stack') {
      return { startTime: Math.max(0, desiredStartTime), forcingOverlap: false };
    }

    // Get other clips on the TARGET track (excluding the moving clip, its linked clip, and any excluded clips)
    const occupyingClips = overlapPolicy === 'avoid' ? clipsAfterOverwrite ?? clips : clips;
    const otherClips = occupyingClips.filter(c =>
      c.trackId === trackId &&
      c.id !== clipId &&
      !excludeSet.has(c.id) &&
      (movingClip ? c.id !== movingClip.linkedClipId && c.linkedClipId !== clipId : true)
    ).sort((a, b) => a.startTime - b.startTime);

    // Find the clip that would be overlapped
    let overlappingClip: TimelineClip | null = null;
    for (const clip of otherClips) {
      if (timeRangesOverlap(desiredStartTime, duration, clip.startTime, clip.duration)) {
        overlappingClip = clip;
        break;
      }
    }

    // No overlap - return desired position
    if (!overlappingClip) {
      return { startTime: Math.max(0, desiredStartTime), forcingOverlap: false };
    }

    // Cross-track moves and audio moves never overwrite existing clips. Audio
    // may snap into nearby free space; if that would cause a large visual jump,
    // report the lane as occupied so the caller can choose another/new track.
    if (isTrackChange || overlapPolicy === 'avoid') {
      const closestFreeStartTime = findClosestFreeStartTime(otherClips, desiredStartTime, duration);
      if (closestFreeStartTime !== null) {
        const jumpPixels = Math.abs(closestFreeStartTime - desiredStartTime) * (zoom ?? storeZoom);
        if (overlapPolicy !== 'avoid' || jumpPixels <= AUDIO_OVERLAP_FREE_SPACE_JUMP_PIXELS) {
          return { startTime: closestFreeStartTime, forcingOverlap: false };
        }
      }

      // No suitably close free position — let the caller use another/new track.
      return { startTime: Math.max(0, desiredStartTime), forcingOverlap: false, noFreeSpace: true };
    }

    // Same-track moves: free movement, overlap trimmed on drop
    return { startTime: Math.max(0, desiredStartTime), forcingOverlap: true };
  },

  // Trim any clips that the placed clip overlaps with
  trimOverlappingClips: (clipId: string, startTime: number, trackId: string, duration: number, excludeClipIds?: string[]) => {
    const { clips, tracks, invalidateCache } = get();

    // Only trim-policy tracks eat overlapping clips. Audio avoids overlap and
    // MIDI stacks it, so neither may be destructively modified here.
    if (getTrackOverlapPolicy(tracks.find(t => t.id === trackId)) !== 'trim') return;

    const movingClip = clips.find(c => c.id === clipId);
    const excludeSet = new Set(excludeClipIds || []);

    // Get other clips on the same track (excluding the moving clip, its linked clip, and excluded clips)
    const otherClips = clips.filter(c =>
      c.trackId === trackId &&
      c.id !== clipId &&
      !excludeSet.has(c.id) &&
      (movingClip ? c.id !== movingClip.linkedClipId && c.linkedClipId !== clipId : true)
    );

    const endTime = startTime + duration;
    const clipsToModify: { id: string; action: 'trim-start' | 'trim-end' | 'delete' | 'split'; trimAmount?: number; splitTime?: number }[] = [];

    for (const clip of otherClips) {
      const clipEnd = clip.startTime + clip.duration;
      // Rounding in the times must not leave a clip without length behind.
      const coversStart = startTime <= clip.startTime + ROUNDING_S, coversEnd = endTime >= clipEnd - ROUNDING_S;

      // Check if this clip overlaps with the placed clip
      if (!(endTime <= clip.startTime + ROUNDING_S || startTime >= clipEnd - ROUNDING_S)) {
        // There's overlap - determine how to handle it

        // Case 1: Placed clip completely covers this clip -> delete it
        if (coversStart && coversEnd) {
          clipsToModify.push({ id: clip.id, action: 'delete' });
        }
        // Case 2: Placed clip covers the start of this clip -> trim start
        else if (coversStart) {
          const trimAmount = endTime - clip.startTime;
          clipsToModify.push({ id: clip.id, action: 'trim-start', trimAmount });
        }
        // Case 3: Placed clip covers the end of this clip -> trim end
        else if (coversEnd) {
          const trimAmount = clipEnd - startTime;
          clipsToModify.push({ id: clip.id, action: 'trim-end', trimAmount });
        }
        // Case 4: Placed clip is in the middle of this clip -> split and trim
        else {
          // For now, just trim the end at the placed clip's start
          // (the "hole" in the middle - user can manually handle this)
          clipsToModify.push({ id: clip.id, action: 'trim-end', trimAmount: clipEnd - startTime });
        }
      }
    }

    // Apply modifications
    if (clipsToModify.length === 0) return;

    // Propagate modifications to linked clips to keep audio in sync
    const linkedModifications: typeof clipsToModify = [];
    for (const mod of clipsToModify) {
      const modClip = clips.find(c => c.id === mod.id);
      if (modClip?.linkedClipId && !excludeSet.has(modClip.linkedClipId)) {
        // Only propagate if the linked clip isn't already being modified
        const alreadyModified = clipsToModify.some(m => m.id === modClip.linkedClipId);
        if (!alreadyModified) {
          linkedModifications.push({ ...mod, id: modClip.linkedClipId });
        }
      }
    }
    clipsToModify.push(...linkedModifications);

    const clipIdsToDelete = new Set(clipsToModify.filter(m => m.action === 'delete').map(m => m.id));

    set({
      clips: clips
        .filter(c => !clipIdsToDelete.has(c.id))
        .map(c => {
          const modification = clipsToModify.find(m => m.id === c.id);
          if (!modification || modification.action === 'delete') return c;

          if (modification.action === 'trim-start' && modification.trimAmount) {
            // Trim start: move startTime forward, adjust inPoint
            const newStartTime = c.startTime + modification.trimAmount;
            const newInPoint = c.inPoint + modification.trimAmount;
            const newDuration = c.duration - modification.trimAmount;
            return {
              ...c,
              startTime: newStartTime,
              inPoint: newInPoint,
              duration: newDuration,
            };
          }

          if (modification.action === 'trim-end' && modification.trimAmount) {
            // Trim end: reduce duration and outPoint
            const newDuration = c.duration - modification.trimAmount;
            const newOutPoint = c.outPoint - modification.trimAmount;
            return {
              ...c,
              duration: newDuration,
              outPoint: newOutPoint,
            };
          }

          return c;
        }),
    });

    invalidateCache();
  },
});
