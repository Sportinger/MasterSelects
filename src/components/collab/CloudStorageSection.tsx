import { useEffect, useState } from 'react';
import type { CollabMember } from '../../collab/protocol';
import { CLOUD_ROOM_STATE_PARTS } from '../../collab/room/roomProtocol';
import { changeCloud, fetchCloudView, type CloudChange, type CloudView } from '../../services/collab/cloudStorage';
import { CloudMediaSection } from './CloudMediaSection';
import { formatBytes } from './formatBytes';

const collab = () => import('../../services/collab/editorCollab');
const months = (count: number) => (count === 1 ? '1 month' : `${count} months`);

/** The costs a person sees before they take them on: size, credits a month, own credits and how long they last. */
function Costs({ view, thisMonth }: { view: CloudView; thisMonth: boolean }) {
  const size = view.bytes === null ? 'its current size' : formatBytes(view.bytes);
  return (
    <p className="collab-cloud-costs">
      About <strong>{view.creditsPerMonth} credits a month</strong> at {size} ({view.terms.creditsPerGbMonth} credits per GB, at least {view.terms.minimumCreditsPerMonth}).
      {thisMonth && <> Switching on now charges <strong>{view.creditsThisMonth} credits</strong> for the rest of this month.</>}
      {' '}Your credits: {view.balance}, enough for {months(view.months)}.
    </p>
  );
}

const day = (iso: string) => new Date(iso).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' });
/**
 * Only what is true on this server: dates appear only for the steps it enforces (`readOnlyOn`, `deleteOn` and
 * `lockedAt` come from CLOUD_ENFORCE, docs/Features/Collaboration-Protocol.md, Cloud storage). Without them nothing is
 * locked or deleted, so no notice threatens a deadline.
 */
function standingText(view: CloudView): string | null {
  const deletes = view.deleteOn ? ` The cloud copy is deleted on ${day(view.deleteOn)} unless it is paid.` : '';
  if (view.lockedAt) return `Read-only in the cloud since ${day(view.lockedAt)}: nothing new is stored there until it is paid.${deletes}`;
  switch (view.standing) {
    case 'warning': return 'The credits of the paying person last less than two weeks.';
    case 'grace': return view.readOnlyOn
      ? `This month could not be paid. Everything keeps working until ${day(view.readOnlyOn)}, then the cloud copy becomes read-only.${deletes}`
      : 'This month could not be paid. Everything keeps working; the paying person needs more credits.';
    case 'read-only': return `This project has not been paid for over a month. The paying person needs more credits to keep it in the cloud.${deletes}`;
    case 'deletion-due': return `This project has not been paid for three months. The paying person needs more credits to keep it in the cloud.${deletes}`;
    default: return null;
  }
}

/**
 * "Keep in the cloud" in the dialog "People in this project" (part `cloud`): the project stays reachable while
 * nobody has it open. Managing people switch it on after seeing and accepting the costs; the payer can hand the
 * payment to another managing person, who accepts it after seeing the costs.
 */
export function CloudStorageSection({ roomId, managers, me }: { roomId: string; managers: CollabMember[]; me: string | null }) {
  const [view, setView] = useState<CloudView | null>(null), [accepted, setAccepted] = useState(false);
  const [busy, setBusy] = useState(false), [message, setMessage] = useState<string | null>(null);
  const [parts, setParts] = useState<number | null>(null);
  useEffect(() => { let live = true; void fetchCloudView(roomId).then(next => { if (live) setView(next); }); return () => { live = false; }; }, [roomId]);
  // The size is known before anything is uploaded: a project the cloud room cannot take is never offered.
  useEffect(() => { let live = true; void collab().then(({ cloudStateParts }) => { if (live) setParts(cloudStateParts()); }); return () => { live = false; }; }, [roomId]);
  if (!view || (!view.manages && view.tier === 'off')) return null;
  const change = async (next: CloudChange, after?: (on: boolean) => void) => {
    setBusy(true); setMessage(null);
    try {
      const result = await changeCloud(roomId, next);
      if (result.view) setView(result.view);
      setAccepted(false);
      if (!result.ok) { setMessage(result.message); return; }
      // Media go up as soon as the room is in the cloud or originals are switched on (part cloud-media).
      if (result.view.media && (next.action === 'enable' || next.action === 'accept' || next.action === 'originals')) {
        void import('../../services/collab/media/cloudUpload').then(({ wakeCloudUpload }) => wakeCloudUpload());
      }
      after?.(result.view.tier !== 'off');
    } finally { setBusy(false); }
  };
  // Moving the room into the cloud and back follows the payment.
  const moveRoom = (on: boolean) => { void collab().then(({ setRoomMode }) => setRoomMode(on ? 'room' : 'device')); };
  const others = managers.filter(person => person.memberId !== me);
  const offeredTo = view.offeredTo ? others.find(person => person.memberId === view.offeredTo)?.name ?? 'another managing person' : null;
  const accept = (label: string, action: () => void) => (
    <>
      <label className="collab-cloud-accept"><input type="checkbox" checked={accepted} onChange={event => setAccepted(event.target.checked)} /> I accept these costs</label>
      <button type="button" className="collab-primary" disabled={busy || !accepted} onClick={action}>{label}</button>
    </>
  );
  return (
    <section className="collab-cloud" aria-label="Keep in the cloud">
      {view.tier === 'off' ? (
        <>
          <p><strong>Keep in the cloud.</strong> The project stays reachable when nobody has it open, encrypted like now.</p>
          {view.media ? (
            <p>Previews, pictures and analyses of the media go there too, so others can play them while nobody else is online.</p>
          ) : (
            <p>Only the project itself is kept there, not videos, sound or other media files: they still come from a device that has them, once it is online.</p>
          )}
          {parts !== null && parts > CLOUD_ROOM_STATE_PARTS ? (
            <p className="collab-error" role="alert">
              This project is too large to keep in the cloud: it has more than {CLOUD_ROOM_STATE_PARTS / 4} MB of project data.
              It stays shared between the devices as before.
            </p>
          ) : (
            <>
              <Costs view={view} thisMonth />
              {accept('Keep in the cloud', () => { void change({ action: 'enable', tier: 'edit', creditsPerMonth: view.creditsPerMonth }, moveRoom); })}
            </>
          )}
        </>
      ) : (
        <>
          <p>
            <strong>Kept in the cloud</strong>, {view.creditsPerMonth} credits a month, paid {view.payer === 'you' ? 'by you' : 'by another managing person'}
            {view.paidThrough ? ` through ${view.paidThrough}` : ''}.
          </p>
          {standingText(view) && <p className="collab-error" role="alert">{standingText(view)}</p>}
          <CloudMediaSection view={view} busy={busy} change={next => { void change(next); }} />
          {view.payNow ? (
            <p>
              <button type="button" className="collab-primary" disabled={busy} onClick={() => { void change({ action: 'pay' }); }}>
                Pay now ({view.payNow} credits)
              </button>
              {' '}Paying again charges this month; months that stayed unpaid are not charged.
            </p>
          ) : null}
          {view.lockedAt && view.manages && (
            <button type="button" className="collab-link" disabled={busy} onClick={() => moveRoom(false)}>
              Back to the devices (keep editing between the devices)
            </button>
          )}
          {view.offeredToYou && (
            <div className="collab-cloud-offer">
              <p>You are asked to take over the payment. Until you accept, the person paying now keeps paying.</p>
              <Costs view={view} thisMonth={false} />
              {accept('Take over the payment', () => { void change({ action: 'accept', creditsPerMonth: view.creditsPerMonth }); })}
            </div>
          )}
          {view.payer === 'you' && others.length > 0 && (offeredTo ? (
            <p>
              Offered to {offeredTo}; you pay until they accept.{' '}
              <button type="button" className="collab-link" disabled={busy} onClick={() => { void change({ action: 'offer', memberId: null }); }}>Withdraw</button>
            </p>
          ) : (
            <label className="collab-cloud-handover">Hand the payment to
              <select value="" disabled={busy} onChange={event => { if (event.target.value) void change({ action: 'offer', memberId: event.target.value }); }}>
                <option value="">Choose…</option>
                {others.map(person => <option key={person.memberId} value={person.memberId}>{person.name}</option>)}
              </select>
            </label>
          ))}
          {view.manages && (
            <>
              <button type="button" className="collab-link" disabled={busy} onClick={() => { void change({ action: 'disable' }, moveRoom); }}>
                Stop keeping it in the cloud (this month is not refunded)
              </button>
              <p className="collab-cloud-off-note">
                {view.leftContentDays
                  ? `The cloud copy is removed a day or two after a device here has all of it, otherwise a little over ${view.leftContentDays} days after switching off.`
                  : 'The cloud copy stays in the cloud for now, without charge.'}
              </p>
            </>
          )}
        </>
      )}
      {message && <p className="collab-error" role="alert">{message}</p>}
    </section>
  );
}
