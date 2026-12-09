import type { CloudView } from '../../collab/cloudView';
import { pauseCloudUpload, useCloudUpload, type CloudUploadStatus } from '../../services/collab/media/cloudUpload';
import { formatBytes } from './formatBytes';

/** One sentence for what this device is doing with the media of the project. */
function uploadText(status: CloudUploadStatus): string | null {
  switch (status.state) {
    case 'off':
      return null;
    case 'waiting':
      return `Uploading from this device: ${status.why}`;
    case 'uploading': {
      const of = status.files > 1 ? ` (file ${status.filesDone + 1} of ${status.files})` : '';
      return `Uploading ${status.what.toLowerCase()} of ${status.file}: ${status.done} of ${status.total}${of}. This goes on only while this tab is open.`;
    }
    case 'done':
      return status.files ? 'Everything this device has is in the cloud.' : null;
    default:
      return status.message;
  }
}

/**
 * Media in the cloud (part `cloud-media`), inside "Keep in the cloud": what they take, and what this device uploads
 * now. Uploading runs only while the editor is idle; the person can stop it here. A refusal is always shown.
 */
export function CloudMediaSection({ view }: { view: CloudView }) {
  const { status, paused } = useCloudUpload();
  if (!view.media) return null;
  const text = uploadText(status);
  const problem = status.state === 'refused' || status.state === 'failed';
  return (
    <div className="collab-cloud-media">
      <p>
        Media in the cloud: {view.media.bytes === null ? 'size unknown' : formatBytes(view.media.bytes)}. Previews, pictures and analyses go up from
        the devices that have the files, so others can play them while nobody else is online.
      </p>
      {text && (
        <p className={problem ? 'collab-error' : 'collab-cloud-progress'} role={problem ? 'alert' : 'status'}>
          {text}
        </p>
      )}
      {status.state === 'done' && status.skipped.length > 0 && (
        <ul className="collab-cloud-skipped">
          {status.skipped.map(line => (
            <li key={line}>{line}</li>
          ))}
        </ul>
      )}
      <button type="button" className="collab-link" onClick={() => pauseCloudUpload(!paused)}>
        {paused ? 'Continue uploading from this device' : 'Stop uploading from this device'}
      </button>
    </div>
  );
}
