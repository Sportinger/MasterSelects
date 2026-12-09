import type { TimelineClip } from '../../../types/timeline';
import { rerouteClipsWithoutRoom, type TrackRoomState } from '../helpers/newClipPlacement';

/**
 * Sound that moves along with its picture keeps its time. When its track is occupied
 * there, it goes to the next free audio track, or to a new one, like in a timeline drag.
 */
export function rerouteOccupiedLinkedAudio(
  previousClips: readonly TimelineClip[],
  state: TrackRoomState,
  movedClipIds: readonly string[],
): TrackRoomState {
  const moved = new Set(movedClipIds);
  const audioTrackIds = new Set(state.tracks.filter(track => track.type === 'audio').map(track => track.id));
  const linkedAudioIds = state.clips
    .filter(clip => moved.has(clip.id) && audioTrackIds.has(clip.trackId) && clip.linkedClipId && moved.has(clip.linkedClipId))
    .map(clip => clip.id);
  return rerouteClipsWithoutRoom(previousClips, state, linkedAudioIds);
}
