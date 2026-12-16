import { useMediaStore, type MediaFile } from '../../stores/mediaStore';
import { useTimelineStore } from '../../stores/timeline';
import { canPlaceLiveInputInActiveComposition, createLiveInputTimelineClip } from '../liveInputTimeline';
import { addNewClips } from '../../stores/timeline/helpers/newClipPlacement';
import { runEditorAction } from '../project/repository/transaction/editorMutationRuntime';
import { msg } from '../../i18n';

export function placeLiveInputOnTimeline(params: {
  item: MediaFile;
  trackId: string;
  startTime: number;
  duration?: number;
}): string | null {
  const state = useTimelineStore.getState();
  const track = state.tracks.find((candidate) => candidate.id === params.trackId);
  const activeCompositionId = useMediaStore.getState().activeCompositionId;
  if (!track || track.type !== 'video' || track.locked || !canPlaceLiveInputInActiveComposition(params.item, activeCompositionId)) return null;
  const clip = createLiveInputTimelineClip(params);
  if (!clip) return null;
  // One user action, one Undo step: the clip and the duration it extends, also when a drop handler calls this.
  runEditorAction('timeline', msg('Place live input'), () => {
    useTimelineStore.setState(addNewClips(state, [clip]));
    state.updateDuration();
  });
  state.invalidateCache();
  return clip.id;
}
