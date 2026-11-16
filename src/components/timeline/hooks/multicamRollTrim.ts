import type { TimelineClip } from '../../../types/timeline';
import { getTimelineClipSourceDuration } from '../../../utils/clipSourceTiming';

/**
 * Rolling a multicam cut: trimming the edge of a program piece moves the cut point, so the piece
 * of the other camera that meets it there (same linked multicam group, another track) takes the
 * opposite edge along. The program stays gapless and every other cut stays where it is.
 */
export function multicamRollNeighbors(
  clip: TimelineClip,
  edge: 'left' | 'right',
  clips: Iterable<TimelineClip>,
  frameRate: number,
): string[] {
  if (!clip.linkedGroupId || clip.source?.type !== 'video') return [];
  const tolerance = 0.5 / Math.max(1, frameRate || 25);
  const cut = edge === 'right' ? clip.startTime + clip.duration : clip.startTime;
  const neighbors: string[] = [];
  for (const candidate of clips) {
    if (candidate.id === clip.id || candidate.trackId === clip.trackId) continue;
    if (candidate.linkedGroupId !== clip.linkedGroupId || candidate.source?.type !== 'video') continue;
    const meets = edge === 'right' ? candidate.startTime : candidate.startTime + candidate.duration;
    if (Math.abs(meets - cut) <= tolerance) neighbors.push(candidate.id);
  }
  return neighbors;
}

/** The delta range a roll can take: both sides keep at least one frame and stay inside their material. */
export function multicamRollDeltaLimits(
  clip: TimelineClip,
  edge: 'left' | 'right',
  neighbors: readonly TimelineClip[],
  frameRate: number,
): { min: number; max: number } {
  const frame = 1 / Math.max(1, frameRate || 25);
  const sourceLength = (candidate: TimelineClip) => {
    const length = getTimelineClipSourceDuration(candidate);
    return Number.isFinite(length) && length > 0 ? length : Number.POSITIVE_INFINITY;
  };
  let min = Number.NEGATIVE_INFINITY;
  let max = Number.POSITIVE_INFINITY;
  if (edge === 'right') {
    min = Math.max(min, frame - clip.duration);
    max = Math.min(max, sourceLength(clip) - clip.outPoint);
    for (const neighbor of neighbors) {
      max = Math.min(max, neighbor.duration - frame);
      min = Math.max(min, -neighbor.inPoint);
    }
  } else {
    max = Math.min(max, clip.duration - frame);
    min = Math.max(min, -clip.inPoint);
    for (const neighbor of neighbors) {
      min = Math.max(min, frame - neighbor.duration);
      max = Math.min(max, sourceLength(neighbor) - neighbor.outPoint);
    }
  }
  return { min: Math.min(0, min), max: Math.max(0, max) };
}

/** The opposite-edge trim a rolled neighbor takes for the grabbed clip's delta. */
export function multicamRollNeighborTrim(neighbor: TimelineClip, edge: 'left' | 'right', delta: number) {
  return edge === 'right'
    ? { clipId: neighbor.id, startTime: neighbor.startTime + delta, inPoint: neighbor.inPoint + delta, outPoint: neighbor.outPoint }
    : { clipId: neighbor.id, inPoint: neighbor.inPoint, outPoint: neighbor.outPoint + delta };
}
