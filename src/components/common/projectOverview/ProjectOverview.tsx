import { useEffect, useMemo, useState, type ReactNode } from 'react';
import {
  IconChevronDown, IconChevronUp, IconCloud, IconCloudOff, IconCloudUpload, IconCloudX, IconCreditCardOff,
  IconDeviceDesktopOff, IconDeviceLaptop, IconFolders, IconList, IconLock, IconPhoto, IconUser, IconUsers, IconUserShare,
} from '@tabler/icons-react';
import type { AccountProject } from '../../../collab/accountProjects';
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

/** The data of the overview: this device's recent projects, their rooms, and the shared projects of the account. */
function useOverviewRows(recent: readonly RecentProjectEntry[], fallbackActive: boolean): { rows: OverviewRow[]; loadingAccount: boolean } {
  // Null until the account's list arrived; a signed-out person sees only this device's projects.
  const [answer, setAnswer] = useState<AccountProject[] | null>(null);
  const [access, setAccess] = useState<FolderAccess>(new Map());
  const signedIn = useAccountStore(state => state.session?.authenticated === true);
  useEffect(() => {
    let current = true;
    void readFolderAccess(recent).then(next => { if (current) setAccess(next); });
    return () => { current = false; };
  }, [recent]);
  useEffect(() => {
    if (!signedIn) return;
    const abort = new AbortController();
    void fetchAccountProjects(abort.signal).then(next => { if (!abort.signal.aborted) setAnswer(next.projects); });
    return () => abort.abort();
  }, [signedIn]);
  const account = useMemo(() => (signedIn ? answer ?? [] : []), [signedIn, answer]), loadingAccount = signedIn && answer === null;
  const rows = useMemo(() => buildOverviewRows(orderRecentProjectsForChoice(recent, fallbackActive), readProjectRoomNotes(), account, access),
    [recent, fallbackActive, account, access]);
  return { rows, loadingAccount };
}

/**
 * The projects of this person: recently opened ones of this device first, and the shared projects of the account
 * (docs/Features/Project-Overview.md). Shown in the account dialog and in the project choice at the start.
 */
export function ProjectOverview({ recent, onOpen, busyId = null, busyLabel, disabled = false, className = '' }: ProjectOverviewProps) {
  // Read on every render: the tab picks its browser store (OPFS or the temporary fallback) during startup.
  const fallbackActive = isBrowserStorageFallbackActive();
  const { rows, loadingAccount } = useOverviewRows(recent, fallbackActive);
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
      </header>
      {shown.length === 0
        ? <p className="project-overview-empty">{loadingAccount ? t('Loading…') : t('No recent projects')}</p>
        : (
          <ol className="project-overview-rows">
            {shown.map((row, index) => {
              const name = row.name ?? t('Shared project');
              const unavailable = !row.recent;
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
                    onClick={() => { if (row.recent) onOpen(row.recent); }}
                    onPointerUp={event => event.currentTarget.blur()}
                    title={unavailable ? t('Open it once on this device from its invitation link') : row.recent?.path || name}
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
