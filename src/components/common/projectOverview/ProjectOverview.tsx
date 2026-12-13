import { useEffect, useMemo, useState, type ReactNode } from 'react';
import {
  IconChevronDown, IconChevronUp, IconCloud, IconCloudOff, IconCloudUpload, IconCloudX, IconCreditCardOff,
  IconDeviceDesktopOff, IconDeviceLaptop, IconFolders, IconKey, IconList, IconLock, IconPhoto, IconUser, IconUsers, IconUserShare,
} from '@tabler/icons-react';
import type { SealedRoomEntry } from '../../../collab/accountKeyFormat';
import type { AccountProjectsAnswer } from '../../../collab/accountProjects';
import {
  ACCOUNT_KEY_CHANGED_EVENT, openSealedEntries, readAccountKeyState, sealKnownRooms, setPassphrase as setAccountPassphrase, unlockAccountKey,
  type AccountKeyState,
} from '../../../services/account/accountKey';
import type { StoredAccountKey } from '../../../services/account/accountKeyStore';
import { useCollabStore } from '../../../stores/collabStore';
import { AccountKeyPanel } from './AccountKeyPanel';
import { fetchAccountProjects, readFolderAccess } from '../../../services/collab/accountProjects';
import { readProjectRoomNotes } from '../../../services/project/projectRoomNotes';
import type { RecentProjectEntry } from '../../../services/project/recentProjects';
import { orderRecentProjectsForChoice, recentProjectLocation, type RecentProjectLocation } from '../../../services/project/recentProjectLocation';
import { isBrowserStorageFallbackActive } from '../../../services/project/core/browserStorageRoot';
import { useAccountStore } from '../../../stores/accountStore';
import { formatBytes } from '../../collab/formatBytes';
import { formatNumber, getLanguage, plural, t } from '../../../i18n';
import {
  buildOverviewRows, rowsInGroup, type FolderAccess, type OverviewGroup, type OverviewRow,
} from './projectOverviewModel';
import './ProjectOverview.css';

/** Rows shown before "Show more". */
export const OVERVIEW_FIRST_ROWS = 5;

const LOCATION_LABELS: Record<RecentProjectLocation, string> = {
  Folder: t('Folder'),
  Native: t('Native'),
  'Browser local': t('Browser local'),
  Temporary: t('Temporary'),
};

interface ProjectOverviewProps {
  /** This device's recent projects, as the caller keeps them up to date. */
  recent: readonly RecentProjectEntry[];
  /** Opens a project of this device. */
  onOpen(entry: RecentProjectEntry): void;
  /** Called before the join dialog opens for a shared project from the account (the account dialog closes). */
  onJoin?(): void;
  /** The recent entry being opened, and what its row says meanwhile. */
  busyId?: string | null;
  busyLabel?: string;
  disabled?: boolean;
  className?: string;
}

/** One pictogram with the same text as tooltip and accessible name. */
function Pictogram({ label, tone, children, badge }: { label: string; tone: string; children: ReactNode; badge?: ReactNode }) {
  return (
    <span aria-label={label} className={`project-overview-pic is-${tone}`} role="img" title={label}>
      {children}
      {badge && <span aria-hidden="true" className="project-overview-badge">{badge}</span>}
    </span>
  );
}

function CloudPictogram({ row }: { row: OverviewRow }) {
  switch (row.cloud) {
    case 'project': return <Pictogram label={t('Project data only')} tone="on"><IconCloud aria-hidden="true" /></Pictogram>;
    case 'edit': return <Pictogram label={t('In the cloud: the edit')} tone="on"><IconCloud aria-hidden="true" /></Pictogram>;
    case 'originals': return <Pictogram badge={<IconPhoto />} label={t('In the cloud: the edit and the originals')} tone="on"><IconCloud aria-hidden="true" /></Pictogram>;
    case 'uploading': return <Pictogram label={t('Originals are going up to the cloud')} tone="busy"><IconCloudUpload aria-hidden="true" /></Pictogram>;
    case 'problem': return <Pictogram label={t('Cloud copy is read-only or due for deletion')} tone="bad"><IconCloudX aria-hidden="true" /></Pictogram>;
    default: return <Pictogram label={t('Not in the cloud')} tone="off"><IconCloudOff aria-hidden="true" /></Pictogram>;
  }
}

function DevicePictogram({ row, location }: { row: OverviewRow; location: RecentProjectLocation | null }) {
  if (row.device === 'none' || !location) return <Pictogram label={t('Not on this device')} tone="off"><IconDeviceDesktopOff aria-hidden="true" /></Pictogram>;
  const where = LOCATION_LABELS[location];
  if (row.device === 'access') return <Pictogram badge={<IconLock />} label={t('On this device ({where}); folder access must be allowed again', { where })} tone="warn"><IconDeviceLaptop aria-hidden="true" /></Pictogram>;
  // A temporary copy may be cleared by the browser.
  return <Pictogram label={t('On this device ({where})', { where })} tone={location === 'Temporary' ? 'warn' : 'on'}><IconDeviceLaptop aria-hidden="true" /></Pictogram>;
}

function SharingPictogram({ row }: { row: OverviewRow }) {
  if (row.sharing === 'mine') return <Pictogram label={t('Shared by you')} tone="on"><IconUsers aria-hidden="true" /></Pictogram>;
  if (row.sharing === 'theirs') return <Pictogram label={t('Shared with you')} tone="purple"><IconUserShare aria-hidden="true" /></Pictogram>;
  return <span aria-hidden="true" className="project-overview-pic is-blank" />;
}

function PaymentPictogram({ row }: { row: OverviewRow }) {
  if (row.payment === 'due') return <Pictogram label={t('Cloud storage is not paid')} tone="bad"><IconCreditCardOff aria-hidden="true" /></Pictogram>;
  if (row.payment === 'low') return <Pictogram label={t('Your credits for cloud storage run out soon')} tone="warn"><IconCreditCardOff aria-hidden="true" /></Pictogram>;
  return <span aria-hidden="true" className="project-overview-pic is-blank" />;
}

function relativeTime(at: number | null, now: number): string {
  if (at === null) return '';
  const minutes = Math.round((now - at) / 60_000), format = new Intl.RelativeTimeFormat(getLanguage(), { numeric: 'auto' });
  if (minutes < 60) return format.format(-Math.max(1, minutes), 'minute');
  if (minutes < 24 * 60) return format.format(-Math.round(minutes / 60), 'hour');
  if (minutes < 7 * 24 * 60) return format.format(-Math.round(minutes / 1440), 'day');
  return new Intl.DateTimeFormat(getLanguage(), { day: 'numeric', month: 'short', year: now - at > 300 * 86_400_000 ? 'numeric' : undefined }).format(at);
}

interface OverviewData {
  rows: OverviewRow[];
  loadingAccount: boolean;
  /** Null signed out or where the server offers no sharing. */
  keyState: AccountKeyState | null;
  setPassphrase(passphrase: string): Promise<void>;
  unlock(passphrase: string): Promise<void>;
}

/** The data of the overview: this device's recent projects, their rooms, and the shared projects of the account. */
function useOverviewRows(recent: readonly RecentProjectEntry[], fallbackActive: boolean): OverviewData {
  // Null until the account's list arrived; a signed-out person sees only this device's projects.
  const [answer, setAnswer] = useState<AccountProjectsAnswer | null>(null);
  const [access, setAccess] = useState<FolderAccess>(new Map());
  const [key, setKey] = useState<{ state: AccountKeyState; key: StoredAccountKey | null } | null>(null);
  const [opened, setOpened] = useState<ReadonlyMap<string, SealedRoomEntry>>(new Map());
  const [version, setVersion] = useState(0);
  const signedIn = useAccountStore(state => state.session?.authenticated === true);
  const userId = useAccountStore(state => state.user?.id ?? null);
  useEffect(() => {
    let current = true;
    void readFolderAccess(recent).then(next => { if (current) setAccess(next); });
    return () => { current = false; };
  }, [recent]);
  useEffect(() => {
    const again = () => setVersion(value => value + 1);
    window.addEventListener(ACCOUNT_KEY_CHANGED_EVENT, again);
    return () => window.removeEventListener(ACCOUNT_KEY_CHANGED_EVENT, again);
  }, []);
  useEffect(() => {
    if (!signedIn) return;
    const abort = new AbortController();
    void fetchAccountProjects(abort.signal).then(next => { if (!abort.signal.aborted) setAnswer(next); });
    return () => abort.abort();
  }, [signedIn, version]);
  // The account key of this device, and the names it opens.
  useEffect(() => {
    if (!signedIn || !userId || !answer?.available) return;
    let current = true;
    void readAccountKeyState(userId, answer.kid).then(async next => {
      if (!current) return;
      setKey(next);
      if (!next.key) { setOpened(new Map()); return; }
      const names = await openSealedEntries(next.key, answer.projects);
      if (current) setOpened(names);
      // Shared projects of this device whose entry is missing go up now.
      void sealKnownRooms(userId);
    });
    return () => { current = false; };
  }, [signedIn, userId, answer]);
  const account = useMemo(() => (signedIn ? answer?.projects ?? [] : []), [signedIn, answer]);
  const rows = useMemo(() => buildOverviewRows(orderRecentProjectsForChoice(recent, fallbackActive), readProjectRoomNotes(), account, access, opened),
    [recent, fallbackActive, account, access, opened]);
  const keyState = signedIn && answer?.available ? key?.state ?? null : null;
  return {
    rows,
    loadingAccount: signedIn && answer === null,
    keyState,
    setPassphrase: async passphrase => {
      if (!userId || !answer) return;
      await setAccountPassphrase(userId, passphrase, { kid: answer.kid ?? null, projects: answer.projects }, key?.key ?? null);
    },
    unlock: async passphrase => { if (userId) await unlockAccountKey(userId, passphrase); },
  };
}

/** The join link of a shared project from the account: the account is a member already, so any invite secret does. */
function joinLinkFromAccount(roomId: string, key: string): string {
  const secret = [...crypto.getRandomValues(new Uint8Array(24))].map(byte => byte.toString(16).padStart(2, '0')).join('');
  return `${window.location.origin}/editor?join#join=${roomId}.${secret}.${key}`;
}

/**
 * The projects of this person: recently opened ones of this device first, and the shared projects of the account
 * (docs/Features/Project-Overview.md). Shown in the account dialog and in the project choice at the start.
 */
export function ProjectOverview({ recent, onOpen, onJoin, busyId = null, busyLabel, disabled = false, className = '' }: ProjectOverviewProps) {
  // Read on every render: the tab picks its browser store (OPFS or the temporary fallback) during startup.
  const fallbackActive = isBrowserStorageFallbackActive();
  const { rows, loadingAccount, keyState, setPassphrase, unlock } = useOverviewRows(recent, fallbackActive);
  const [keyOpen, setKeyOpen] = useState(false);
  const setCollabDialog = useCollabStore(state => state.setDialog);
  const keyLabel = keyState === 'unlocked' ? t('Change passphrase') : keyState === 'locked' ? t('Unlock with your passphrase') : t('Set a passphrase');
  const [group, setGroup] = useState<OverviewGroup>('all');
  const [expanded, setExpanded] = useState(false);
  // When the overview opened; relative times do not need to tick while it is shown.
  const [now] = useState(() => Date.now());
  const visible = rowsInGroup(rows, group), shown = expanded ? visible : visible.slice(0, OVERVIEW_FIRST_ROWS);
  const counts: Record<OverviewGroup, number> = { all: rows.length, mine: rowsInGroup(rows, 'mine').length, shared: rowsInGroup(rows, 'shared').length };
  const groups: { id: OverviewGroup; label: string; icon: ReactNode }[] = [
    { id: 'all', label: t('All'), icon: <IconList aria-hidden="true" /> },
    { id: 'mine', label: t('Mine'), icon: <IconUser aria-hidden="true" /> },
    { id: 'shared', label: t('Shared with me'), icon: <IconUserShare aria-hidden="true" /> },
  ];

  return (
    <section aria-labelledby="project-overview-heading" className={`project-overview ${className}`}>
      <header className="project-overview-head">
        <span className="project-overview-kicker" id="project-overview-heading"><IconFolders aria-hidden="true" />{t('Projects')}</span>
        {counts.shared > 0 && (
          <div aria-label={t('Show projects')} className="project-overview-groups" role="radiogroup">
            {groups.map(option => (
              <button
                aria-checked={group === option.id}
                className={`project-overview-group ${group === option.id ? 'is-on' : ''}`}
                key={option.id}
                onClick={() => { setGroup(option.id); setExpanded(false); }}
                onPointerUp={event => event.currentTarget.blur()}
                role="radio"
                title={option.label}
                type="button"
              >
                {option.icon}<span>{option.label}</span><b>{formatNumber(counts[option.id])}</b>
              </button>
            ))}
          </div>
        )}
        {keyState && (
          <button
            aria-expanded={keyOpen}
            aria-label={keyLabel}
            className={`project-overview-keybutton ${keyState === 'unlocked' ? 'is-quiet' : ''}`}
            onClick={() => setKeyOpen(value => !value)}
            onPointerUp={event => event.currentTarget.blur()}
            title={keyLabel}
            type="button"
          >
            {keyState === 'locked' ? <IconLock aria-hidden="true" /> : <IconKey aria-hidden="true" />}
            {keyState !== 'unlocked' && <span aria-hidden="true">{keyState === 'locked' ? t('Unlock') : t('Passphrase')}</span>}
          </button>
        )}
      </header>
      {keyOpen && keyState && <AccountKeyPanel onClose={() => setKeyOpen(false)} onSet={setPassphrase} onUnlock={unlock} state={keyState} />}
      {shown.length === 0
        ? <p className="project-overview-empty">{loadingAccount ? t('Loading…') : t('No recent projects')}</p>
        : (
          <ol className="project-overview-rows">
            {shown.map((row, index) => {
              const name = row.name ?? t('Shared project');
              const joinKey = row.joinKey, unavailable = !row.recent && !joinKey;
              const location = row.recent ? recentProjectLocation(row.recent, fallbackActive) : null;
              // Only a temporary copy says where it is: the same name may also exist as a permanent project.
              const detail = [location === 'Temporary' ? LOCATION_LABELS.Temporary : '', relativeTime(row.lastOpenedAt, now), row.bytes ? formatBytes(row.bytes) : '']
                .filter(Boolean).join(' · ');
              return (
                <li key={row.key}>
                  <button
                    className={`project-overview-row ${row.name ? '' : 'is-nameless'}`}
                    data-device={row.device}
                    data-location={location ?? undefined}
                    disabled={disabled || unavailable || busyId !== null}
                    onClick={() => {
                      if (row.recent) onOpen(row.recent);
                      else if (row.roomId && joinKey) { onJoin?.(); setCollabDialog('join', joinLinkFromAccount(row.roomId, joinKey)); }
                    }}
                    onPointerUp={event => event.currentTarget.blur()}
                    title={unavailable
                      ? keyState === 'locked' ? t('Unlock with your passphrase to see and open it') : t('Open it once on this device from its invitation link')
                      : row.recent?.path || (joinKey ? t('Get a copy of “{name}” on this device', { name }) : name)}
                    type="button"
                  >
                    <span aria-hidden="true" className="project-overview-index">{String(index + 1).padStart(2, '0')}</span>
                    <span className="project-overview-name">
                      <strong>{name}</strong>
                      <small>{busyId !== null && busyId === row.recent?.id ? busyLabel ?? t('Opening…') : detail}</small>
                    </span>
                    <span className="project-overview-pics">
                      <CloudPictogram row={row} />
                      <DevicePictogram location={location} row={row} />
                      <SharingPictogram row={row} />
                      <PaymentPictogram row={row} />
                    </span>
                  </button>
                </li>
              );
            })}
          </ol>
        )}
      {visible.length > OVERVIEW_FIRST_ROWS && (
        <button
          aria-expanded={expanded}
          className="project-overview-more"
          onClick={() => setExpanded(value => !value)}
          onPointerUp={event => event.currentTarget.blur()}
          type="button"
        >
          {expanded ? <IconChevronUp aria-hidden="true" /> : <IconChevronDown aria-hidden="true" />}
          {expanded ? t('Show fewer') : plural(visible.length - OVERVIEW_FIRST_ROWS, 'Show {count} more', 'Show {count} more')}
        </button>
      )}
    </section>
  );
}
