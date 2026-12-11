import { useFlashBoardRuntime } from './useFlashBoardRuntime';
import { useFlashBoardDirectChatReloadResume } from './useFlashBoardDirectChatReloadResume';
import '../media/MediaAIGenerativeTray.css';
import { formatNumber, t } from '../../../i18n';

export function FlashBoardRuntimeHost() {
  const { dismissRefundDialog, refundDialog } = useFlashBoardRuntime({ enableKeyboardDelete: false });
  // A Direct turn running when the page reloaded resumes here, whether or not a chat view is open.
  useFlashBoardDirectChatReloadResume();

  if (!refundDialog) return null;

  return (
    <div
      className="media-delete-dialog-backdrop media-refund-dialog-backdrop"
      role="presentation"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) dismissRefundDialog();
      }}
    >
      <div
        className="media-delete-dialog media-refund-dialog"
        role="dialog"
        aria-modal="true"
        aria-labelledby="media-refund-dialog-title"
      >
        <div className="media-delete-dialog-kicker">{t('Refund')}</div>
        <h3 id="media-refund-dialog-title">{t('WE are sorry!')}</h3>
        <p>{t('Here are your credits back.')}</p>
        <div className="media-delete-dialog-warning media-refund-dialog-credits">
          {t('Refunded {credits} credits', { credits: formatNumber(refundDialog.credits) })}
        </div>
        <div className="media-delete-dialog-actions">
          <button
            type="button"
            className="media-delete-dialog-button refund"
            onClick={dismissRefundDialog}
            title={t('Job {id}', { id: refundDialog.jobId })}
          >
            {t('OK')}
          </button>
        </div>
      </div>
    </div>
  );
}
