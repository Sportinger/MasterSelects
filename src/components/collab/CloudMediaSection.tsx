import { useState } from 'react';
import type { CloudView } from '../../collab/cloudView';
import type { CloudChange } from '../../services/collab/cloudStorage';
import { pauseCloudUpload, useCloudUpload, type CloudUploadStatus } from '../../services/collab/media/cloudUpload';
import { useMediaStore } from '../../stores/mediaStore';
import { formatBytes } from './formatBytes';

const GB = 1024 ** 3;
const creditsFor = (bytes: number, view: CloudView): number =>
  Math.max(view.terms.minimumCreditsPerMonth, Math.ceil((bytes / GB) * view.terms.creditsPerGbMonth));

/** One sentence for what this device is doing with the media of the project. */
function uploadText(status: CloudUploadStatus): string | null {
  switch (status.state) {
    case 'off':
      return null;
    case 'waiting':
      return `Uploading from this device: ${status.why}`;
    case 'uploading': {
      const of = status.files > 1 ? ` (file ${status.filesDone + 1} of ${status.files})` : '';
      const amount = `${status.done} of ${status.total}${status.unit ? ` ${status.unit}` : ''}${status.left ? `, ${status.left} left` : ''}`;
      return `Uploading ${status.what.toLowerCase()} of ${status.file}: ${amount}${of}. This goes on only while this tab is open.`;
    }
    case 'done':
      return status.files ? 'Everything this device has is in the cloud.' : null;
    default:
      return status.message;
  }
}

/** Managing people keep the originals in the cloud too, after seeing what it costs and confirming the rights. */
function Originals({ view, busy, change }: { view: CloudView; busy: boolean; change: (next: CloudChange) => void }) {
  const [confirmed, setConfirmed] = useState(false);
  const originals = useMediaStore(state => state.files.reduce((sum, media) => sum + (media.liveInput ? 0 : (media.fileSize ?? 0)), 0));
  if (view.tier === 'originals') {
    return (
      <>
        <p>Originals are kept in the cloud too. Devices load them from there while nobody else is online, never over mobile data.</p>
        {view.manages && (
          <button type="button" className="collab-link" disabled={busy} onClick={() => change({ action: 'originals', on: false })}>
            Stop keeping the originals in the cloud
          </button>
        )}
      </>
    );
  }
  if (view.media?.originalsOffAt) {
    const gone = view.leftContentDays ? 'They are removed from the cloud in the next days' : 'They stay in the cloud for now';
    return <p>The originals were switched off. {gone} and count towards the size until then.</p>;
  }
  if (!view.manages) return null;
  const now = view.bytes ?? 0, perMonth = creditsFor(now + originals, view), months = Math.floor(Math.max(0, view.balance) / perMonth);
  // Like the server (functions/lib/cloudStorage.ts, topUpCloudProject): the rest of this month, prorated by days.
  const today = new Date(), days = new Date(today.getFullYear(), today.getMonth() + 1, 0).getDate(), left = days - today.getDate() + 1;
  const thisMonth = Math.max(0, Math.ceil((perMonth * left) / days) - Math.ceil((view.creditsPerMonth * left) / days));
  return (
    <div className="collab-cloud-originals">
      <p>
        <strong>Keep the originals too.</strong> The originals of this project have {formatBytes(originals)}. With them it costs about{' '}
        <strong>{perMonth} credits a month</strong> (now {view.creditsPerMonth}). Your credits: {view.balance}, enough for{' '}
        {months === 1 ? '1 month' : `${months} months`}. As the originals come in, the rest of this month is charged for the new size: for all
        of them about <strong>{thisMonth} credits</strong> this month. Each original goes up from a device that has it, while that device is idle.
      </p>
      <label className="collab-cloud-accept">
        <input type="checkbox" checked={confirmed} onChange={event => setConfirmed(event.target.checked)} /> I hold the rights to this material and
        accept these costs
      </label>
      <button
        type="button"
        className="collab-primary"
        disabled={busy || !confirmed}
        onClick={() => change({ action: 'originals', on: true, rights: true })}
      >
        Keep the originals in the cloud
      </button>
    </div>
  );
}

/**
 * Media in the cloud (part `cloud-media`), inside "Keep in the cloud": what they take, and what this device uploads
 * now. Uploading runs only while the editor is idle; the person can stop it here. A refusal is always shown.
 */
export function CloudMediaSection({ view, busy, change }: { view: CloudView; busy: boolean; change: (next: CloudChange) => void }) {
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
      <Originals view={view} busy={busy} change={change} />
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
