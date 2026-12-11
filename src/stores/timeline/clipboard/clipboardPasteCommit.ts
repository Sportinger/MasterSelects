import type { TimelineClip } from '../../../types/timeline';
import type { Keyframe, TimelineStore } from '../types';
import { endBatch, startBatch } from '../../historyStore';
import { addNewClips } from '../helpers/newClipPlacement';
import { captureEditorTransactionBinding } from '../../../services/project/repository/transaction/editorTransactionBinding';
import { msg } from '../../../i18n';

type TimelinePatch = Partial<TimelineStore> | ((state: TimelineStore) => Partial<TimelineStore>);

interface PasteStoreAccess {
  set: (patch: TimelinePatch) => void;
  get: () => TimelineStore;
}

/**
 * Writes planned pasted clips as one history batch: one Undo step, and in browser and folder
 * projects one repository transaction (captureSnapshot does nothing there). Copies without room
 * on their track go to a free one, also inside the batch; lower pictures are placed first.
 *
 * Returns the writer for results that arrive later, such as loaded media: they join the paste
 * while it is open and otherwise land as a background revision, never as an Undo step of their own.
 */
export function commitPastedClips(
  { set, get }: PasteStoreAccess,
  newClips: readonly TimelineClip[],
  newKeyframes: Map<string, Keyframe[]>,
): (patch: TimelinePatch) => void {
  const { tracks } = get();
  const trackIndex = (clip: TimelineClip) => tracks.findIndex(track => track.id === clip.trackId);
  const historyBatch = startBatch(msg('Paste clips'));
  const transaction = captureEditorTransactionBinding(msg('Paste clips'));
  try {
    set({
      ...addNewClips(get(), newClips.toSorted((a, b) => trackIndex(b) - trackIndex(a))),
      clipKeyframes: newKeyframes,
      selectedClipIds: new Set(newClips.map(clip => clip.id)),
    });
    get().updateDuration();
    get().invalidateCache();
  } finally {
    if (historyBatch.opened) endBatch();
  }
  return patch => transaction.runLate(() => set(patch));
}
