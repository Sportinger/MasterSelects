import { useTimelineStore } from '../../stores/timeline';
import { clearMasterAudio, startInternalPosition } from './PlayheadState';

/** Moves the playhead, also while it plays: then the playback clock goes on from there. */
export function jumpPlayhead(time: number): void {
  const timeline = useTimelineStore.getState();
  timeline.setPlayheadPosition(time);
  if (timeline.isPlaying) { clearMasterAudio(); startInternalPosition(time, timeline.playbackSpeed); }
}
