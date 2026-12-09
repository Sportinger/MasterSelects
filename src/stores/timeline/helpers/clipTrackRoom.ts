// Room on a track: how far a clip edge may move before it meets another clip, and
// whether an edit made clips overlap that did not overlap before.
//
// Both edges, every trim tool, the phone editor and the store guard share these
// rules. Tracks that stack clips (MIDI, score) have no limit; see overlapPolicy.ts.

import type { TimelineClip, TimelineTrack } from '../../../types/timeline';
import { getTrackOverlapPolicy } from './overlapPolicy';

const EPSILON = 1e-4;

type PlacedClip = Pick<TimelineClip, 'id' | 'trackId' | 'startTime' | 'duration'>;

export interface MovingClipEdge {
  clip: PlacedClip;
  edge: 'left' | 'right';
}

function stacksClips(tracks: readonly TimelineTrack[], trackId: string): boolean {
  return getTrackOverlapPolicy(tracks.find(track => track.id === trackId)) === 'stack';
}

/**
 * Limits one time delta shared by several clip edges so that no edge grows into
 * another clip on its track. A neighbour that already overlaps (older projects)
 * blocks growing further into it; pulling the edge back is always possible. A
 * neighbour whose opposite edge moves along (a rolled cut) does not block.
 */
export function clampEdgeDeltaToNeighbors(
  edges: readonly MovingClipEdge[],
  clips: Iterable<PlacedClip>,
  tracks: readonly TimelineTrack[],
  delta: number,
): number {
  const growing = edges.filter(({ clip, edge }) =>
    (edge === 'right' ? delta > 0 : delta < 0) && !stacksClips(tracks, clip.trackId));
  if (growing.length === 0) return delta;
  let distance = Math.abs(delta);
  for (const candidate of clips) {
    for (const { clip, edge } of growing) {
      if (candidate.id === clip.id || candidate.trackId !== clip.trackId) continue;
      if (edges.some(other => other.clip.id === candidate.id && other.edge !== edge)) continue;
      const clipEnd = clip.startTime + clip.duration;
      const candidateEnd = candidate.startTime + candidate.duration;
      if (edge === 'right' && candidateEnd > clipEnd + EPSILON) {
        distance = Math.min(distance, Math.max(0, candidate.startTime - clipEnd));
      } else if (edge === 'left' && candidate.startTime < clip.startTime - EPSILON) {
        distance = Math.min(distance, Math.max(0, clip.startTime - candidateEnd));
      }
    }
  }
  return distance === 0 ? 0 : Math.sign(delta) * distance;
}

export interface NewClipOverlap {
  clip: TimelineClip;
  other: TimelineClip;
  startTime: number;
  endTime: number;
}

/** Rounding to the frame grid may leave up to half a frame between clips that are off the grid. */
export function clipOverlapTolerance(frameRate: number): number {
  return 0.5 / Math.max(1, frameRate) + EPSILON;
}

function overlapSeconds(a: PlacedClip | undefined, b: PlacedClip | undefined): number {
  if (!a || !b || a.trackId !== b.trackId) return 0;
  return Math.max(0, Math.min(a.startTime + a.duration, b.startTime + b.duration) - Math.max(a.startTime, b.startTime));
}

/**
 * The overlaps an edit adds or enlarges. Overlaps that were already there and stay
 * the same or shrink are allowed, so older projects remain editable.
 */
export function findNewClipOverlaps(
  previousClips: readonly TimelineClip[],
  nextClips: readonly TimelineClip[],
  tracks: readonly TimelineTrack[],
  frameRate: number,
): NewClipOverlap[] {
  const previousById = new Map(previousClips.map(clip => [clip.id, clip]));
  const rounding = clipOverlapTolerance(frameRate);
  const isChanged = (clip: TimelineClip) => {
    const before = previousById.get(clip.id);
    return !before || before.trackId !== clip.trackId || before.startTime !== clip.startTime || before.duration !== clip.duration;
  };
  const overlaps: NewClipOverlap[] = [];
  const seen = new Set<string>();
  for (const clip of nextClips) {
    if (!isChanged(clip) || stacksClips(tracks, clip.trackId)) continue;
    seen.add(clip.id);
    for (const other of nextClips) {
      if (seen.has(other.id) || other.trackId !== clip.trackId) continue;
      const before = overlapSeconds(previousById.get(clip.id), previousById.get(other.id));
      if (overlapSeconds(clip, other) <= Math.max(rounding, before + EPSILON)) continue;
      overlaps.push({
        clip,
        other,
        startTime: Math.max(clip.startTime, other.startTime),
        endTime: Math.min(clip.startTime + clip.duration, other.startTime + other.duration),
      });
    }
  }
  return overlaps;
}
