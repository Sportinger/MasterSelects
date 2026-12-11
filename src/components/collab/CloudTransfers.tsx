import { useEffect, useRef, type PointerEvent } from 'react';
import { pauseCloudUpload, useCloudUpload, wakeCloudUpload } from '../../services/collab/media/cloudUpload';
import { resumeFolderAccess } from '../../services/project/folderAccess/folderAccessResume';
import { foldCloudTransfers, openCloudTransfers, useCloudUploadFiles } from '../../services/collab/media/cloudUploadFiles';
import { useCloudTransfersShown, useCloudUploadSummary } from '../../services/collab/media/cloudUploadSummary';
import { pauseDownloads, useDownloadPause } from '../../services/collab/media/downloadPause';
import { FOLD_AFTER_MS, foldedLine, stageText, transferRows } from './cloudTransferRows';
import { t } from '../../i18n';

const blurOnPointer = (event: PointerEvent<HTMLButtonElement>): void => event.currentTarget.blur();
/**
 * The transfers window of a shared project: what goes into the cloud from this device, file by file, what waits and
 * why, and the pause for uploads and for the originals coming here. Part of the editor's status card, like the
 * transfers of shared media. Opens large when an upload begins, folds itself after a moment to one line with a
 * progress bar, unfolds on a click (kept for the pass), and can be closed. A problem keeps it open.
 */
export function CloudTransfers() {
  const shown = useCloudTransfersShown(), summary = useCloudUploadSummary();
  const files = useCloudUploadFiles(state => state.files);
  const collapsed = useCloudUploadFiles(state => state.collapsed), unfolded = useCloudUploadFiles(state => state.unfoldedInPass);
  const uploadPaused = useCloudUpload(state => state.paused);
  const { paused: downloadPaused, held } = useDownloadPause();
  const waiting = Object.values(held);
  const problem = summary.state === 'refused' || summary.state === 'failed';
  const section = useRef<HTMLElement>(null);
  // Folds itself once after opening: never while a problem is to be read, after someone unfolded it, or while the
  // keyboard focus is inside (folding would take the focus away).
  useEffect(() => {
    if (!shown || collapsed || unfolded || problem) return;
    const timer = setTimeout(() => {
      if (!section.current?.contains(document.activeElement)) foldCloudTransfers(true, false);
    }, FOLD_AFTER_MS);
    return () => clearTimeout(timer);
  }, [shown, collapsed, unfolded, problem]);
  if (!shown) return null;
  const { listed, inCloud } = transferRows(files);
  const needsAccess = files.some(file => file.access);
  const folded = collapsed && !problem;
  const bar = summary.percent !== null && summary.state !== 'done' && summary.state !== 'off';
  return (
    <section ref={section} className={`media-transfers cloud-transfers${folded ? ' is-folded' : ''}`} aria-label={t('Cloud transfers')} data-testid="cloud-transfers">
      <div className="media-transfers-line">
        <button type="button" className="cloud-transfers-fold" aria-expanded={!folded} title={folded ? t('Show the files') : t('Fold')}
          onPointerUp={blurOnPointer} onClick={() => foldCloudTransfers(!folded)}>
          <span className="media-transfers-name">↑ {folded ? foldedLine(summary) : summary.line || t('Cloud transfers')}</span>
        </button>
        <button type="button" className="cloud-transfers-close" title={t('Close')} aria-label={t('Close the transfers window')}
          onPointerUp={blurOnPointer} onClick={() => openCloudTransfers(false)}>
          ×
        </button>
      </div>
      {bar && (
        <div className="cloud-transfers-bar" role="progressbar" aria-label={t('Uploaded')} aria-valuemin={0} aria-valuemax={100}
          aria-valuenow={summary.percent ?? 0}>
          <span style={{ width: `${summary.percent}%` }} />
        </div>
      )}
      <div className="cloud-transfers-body" inert={folded}>
        <div>
          {summary.originalsLine && <p className="cloud-transfers-why">{summary.originalsLine}</p>}
          {summary.why && (
            <p className={problem ? 'collab-error' : 'cloud-transfers-why'} role={problem ? 'alert' : 'status'}>
              {summary.why}
            </p>
          )}
          {summary.state !== 'off' && listed.length + inCloud > 0 && (
            <ul>
              {listed.map(file => (
                <li key={file.id} className={file.problem ? 'has-problem' : undefined} title={file.problem}>
                  <span className="media-transfers-line">
                    <span className="media-transfers-name">{file.name}</span>
                    <small>{stageText(file)}</small>
                  </span>
                </li>
              ))}
              {inCloud > 0 && (
                <li className="cloud-transfers-summed">
                  <span className="media-transfers-line">
                    <span className="media-transfers-name">{t('{count} in the cloud', { count: inCloud })}</span>
                  </span>
                </li>
              )}
            </ul>
          )}
          {waiting.length > 0 && (
            <p className="cloud-transfers-why">
              ↓ {waiting.length > 3
                ? t('Paused: {names} and {count} more', { names: waiting.slice(0, 3).join(', '), count: waiting.length - 3 })
                : t('Paused: {names}', { names: waiting.join(', ') })}
            </p>
          )}
          <div className="cloud-transfers-actions">
            {needsAccess && (
              // The browser's permission prompt needs this click: the resume starts synchronously in it.
              <button type="button" onPointerUp={blurOnPointer} onClick={() => void resumeFolderAccess().then(() => wakeCloudUpload())}>
                {t('Allow folder access')}
              </button>
            )}
            {summary.state !== 'off' && (
              <button type="button" onPointerUp={blurOnPointer} onClick={() => pauseCloudUpload(!uploadPaused)}>
                {uploadPaused ? t('Continue uploading') : t('Pause uploading')}
              </button>
            )}
            <button type="button" onPointerUp={blurOnPointer} onClick={() => pauseDownloads(!downloadPaused)}>
              {downloadPaused ? t('Continue downloading') : t('Pause downloading')}
            </button>
          </div>
        </div>
      </div>
    </section>
  );
}
