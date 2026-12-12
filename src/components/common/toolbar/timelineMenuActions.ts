import { useTimelineStore } from '../../../stores/timeline';
import type { TimelineStore } from '../../../stores/timeline/types';

export function unlockedClips(state: Pick<TimelineStore, 'clips' | 'tracks'>) {
  const locked = new Set(state.tracks.filter(track => track.locked).map(track => track.id));
  return state.clips.filter(clip => !locked.has(clip.trackId));
}

export function copySelection() {
  const state = useTimelineStore.getState();
  if (state.selectedKeyframeIds.size) state.copyKeyframes();
  else state.copyClips();
}

export function deleteSelection(cut = false) {
  const state = useTimelineStore.getState();
  const keys = [...state.selectedKeyframeIds];
  const clips = unlockedClips(state).filter(clip => state.selectedClipIds.has(clip.id));
  if (!keys.length && !clips.length) return;
  if (cut) {
    // Cutting a clip must never delete a keyframe or a partially copied selection.
    if (keys.length || clips.length !== state.selectedClipIds.size) return;
    state.copyClips();
    const copied = useTimelineStore.getState().clipboardData;
    if (!copied || copied === state.clipboardData || !clips.every(clip => copied.some(item => item.id === clip.id))) return;
  }
  const id = 'edit-menu:' + crypto.randomUUID();
  state.applyTimelineEditOperation({
    id,
    transactionId: id,
    historyBatchId: id,
    source: 'context-menu',
    type: 'keyboard-delete-command',
    command: 'delete',
    priority: keys.length ? 'keyframes-only' : 'clips-only',
    keyframeIds: keys,
    clipIds: keys.length ? [] : clips.map(clip => clip.id),
    includeLinked: cut,
  }, {
    source: 'context-menu',
    historyLabel: cut ? 'Cut clips' : keys.length ? 'Delete keyframes' : 'Delete clips',
  });
}
