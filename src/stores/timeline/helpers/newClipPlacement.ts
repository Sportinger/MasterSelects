// Where a clip goes when its track has no room for it: to the next free track of the
// same type, or to a new one. Nothing is overwritten, shortened or moved in time.
//
// Every way to add a clip (menu, paste, media, assistant tools) goes through
// `addNewClips`. Edits of existing clips that keep their time, such as linked sound
// that moves with its picture, use `rerouteClipsWithoutRoom`. Tracks that stack clips
// (MIDI, score) always have room; see overlapPolicy.ts.

import type { TimelineClip, TimelineTrack } from '../../../types/timeline';
import { Logger } from '../../../services/logger';
import { getActiveCompositionFrameRate } from '../editOperations/activeCompositionFrameRate';
import { isTimelineTrackLocked } from '../trackGroups/trackGroupEffectiveState';
import { createTimelineTrackForType, insertTimelineTrack } from '../trackSlice';
import { clipOverlapTolerance, findNewClipOverlaps } from './clipTrackRoom';
import { getTrackOverlapPolicy } from './overlapPolicy';

const log = Logger.create('ClipPlacement');

export interface TrackRoomState {
  clips: TimelineClip[];
  tracks: TimelineTrack[];
  expandedTracks: Set<string>;
}

type ClipSpan = Pick<TimelineClip, 'id' | 'startTime' | 'duration'>;

function coincide(a: ClipSpan, b: ClipSpan, tolerance: number): boolean {
  return a.id !== b.id
    && Math.min(a.startTime + a.duration, b.startTime + b.duration) - Math.max(a.startTime, b.startTime) > tolerance;
}

function hasRoom(clips: readonly TimelineClip[], moving: readonly TimelineClip[], trackId: string, tolerance: number): boolean {
  const movingIds = new Set(moving.map(clip => clip.id));
  return !clips.some(other => other.trackId === trackId && !movingIds.has(other.id)
    && moving.some(clip => coincide(clip, other, tolerance)));
}

/**
 * Puts clips that belong together on one free track. Pictures go up from `fromTrackId`,
 * so they stay visible above what is already there; sound goes to the first free track.
 */
function moveToFreeTrack(
  state: TrackRoomState,
  moving: readonly TimelineClip[],
  fromTrackId: string,
  tolerance: number,
): TrackRoomState {
  const fromIndex = state.tracks.findIndex(track => track.id === fromTrackId);
  const from = state.tracks[fromIndex];
  const candidates = from.type === 'video' ? state.tracks.slice(0, fromIndex).toReversed() : state.tracks;
  let target = candidates.find(track => track.type === from.type && track.id !== fromTrackId
    && (track.type !== 'video' || track.visible !== false)
    && !isTimelineTrackLocked(state.tracks, track.id)
    && hasRoom(state.clips, moving, track.id, tolerance));
  let next = state;
  if (!target) {
    target = createTimelineTrackForType(from.type, state.tracks);
    next = { ...state, ...insertTimelineTrack(state.tracks, state.expandedTracks, target) };
  }
  const trackId = target.id;
  const movingIds = new Set(moving.map(clip => clip.id));
  log.info('Clip placed on a free track because its track is occupied', {
    clips: moving.map(clip => clip.name), from: from.name, to: target.name,
  });
  return { ...next, clips: next.clips.map(clip => movingIds.has(clip.id) ? { ...clip, trackId } : clip) };
}

/** Clips of one track split so that the clips of each part do not cover each other. */
function splitIntoLanes(clips: readonly TimelineClip[], tolerance: number): TimelineClip[][] {
  const lanes: TimelineClip[][] = [];
  for (const clip of clips) {
    const lane = lanes.find(candidate => !candidate.some(other => coincide(clip, other, tolerance)));
    if (lane) lane.push(clip);
    else lanes.push([clip]);
  }
  return lanes;
}

/**
 * Adds new clips to the timeline. Clips meant for one track stay together: if one of
 * them has no room there, all of them go to the same free track. Give pictures that
 * are added together from the bottom to the top; they keep that order.
 */
export function addNewClips(state: TrackRoomState, newClips: readonly TimelineClip[]): TrackRoomState {
  const tolerance = clipOverlapTolerance(getActiveCompositionFrameRate());
  let result: TrackRoomState = { clips: state.clips, tracks: state.tracks, expandedTracks: state.expandedTracks };
  const rerouted: TimelineClip[] = [];
  for (const requestedTrackId of new Set(newClips.map(clip => clip.trackId))) {
    const sameTrack = newClips.filter(clip => clip.trackId === requestedTrackId);
    const track = result.tracks.find(candidate => candidate.id === requestedTrackId);
    if (!track || getTrackOverlapPolicy(track) === 'stack') {
      result = { ...result, clips: [...result.clips, ...sameTrack] };
      continue;
    }
    for (const lane of splitIntoLanes(sameTrack, tolerance)) {
      const indexOf = (trackId: string) => result.tracks.findIndex(candidate => candidate.id === trackId);
      // Lower pictures of the same addition that had to go up must not end up above this one.
      const covering = track.type !== 'video' ? [] : rerouted
        .filter(clip => indexOf(clip.trackId) <= indexOf(requestedTrackId) && lane.some(other => coincide(clip, other, tolerance)))
        .toSorted((a, b) => indexOf(a.trackId) - indexOf(b.trackId));
      const blocked = covering.length > 0 || !hasRoom(result.clips, lane, requestedTrackId, tolerance);
      result = { ...result, clips: [...result.clips, ...lane] };
      if (!blocked) continue;
      result = moveToFreeTrack(result, lane, covering[0]?.trackId ?? requestedTrackId, tolerance);
      const laneIds = new Set(lane.map(clip => clip.id));
      if (track.type === 'video') rerouted.push(...result.clips.filter(clip => laneIds.has(clip.id)));
    }
  }
  return result;
}

/** The given clips of an edit that would newly cover another clip move to a free track and keep their time. */
export function rerouteClipsWithoutRoom(
  previousClips: readonly TimelineClip[],
  state: TrackRoomState,
  clipIds: Iterable<string>,
): TrackRoomState {
  const frameRate = getActiveCompositionFrameRate();
  let result: TrackRoomState = { clips: state.clips, tracks: state.tracks, expandedTracks: state.expandedTracks };
  for (const id of clipIds) {
    const clip = result.clips.find(candidate => candidate.id === id);
    const blocked = clip && findNewClipOverlaps(previousClips, result.clips, result.tracks, frameRate)
      .some(overlap => overlap.clip.id === id || overlap.other.id === id);
    if (blocked) result = moveToFreeTrack(result, [clip], clip.trackId, clipOverlapTolerance(frameRate));
  }
  return result;
}
