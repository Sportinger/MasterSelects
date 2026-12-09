import type { PointerEvent } from 'react';
import { pauseCloudUpload, useCloudUpload } from '../../services/collab/media/cloudUpload';
import { openCloudTransfers, useCloudUploadFiles, type CloudFileUpload } from '../../services/collab/media/cloudUploadFiles';
import { useCloudTransfersShown, useCloudUploadSummary } from '../../services/collab/media/cloudUploadSummary';
import { pauseDownloads, useDownloadPause } from '../../services/collab/media/downloadPause';
import { formatBytes } from './formatBytes';

const blurOnPointer = (event: PointerEvent<HTMLButtonElement>): void => event.currentTarget.blur();

const stageText = (file: CloudFileUpload): string => {
  const original = `Original ${formatBytes(file.done)} of ${formatBytes(file.total)}${file.left ? `, ${file.left} left` : ''}`;
  if (file.problem) return file.stage === 'original' ? `${original}. Preview could not be made` : 'Preview could not be made';
  switch (file.stage) {
    case 'previews':
      return file.total ? `Previews ${file.done} of ${file.total}` : file.note ?? 'No preview needed';
    case 'original':
      return original;
    case 'done':
      return file.note ?? 'In the cloud';
    case 'skipped':
      return file.note ?? 'Stays on the devices';
    default:
      return 'Waiting';
  }
};
const ORDER: Record<CloudFileUpload['stage'], number> = { original: 0, previews: 0, waiting: 1, skipped: 2, done: 3 };
const rank = (file: CloudFileUpload): number => (file.problem ? -1 : ORDER[file.stage]);

/**
 * The transfers window of a shared project: what goes into the cloud from this device, file by file, what waits and
 * why, and the pause for uploads and for the originals coming here. Part of the editor's status card, like the
 * transfers of shared media. Opens by itself when an upload begins, can be closed, and keeps out of the way while
 * the person edits or plays.
 */
export function CloudTransfers() {
  const shown = useCloudTransfersShown(), summary = useCloudUploadSummary();
  const files = useCloudUploadFiles(state => state.files);
  const uploadPaused = useCloudUpload(state => state.paused);
  const { paused: downloadPaused, held } = useDownloadPause();
  const waiting = Object.values(held);
  const problem = summary.state === 'refused' || summary.state === 'failed';
  if (!shown) return null;
  const sorted = files.toSorted((a, b) => rank(a) - rank(b));
  return (
    <section className="media-transfers cloud-transfers" aria-label="Cloud transfers" data-testid="cloud-transfers">
      <div className="media-transfers-line">
        <strong className="media-transfers-name">↑ {summary.line || 'Cloud transfers'}</strong>
        <button type="button" className="cloud-transfers-close" title="Close" aria-label="Close the transfers window"
          onPointerUp={blurOnPointer} onClick={() => openCloudTransfers(false)}>
          ×
        </button>
      </div>
      {summary.why && (
        <p className={problem ? 'collab-error' : 'cloud-transfers-why'} role={problem ? 'alert' : 'status'}>
          {summary.why}
        </p>
      )}
      {summary.state !== 'off' && sorted.length > 0 && (
        <ul>
          {sorted.map(file => (
            <li key={file.id} title={file.problem}>
              <span className="media-transfers-line">
                <span className="media-transfers-name">{file.name}</span>
                <small>{stageText(file)}</small>
              </span>
            </li>
          ))}
        </ul>
      )}
      {waiting.length > 0 && (
        <p className="cloud-transfers-why">
          ↓ Paused: {waiting.slice(0, 3).join(', ')}
          {waiting.length > 3 ? ` and ${waiting.length - 3} more` : ''}
        </p>
      )}
      <div className="cloud-transfers-actions">
        {summary.state !== 'off' && (
          <button type="button" onPointerUp={blurOnPointer} onClick={() => pauseCloudUpload(!uploadPaused)}>
            {uploadPaused ? 'Continue uploading' : 'Pause uploading'}
          </button>
        )}
        <button type="button" onPointerUp={blurOnPointer} onClick={() => pauseDownloads(!downloadPaused)}>
          {downloadPaused ? 'Continue downloading' : 'Pause downloading'}
        </button>
      </div>
    </section>
  );
}
