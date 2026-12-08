import { useEffect } from 'react';
import { Logger } from '../../../services/logger';
import { runEditorOwnRevision } from '../../../services/project/repository/transaction/editorMutationRuntime';
import { useTimelineStore } from '../../../stores/timeline';

const log = Logger.create('ColorGrade');

/**
 * Gives the clip the neutral grade that keyframes and node drivers of color values need. Opening a color panel is not
 * an edit: it makes no Undo step and keeps Redo. While the project takes no writes (Undo or Redo is being applied, a
 * read-only tab, a project switch) the panel opens all the same.
 */
export function usePreparedColorGrade(clipId: string): void {
  const ensureColorCorrection = useTimelineStore(state => state.ensureColorCorrection);
  useEffect(() => {
    try { runEditorOwnRevision('Neutral color grade', 'background', () => ensureColorCorrection(clipId), { tolerateUnavailable: true }); }
    catch (error) { log.warn('The color panel opened without a stored grade; the first color change stores it', error); }
  }, [clipId, ensureColorCorrection]);
}
