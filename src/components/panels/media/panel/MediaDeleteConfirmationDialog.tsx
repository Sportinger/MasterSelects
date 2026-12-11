import type { Dispatch, SetStateAction } from 'react';
import {
  getMediaDeleteImpact,
  type MediaDeleteConfirmationRequest,
} from './useMediaPanelRenameDeleteCommands';
import { t } from '../../../../i18n';

interface MediaDeleteConfirmationDialogProps {
  deleteConfirmation: MediaDeleteConfirmationRequest;
  deleteConfirmationBusy: boolean;
  setDeleteConfirmation: Dispatch<SetStateAction<MediaDeleteConfirmationRequest | null>>;
  confirmMediaDelete: () => Promise<void>;
}

export function MediaDeleteConfirmationDialog({
  deleteConfirmation,
  deleteConfirmationBusy,
  setDeleteConfirmation,
  confirmMediaDelete,
}: MediaDeleteConfirmationDialogProps) {
  const impact = getMediaDeleteImpact(deleteConfirmation.mediaFiles, deleteConfirmation.usages);
  const compositionNames = [...new Map(
    deleteConfirmation.usages.flatMap(usage =>
      usage.compositions.map(composition => [composition.compositionId, composition.compositionName] as const)
    )
  ).values()];

  return (
    <div
      className="media-delete-dialog-backdrop"
      role="presentation"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget && !deleteConfirmationBusy) {
          setDeleteConfirmation(null);
        }
      }}
    >
      <div
        className="media-delete-dialog"
        role="dialog"
        aria-modal="true"
        aria-labelledby="media-delete-dialog-title"
      >
        <div className="media-delete-dialog-kicker">{t('Remove media')}</div>
        <h3 id="media-delete-dialog-title">Remove {impact.fileLabel} from the project?</h3>
        {impact.clipCount > 0 && (
          <p>
            {impact.clipCount} clip{impact.clipCount === 1 ? '' : 's'} in {impact.compositionCount} composition{impact.compositionCount === 1 ? '' : 's'} will be removed from the timeline.
          </p>
        )}
        {compositionNames.length > 0 && (
          <div className="media-delete-dialog-comps">
            {compositionNames.slice(0, 4).join(', ')}
            {compositionNames.length > 4 ? `, +${compositionNames.length - 4} more` : ''}
          </div>
        )}
        <div className="media-delete-dialog-warning">
          {t('Source files and files in the project folder stay untouched. MasterSelects never deletes media from disk.')}
        </div>
        <div className="media-delete-dialog-actions">
          <button
            type="button"
            className="media-delete-dialog-button secondary"
            disabled={deleteConfirmationBusy}
            onClick={() => setDeleteConfirmation(null)}
          >
            {t('Cancel')}
          </button>
          <button
            type="button"
            className="media-delete-dialog-button danger"
            disabled={deleteConfirmationBusy}
            onClick={confirmMediaDelete}
          >
            {deleteConfirmationBusy ? t('Removing...') : t('Remove from project')}
          </button>
        </div>
      </div>
    </div>
  );
}
