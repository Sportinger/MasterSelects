import { useCollabStore } from '../../stores/collabStore';
import { useMediaStore } from '../../stores/mediaStore';
import { continueProjectSwitchWithoutCopies } from '../../services/project/mediaCopy/projectSwitchCopyWait';
import { MediaTransfers } from '../collab/MediaTransfers';
import { CloudTransfers } from '../collab/CloudTransfers';
import { useCloudTransfersShown } from '../../services/collab/media/cloudUploadSummary';
import { LiveInputReconnectPrompt } from './LiveInputReconnectPrompt';
import { PremiereSequenceImportDialog } from './PremiereSequenceImportDialog';
import { useBottomSpace } from '../../hooks/useBottomSpace';
import { t } from '../../i18n';

export function ProjectLoadProgressOverlay() {
  const progress = useMediaStore((state) => state.projectLoadProgress);

  const transferring = useCollabStore((state) => state.transfers.length > 0);
  const cloud = useCloudTransfersShown();
  const bottomSpace = useBottomSpace('--load-progress-space');

  const percent = Math.max(0, Math.min(100, progress.percent));
  const itemText = progress.itemsTotal && progress.itemsTotal > 0
    ? `${progress.itemsDone ?? 0}/${progress.itemsTotal}`
    : null;

  return (
    <>
      {(progress.active || transferring || cloud) && (
        <div className="project-load-progress" ref={bottomSpace}>
          {progress.active && <div role="status" aria-live="polite">
          <div className="project-load-progress-head">
            <span>{t(progress.message)}</span>
            <span>{Math.round(percent)}%</span>
          </div>
          <div className="project-load-progress-bar" aria-hidden="true">
            <div style={{ width: `${percent}%` }} />
          </div>
          {(progress.detail || itemText) && (
            <div className="project-load-progress-detail">
              <span>{progress.detail && t(progress.detail)}</span>
              {itemText && <span>{itemText}</span>}
            </div>
          )}
          {progress.action === 'continue-without-copies' && (
            <div className="project-load-progress-action">
              <span>{t('Media not copied yet must be picked again in this project.')}</span>
              <button
                type="button"
                data-testid="project-switch-continue-without-copies"
                onPointerUp={(event) => event.currentTarget.blur()}
                onClick={continueProjectSwitchWithoutCopies}
              >
                {t('Continue without it')}
              </button>
            </div>
          )}
          </div>}
          <MediaTransfers />
          <CloudTransfers />
        </div>
      )}
      <LiveInputReconnectPrompt />
      <PremiereSequenceImportDialog />
    </>
  );
}
