import { IconCloudDownload, IconCloudUpload } from '@tabler/icons-react';
import { pauseCloudUpload, useCloudUpload, type CloudUploadStatus } from '../../services/collab/media/cloudUpload';
import { openCloudTransfers } from '../../services/collab/media/cloudUploadFiles';
import { pauseDownloads, useDownloadPause } from '../../services/collab/media/downloadPause';
import { t } from '../../i18n';

/** What goes up, as the upload says it (`what` of cloudUpload and cloudOriginals), in the interface language. */
const WHAT: Readonly<Record<string, string>> = {
  Analyses: t('analyses'),
  Previews: t('previews'),
  Originals: t('originals'),
};

/** One sentence for what this device is doing with the media of the project. */
function uploadText(status: CloudUploadStatus): string | null {
  switch (status.state) {
    case 'off':
      return null;
    case 'waiting':
      return t('Uploading from this device: {why}', { why: status.why });
    case 'uploading': {
      const counted = status.unit
        ? t('{done} of {total} {unit}', { done: status.done, total: status.total, unit: status.unit })
        : t('{done} of {total}', { done: status.done, total: status.total });
      const amount = status.left ? t('{amount}, {left} left', { amount: counted, left: status.left }) : counted;
      const values = { what: WHAT[status.what] ?? status.what.toLowerCase(), file: status.file, amount, number: status.filesDone + 1, count: status.files };
      return status.files > 1
        ? t('Uploading {what} of {file}: {amount} (file {number} of {count}). This goes on only while this tab is open.', values)
        : t('Uploading {what} of {file}: {amount}. This goes on only while this tab is open.', values);
    }
    case 'done':
      return status.files ? t('Everything this device has is in the cloud.') : null;
    default:
      return status.message;
  }
}

function Switch({ on, label, onChange }: { on: boolean; label: string; onChange: (on: boolean) => void }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={on}
      className="ms-share-switch"
      onClick={event => {
        if (event.detail > 0) event.currentTarget.blur();
        onChange(!on);
      }}
    >
      <span className="ms-share-switch-track" aria-hidden="true" />
      {label}
      <span className="ms-share-switch-state">{on ? t('On') : t('Paused')}</span>
    </button>
  );
}

/**
 * Media in the cloud (part `cloud-media`), inside "Keep in the cloud": what this device uploads now, and switches to
 * pause uploading and downloading here. Uploading runs only while the editor is idle. A refusal is always shown.
 */
export function CloudMediaSection() {
  const { status, paused } = useCloudUpload();
  const downloadsPaused = useDownloadPause(state => state.paused);
  const text = uploadText(status);
  const problem = status.state === 'refused' || status.state === 'failed';
  return (
    <section className="ms-menu-glass ms-share-device" aria-label={t('This device')}>
      <span className="ms-menu-kicker">{t('This device')}</span>
      {text && (
        <p className={problem ? 'ms-menu-message is-error' : 'ms-menu-note collab-cloud-progress'} role={problem ? 'alert' : 'status'}>
          {text}
        </p>
      )}
      {status.state === 'done' && status.skipped.length > 0 && (
        <ul className="ms-menu-note collab-cloud-skipped">
          {status.skipped.map(line => (
            <li key={line}>{line}</li>
          ))}
        </ul>
      )}
      <div className="ms-share-switches">
        <IconCloudUpload size={16} stroke={1.8} aria-hidden="true" />
        <Switch on={!paused} label={t('Upload from this device')} onChange={on => pauseCloudUpload(!on)} />
        <IconCloudDownload size={16} stroke={1.8} aria-hidden="true" />
        <Switch on={!downloadsPaused} label={t('Download originals here')} onChange={on => pauseDownloads(!on)} />
        <button type="button" className="ms-menu-link" onClick={() => openCloudTransfers()}>
          {t('Transfers')}
        </button>
      </div>
    </section>
  );
}
