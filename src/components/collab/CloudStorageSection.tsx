import { useEffect, useState } from 'react';
import { IconCloud } from '@tabler/icons-react';
import type { CollabMember } from '../../collab/protocol';
import { CLOUD_ROOM_STATE_PARTS } from '../../collab/room/roomProtocol';
import { changeCloud, fetchCloudView, type CloudChange, type CloudView } from '../../services/collab/cloudStorage';
import { useMediaStore } from '../../stores/mediaStore';
import { CloudMediaSection } from './CloudMediaSection';
import { CloudPlanCard, CloudTierCard } from './CloudTiers';
import { creditsFor, planMissing, tierPrices, type CloudTier } from './cloudTierPrices';
import { CloudUsage } from './CloudUsage';
import { formatBytes } from './formatBytes';
import { getLanguage, plural, t } from '../../i18n';
import { tr } from '../../i18n/rich';

const collab = () => import('../../services/collab/editorCollab');
const monthsText = (count: number) => plural(count, '{count} month', '{count} months');
const enoughFor = (balance: number, months: number) =>
  t('Your credits: {balance}, enough for {months}.', { balance, months: monthsText(months) });

/** The costs a person sees before they take them on: size, credits a month, own credits and how long they last. */
function Costs({ view, thisMonth }: { view: CloudView; thisMonth: boolean }) {
  const size = view.bytes === null ? t('its current size') : formatBytes(view.bytes);
  return (
    <p className="ms-menu-note collab-cloud-costs">
      {tr('About {credits} at {size} ({perGb} credits per GB, at least {minimum}).', {
        credits: <strong>{t('{count} credits a month', { count: view.creditsPerMonth })}</strong>,
        size,
        perGb: view.terms.creditsPerGbMonth,
        minimum: view.terms.minimumCreditsPerMonth,
      })}
      {thisMonth && <> {tr('Switching on now charges {credits} for the rest of this month.', {
        credits: <strong>{t('{count} credits', { count: view.creditsThisMonth })}</strong>,
      })}</>}
      {' '}{enoughFor(view.balance, view.months)}
    </p>
  );
}

const day = (iso: string) => new Date(iso).toLocaleDateString(getLanguage() === 'en' ? 'en-GB' : getLanguage(), { day: 'numeric', month: 'long', year: 'numeric' });
/**
 * Only what is true on this server: dates appear only for the steps it enforces (`readOnlyOn`, `deleteOn` and
 * `lockedAt` come from CLOUD_ENFORCE, docs/Features/Collaboration-Protocol.md, Cloud storage). Without them nothing is
 * locked or deleted, so no notice threatens a deadline.
 */
function standingText(view: CloudView): string | null {
  const deletes = view.deleteOn ? t('The cloud copy is deleted on {date} unless it is paid.', { date: day(view.deleteOn) }) : null;
  const withDeletes = (text: string) => (deletes ? `${text} ${deletes}` : text);
  if (view.lockedAt) return withDeletes(t('Read-only in the cloud since {date}: nothing new is stored there until it is paid.', { date: day(view.lockedAt) }));
  switch (view.standing) {
    case 'warning': return t('The credits of the paying person last less than two weeks.');
    case 'grace': return view.readOnlyOn
      ? withDeletes(t('This month could not be paid. Everything keeps working until {date}, then the cloud copy becomes read-only.', { date: day(view.readOnlyOn) }))
      : t('This month could not be paid. Everything keeps working; the paying person needs more credits.');
    case 'read-only': return withDeletes(t('This project has not been paid for over a month. The paying person needs more credits to keep it in the cloud.'));
    case 'deletion-due': return withDeletes(t('This project has not been paid for three months. The paying person needs more credits to keep it in the cloud.'));
    default: return null;
  }
}

/** Keeping the originals too: what it costs, and the rights the managing person confirms. */
function OriginalsCosts({ view, originals }: { view: CloudView; originals: number }) {
  const now = view.bytes ?? 0, perMonth = creditsFor(now + originals, view), months = Math.floor(Math.max(0, view.balance) / perMonth);
  // Like the server (functions/lib/cloudStorage.ts, topUpCloudProject): the rest of this month, prorated by days.
  const today = new Date(), days = new Date(today.getFullYear(), today.getMonth() + 1, 0).getDate(), left = days - today.getDate() + 1;
  const thisMonth = Math.max(0, Math.ceil((perMonth * left) / days) - Math.ceil((view.creditsPerMonth * left) / days));
  return (
    <p className="ms-menu-note">
      <strong>{t('Keep the originals too.')}</strong>{' '}
      {tr('The originals of this project have {size}. With them it costs about {credits} (now {now}).', {
        size: formatBytes(originals),
        credits: <strong>{t('{count} credits a month', { count: perMonth })}</strong>,
        now: view.creditsPerMonth,
      })}{' '}
      {enoughFor(view.balance, months)}{' '}
      {tr('As the originals come in, the rest of this month is charged for the new size: for all of them about {credits} this month.', {
        credits: <strong>{t('{count} credits', { count: thisMonth })}</strong>,
      })}{' '}
      {t('Each original goes up from a device that has it, while that device is idle.')}
    </p>
  );
}

/**
 * "Keep in the cloud" in the dialog "People in this project" (part `cloud`): the project stays reachable while
 * nobody has it open. Choose between devices, project data only, previews or the project with
 * its originals. Managing people switch tiers after seeing and accepting the costs; the payer can hand the payment
 * to another managing person, who accepts it after seeing the costs.
 */
export function CloudStorageSection({ roomId, managers, me, onShowPlans }: {
  roomId: string; managers: CollabMember[]; me: string | null; onShowPlans?: () => void;
}) {
  const [view, setView] = useState<CloudView | null>(null), [accepted, setAccepted] = useState(false);
  const [busy, setBusy] = useState(false), [message, setMessage] = useState<string | null>(null);
  const [parts, setParts] = useState<number | null>(null);
  const [choice, setChoice] = useState<CloudTier | null>(null);
  const localOriginals = useMediaStore(state => state.files.reduce((sum, media) => sum + (media.liveInput ? 0 : (media.fileSize ?? 0)), 0));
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
      setChoice(null);
      // Media go up as soon as the room is in the cloud or originals are switched on (part cloud-media).
      if (result.view.tier !== 'project' && result.view.media && (next.action === 'enable' || next.action === 'accept' || next.action === 'originals')) {
        void import('../../services/collab/media/cloudUpload').then(({ wakeCloudUpload }) => wakeCloudUpload());
      }
      after?.(result.view.tier !== 'off');
    } finally { setBusy(false); }
  };
  // Moving the room into the cloud and back follows the payment.
  const moveRoom = (on: boolean) => { void collab().then(({ setRoomMode }) => setRoomMode(on ? 'room' : 'device')); };
  const others = managers.filter(person => person.memberId !== me);
  const offeredName = view.offeredTo ? others.find(person => person.memberId === view.offeredTo)?.name ?? null : null;
  const accept = (label: string, action: () => void, rights = false) => (
    <div className="ms-share-confirm-row">
      <label className="collab-cloud-accept">
        <input type="checkbox" checked={accepted} onChange={event => setAccepted(event.target.checked)} />{' '}
        {rights ? t('I hold the rights to this material and accept these costs') : t('I accept these costs')}
      </label>
      <button type="button" className="ms-menu-primary" disabled={busy || !accepted} onClick={action}>{label}</button>
    </div>
  );
  const tooLarge = parts !== null && parts > CLOUD_ROOM_STATE_PARTS;
  const prices = tierPrices(view, localOriginals);
  const on = view.tier !== 'off';
  const canChoose = (tier: CloudTier) => view.manages && !view.lockedAt && tier !== view.tier && (
    tier === 'edit' || tier === 'project' ? view.tier === 'off' && !tooLarge
      : tier === 'originals' ? view.tier === 'edit' && !!view.media && !view.media.originalsOffAt && !planMissing(view) : false);
  const chooseButton = (tier: CloudTier) => canChoose(tier) && (
    <button
      type="button"
      className="ms-menu-secondary ms-share-tier-action"
      aria-expanded={choice === tier}
      aria-controls="ms-share-cloud-confirm"
      onClick={event => {
        if (event.detail > 0) event.currentTarget.blur();
        setAccepted(false);
        setChoice(choice === tier ? null : tier);
      }}
    >
      {choice === tier ? t('Selected') : t('Choose')}
    </button>
  );
  const standing = standingText(view);
  const kept = <strong>{t('Kept in the cloud')}</strong>;
  const keptLine = () => {
    const values = { kept, count: view.creditsPerMonth, month: view.paidThrough ?? '' };
    if (view.payer === 'you') return view.paidThrough
      ? tr('{kept}, {count} credits a month, paid by you through {month}.', values)
      : tr('{kept}, {count} credits a month, paid by you.', values);
    return view.paidThrough
      ? tr('{kept}, {count} credits a month, paid by another managing person through {month}.', values)
      : tr('{kept}, {count} credits a month, paid by another managing person.', values);
  };
  return (
    <section className="ms-share-cloud" aria-label={t('Keep in the cloud')}>
      <div className="ms-share-section-head">
        <IconCloud size={18} stroke={1.8} aria-hidden="true" />
        <strong>{t('Keep in the cloud')}</strong>
        {view.media ? null : <span className="ms-menu-note">{t('Media files still come from a device that has them.')}</span>}
      </div>
      <ul className="ms-share-tiers" aria-label={t('Cloud options')}>
        <CloudTierCard tier="off" active={!on} price={prices.off}>
          {on && view.manages && (
            <>
              <button type="button" className="ms-menu-secondary ms-share-tier-action" disabled={busy} onClick={() => { void change({ action: 'disable' }, moveRoom); }}>
                {t('Stop keeping it in the cloud (this month is not refunded)')}
              </button>
              <span className="ms-menu-note collab-cloud-off-note">
                {view.leftContentDays
                  ? t('The cloud copy is removed a day or two after a device here has all of it, otherwise a little over {days} days after switching off.', { days: view.leftContentDays })
                  : t('The cloud copy stays in the cloud for now, without charge.')}
              </span>
            </>
          )}
        </CloudTierCard>
        {(view.media || view.tier === 'project') && (
          <CloudTierCard tier="project" active={view.tier === 'project'} price={prices.project}>
            {chooseButton('project')}
          </CloudTierCard>
        )}
        <CloudTierCard tier="edit" previews={!!view.media} active={view.tier === 'edit'} price={prices.edit}>
          {tooLarge && !on && (
            <p className="ms-menu-message is-error" role="alert">
              {t('This project is too large to keep in the cloud: it has more than {size} MB of project data. It stays shared between the devices as before.', { size: CLOUD_ROOM_STATE_PARTS / 4 })}
            </p>
          )}
          {view.tier === 'originals' && view.manages && (
            <button type="button" className="ms-menu-secondary ms-share-tier-action" disabled={busy} onClick={() => { void change({ action: 'originals', on: false }); }}>
              {t('Stop keeping the originals in the cloud')}
            </button>
          )}
          {chooseButton('edit')}
        </CloudTierCard>
        {view.media && (
          <CloudTierCard tier="originals" active={view.tier === 'originals'} price={prices.originals}>
            {view.media.originalsOffAt && (
              <span className="ms-menu-note">
                {view.leftContentDays
                  ? t('The originals were switched off. They are removed from the cloud in the next days and count towards the size until then.')
                  : t('The originals were switched off. They stay in the cloud for now and count towards the size until then.')}
              </span>
            )}
            {view.tier === 'off' && view.manages && <span className="ms-menu-note">{t('After Project and previews.')}</span>}
            {planMissing(view) && view.tier !== 'originals' && <span className="ms-menu-pill is-gold">{t('Needs a plan')}</span>}
            {chooseButton('originals')}
          </CloudTierCard>
        )}
      </ul>
      {view.tier !== 'project' && <CloudPlanCard view={view} onShowPlans={onShowPlans} />}
      {(choice === 'edit' || choice === 'project') && canChoose(choice) && (
        <div id="ms-share-cloud-confirm" className="ms-menu-glass is-gold ms-share-confirm">
          <p className="ms-menu-note">
            <strong>{t('Keep in the cloud.')}</strong>{' '}
            {t('The project stays reachable when nobody has it open, encrypted like now.')}{' '}
            {choice === 'project'
              ? t('Only the edit, history, comments and media references are stored. Relink missing originals locally.')
              : view.media
              ? t('Previews, pictures and analyses of the media go there too, so others can play them while nobody else is online.')
              : t('Only the project itself is kept there, not videos, sound or other media files: they still come from a device that has them, once it is online.')}
          </p>
          {choice === 'project' && !!view.media?.bytes && (
            <p className="ms-menu-note">{t('Previously uploaded media are not deleted by this choice.')}</p>
          )}
          <Costs view={view} thisMonth />
          {accept(t('Keep in the cloud'), () => { void change({ action: 'enable', tier: choice, creditsPerMonth: view.creditsPerMonth }, moveRoom); })}
        </div>
      )}
      {choice === 'originals' && canChoose('originals') && (
        <div id="ms-share-cloud-confirm" className="ms-menu-glass is-gold ms-share-confirm collab-cloud-originals">
          <OriginalsCosts view={view} originals={localOriginals} />
          {accept(t('Keep the originals in the cloud'), () => { void change({ action: 'originals', on: true, rights: true }); }, true)}
        </div>
      )}
      {on && (
        <p className="ms-menu-note">
          {keptLine()}
          {view.tier === 'originals' && <> {t('Originals are kept in the cloud too. Devices load them from there while nobody else is online, never over mobile data.')}</>}
        </p>
      )}
      {on && standing && <p className="ms-menu-message is-error" role="alert">{standing}</p>}
      {on && view.payNow ? (
        <div className="ms-share-confirm-row">
          <button type="button" className="ms-menu-primary" disabled={busy} onClick={() => { void change({ action: 'pay' }); }}>
            {t('Pay now ({count} credits)', { count: view.payNow })}
          </button>
          <span className="ms-menu-note">{t('Paying again charges this month; months that stayed unpaid are not charged.')}</span>
        </div>
      ) : null}
      {on && view.lockedAt && view.manages && (
        <button type="button" className="ms-menu-secondary" disabled={busy} onClick={() => moveRoom(false)}>
          {t('Back to the devices (keep editing between the devices)')}
        </button>
      )}
      {on && view.offeredToYou && (
        <div className="ms-menu-glass is-gold ms-share-confirm collab-cloud-offer">
          <p className="ms-menu-note">{t('You are asked to take over the payment. Until you accept, the person paying now keeps paying.')}</p>
          <Costs view={view} thisMonth={false} />
          {accept(t('Take over the payment'), () => { void change({ action: 'accept', creditsPerMonth: view.creditsPerMonth }); })}
        </div>
      )}
      {on && view.payer === 'you' && others.length > 0 && (view.offeredTo ? (
        <p className="ms-menu-note">
          {offeredName
            ? t('Offered to {name}; you pay until they accept.', { name: offeredName })
            : t('Offered to another managing person; you pay until they accept.')}{' '}
          <button type="button" className="ms-menu-link" disabled={busy} onClick={() => { void change({ action: 'offer', memberId: null }); }}>{t('Withdraw')}</button>
        </p>
      ) : (
        <label className="collab-cloud-handover ms-share-line">
          <span className="ms-menu-sub">{t('Hand the payment to')}</span>
          <select className="ms-share-select" value="" disabled={busy} onChange={event => { if (event.target.value) void change({ action: 'offer', memberId: event.target.value }); }}>
            <option value="">{t('Choose…')}</option>
            {others.map(person => <option key={person.memberId} value={person.memberId}>{person.name}</option>)}
          </select>
        </label>
      ))}
      {on && view.usage && <CloudUsage usage={view.usage} />}
      {on && view.tier !== 'project' && view.media && <CloudMediaSection />}
      {message && <p className="ms-menu-message is-error" role="alert">{message}</p>}
    </section>
  );
}
