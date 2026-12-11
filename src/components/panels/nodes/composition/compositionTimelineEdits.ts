import { useTimelineStore } from '../../../../stores/timeline';
import { applyMoveClipsOperation } from '../../../../stores/timeline/editOperations/moveOperations';
import { applyTrimClipOperation } from '../../../../stores/timeline/editOperations/trimOperations';
import type { TimelineEditOperation } from '../../../../stores/timeline/editOperations';
import { resolveLinkedVideoAudioPair } from '../../../../stores/timeline/helpers/linkedClipSpeed';
import { startBatch, endBatch } from '../../../../stores/historyStore';
import { t } from '../../../../i18n';

type TimeEdit = Extract<TimelineEditOperation, { type: 'move-clips' | 'trim-clip' }>;

/** Pure planners preflight the entire edit; a locked follower must not become a partial edit. */
export function applyCompositionTimeEdit(operation: TimeEdit): string {
  const state = useTimelineStore.getState();
  if (state.isExporting) return t('The timeline is locked during export.');
  const preview = operation.type === 'move-clips'
    ? applyMoveClipsOperation(operation, state.clips, state.tracks)
    : applyTrimClipOperation(operation, state.clips, state.tracks);
  const blocked = preview.warnings.filter(warning => warning.code !== 'no-op');
  if (blocked.length) return blocked.map(warning => t(warning.message)).join(' ');
  const result = state.applyTimelineEditOperation(operation, { source: 'ui',
    historyLabel: operation.type === 'move-clips' ? 'Place clip' : 'Slice clip' });
  return result.warnings.map(warning => t(warning.message)).join(' ');
}

export function moveCompositionClip(clipId: string, startTime: number, trackId?: string): string {
  return applyCompositionTimeEdit({ id: crypto.randomUUID(), type: 'move-clips',
    moves: [{ clipId, startTime, trackId }], includeLinked: true });
}

export function changeCompositionClipSpeed(clipId: string, speed?: number): string {
  const state = useTimelineStore.getState(), clip = state.clips.find(candidate => candidate.id === clipId);
  if (!clip) return t('Clip is no longer available.');
  if (state.isExporting) return t('The timeline is locked during export.');
  const pair = resolveLinkedVideoAudioPair(state.clips, clipId);
  const affected = pair ? [pair.video, pair.audio] : [clip];
  if (affected.some(candidate => state.tracks.find(track => track.id === candidate.trackId)?.locked)) return t('The clip or its linked audio is on a locked track.');
  const batch = startBatch(speed === undefined ? 'Reverse clip' : 'Change clip speed');
  try {
    if (speed === undefined) state.toggleClipReverse(clipId);
    else if (!state.setClipSpeed(clipId, speed)) return t('Speed could not be changed. Use a magnitude between 0.1 and 10.');
    return '';
  } finally { if (batch.opened) endBatch(); }
}
