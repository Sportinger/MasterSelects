import type { TimelineClip, TimelineTrack } from '../../../types/timeline';
import { findNewClipOverlaps } from '../helpers/clipTrackRoom';
import { createTimelineTrackForType, insertTimelineTrack } from '../trackSlice';
import { isTimelineTrackLocked } from '../trackGroups/trackGroupEffectiveState';
import { getActiveCompositionFrameRate } from './activeCompositionFrameRate';

export interface LinkedAudioRerouteResult {
  clips: TimelineClip[];
  tracks: TimelineTrack[];
  expandedTracks: Set<string>;
}

function isFree(clips: readonly TimelineClip[], clip: TimelineClip, trackId: string): boolean {
  const end = clip.startTime + clip.duration;
  return !clips.some(other => other.id !== clip.id && other.trackId === trackId
    && other.startTime < end - 1e-4 && other.startTime + other.duration > clip.startTime + 1e-4);
}

/**
 * Sound that moves along with its picture keeps its time. When its track is occupied
 * there, it goes to the next free audio track, or to a new one, like in a timeline drag.
 */
export function rerouteOccupiedLinkedAudio(
  previousClips: readonly TimelineClip[],
  movedClips: TimelineClip[],
  movedClipIds: readonly string[],
  tracks: TimelineTrack[],
  expandedTracks: ReadonlySet<string>,
): LinkedAudioRerouteResult {
  const moved = new Set(movedClipIds);
  const frameRate = getActiveCompositionFrameRate();
  let result: LinkedAudioRerouteResult = { clips: movedClips, tracks, expandedTracks: new Set(expandedTracks) };
  for (const { id } of movedClips) {
    const clip = result.clips.find(candidate => candidate.id === id)!;
    if (!moved.has(id) || clip.source?.type !== 'audio' || !clip.linkedClipId || !moved.has(clip.linkedClipId)) continue;
    const blocked = findNewClipOverlaps(previousClips, result.clips, result.tracks, frameRate)
      .some(overlap => overlap.clip.id === id || overlap.other.id === id);
    if (!blocked) continue;
    let target = result.tracks.find(track => track.type === 'audio' && track.id !== clip.trackId
      && !isTimelineTrackLocked(result.tracks, track.id) && isFree(result.clips, clip, track.id));
    if (!target) {
      target = createTimelineTrackForType('audio', result.tracks);
      result = { ...result, ...insertTimelineTrack(result.tracks, result.expandedTracks, target) };
    }
    const trackId = target.id;
    result = { ...result, clips: result.clips.map(candidate => candidate.id === id ? { ...candidate, trackId } : candidate) };
  }
  return result;
}
