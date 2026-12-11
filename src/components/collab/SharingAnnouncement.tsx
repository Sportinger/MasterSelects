import { useEffect, useState, type MouseEvent } from 'react';
import { useAccountStore } from '../../stores/accountStore';
import { useCollabStore } from '../../stores/collabStore';
import { useMediaStore } from '../../stores/mediaStore';
import { useTimelineStore } from '../../stores/timeline';
import { HowItWorks } from './HowItWorks';
import './SharingAnnouncement.css';
import { t } from '../../i18n';

const SEEN_KEY = 'ms.announcement.sharing',
  QUIET_MS = 2500,
  READ_MS = 10_000;
// Without browser storage it stays away: otherwise it would come back with every reload.
const wasSeen = (): boolean => {
  try {
    return localStorage.getItem(SEEN_KEY) !== null;
  } catch {
    return true;
  }
};
const remember = (): void => {
  try {
    localStorage.setItem(SEEN_KEY, '1');
  } catch {
    /* shown again next time at worst */
  }
};

/** Says once per person that projects can be shared. Waits for a quiet moment, takes no focus and blocks nothing. */
export function SharingAnnouncement({ quiet }: { quiet: boolean }) {
  const { available, announced, roomId, dialog, setDialog } = useCollabStore(),
    accountDialog = useAccountStore(state => state.dialog),
    openAuthDialog = useAccountStore(state => state.openAuthDialog);
  const signedIn = useAccountStore(state => state.session?.authenticated === true),
    loading = useMediaStore(state => state.projectLoadProgress.active);
  const working = useTimelineStore(state => state.isPlaying || state.isExporting);
  const [seen, setSeen] = useState(wasSeen),
    [shown, setShown] = useState(false);
  const wanted = available && !announced && !seen && !roomId,
    free = quiet && !dialog && !accountDialog && !loading;
  useEffect(() => {
    if (!wanted || !free || shown || working) return;
    const timer = window.setTimeout(() => {
      if (wasSeen()) setSeen(true);
      else setShown(true);
    }, QUIET_MS);
    return () => window.clearTimeout(timer);
  }, [wanted, free, shown, working]);
  const visible = wanted && free && shown,
    [read, setRead] = useState(false);
  // Kept with the account too, also when the person signs in later: a second device does not show it again.
  const keep = available && announced === false && (seen || read);
  useEffect(() => {
    if (keep) void fetch('/api/collab/announcement', { method: 'POST' }).catch(() => {});
  }, [keep]);
  useEffect(() => {
    if (!visible) return;
    const timer = window.setTimeout(() => {
      remember();
      setRead(true);
    }, READ_MS);
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        remember();
        setSeen(true);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [visible]);
  if (!visible) return null;
  const close = (event: MouseEvent<HTMLButtonElement>) => {
    if (event.detail > 0) event.currentTarget.blur();
    remember();
    setSeen(true);
  };
  return (
    <section className="sharing-news" data-paused={working || undefined} aria-label={t('New: edit together')}>
      <Scene />
      <button type="button" className="sharing-news-close" onClick={close} aria-label={t('Dismiss')}>
        ×
      </button>
      <div className="sharing-news-text" role="status">
        <strong>{t('Edit together, live')}</strong>
        <p>
          {signedIn
            ? t('Share a project with a link and work on the same timeline at the same time. Sharing is free.')
            : t('Sign in, share a project with a link and work on the same timeline at the same time. Sharing is free.')}{' '}
          <HowItWorks />
        </p>
      </div>
      <button
        type="button"
        className="sharing-news-action"
        onClick={event => {
          close(event);
          if (signedIn) setDialog('share');
          else openAuthDialog();
        }}
      >
        {signedIn ? t('Share this project') : t('Sign in to share')}
      </button>
    </section>
  );
}

const Pointer = ({ name, person }: { name: string; person: 'one' | 'two' }) => (
  <g className={`sharing-news-pointer sharing-news-${person}`}>
    <path d="M0 0 L0 17 L4.6 12.8 L7.6 19.4 L10.6 18 L7.7 11.6 L13.6 11.2 Z" />
    <rect x="12" y="17" width={name.length * 7 + 12} height="16" rx="8" />
    <text x="18" y="28.5">
      {name}
    </text>
  </g>
);
/** Two people move clips on one timeline. */
function Scene() {
  return (
    <svg className="sharing-news-scene" viewBox="0 0 440 148" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
      <g className="sharing-news-ruler">
        {Array.from({ length: 23 }, (_, index) => (
          <rect key={index} x={index * 20} y={14} width="1" height={index % 5 ? 4 : 8} />
        ))}
      </g>
      {[32, 68, 104].map(y => (
        <rect key={y} className="sharing-news-track" x="0" y={y} width="440" height="30" />
      ))}
      <g className="sharing-news-still">
        <rect x="18" y="35" width="92" height="24" rx="4" />
        <rect x="300" y="35" width="122" height="24" rx="4" />
        <rect x="-10" y="71" width="130" height="24" rx="4" />
        <rect x="40" y="107" width="360" height="24" rx="4" />
      </g>
      <path
        className="sharing-news-wave"
        d={Array.from({ length: 70 }, (_, index) => {
          const height = 3 + 7 * Math.abs(Math.sin(index * 0.9) * Math.cos(index * 0.23));
          return `M${47 + index * 5} ${119 - height}v${2 * height}`;
        }).join('')}
      />
      <rect className="sharing-news-clip sharing-news-one" x="118" y="35" width="104" height="24" rx="4" />
      <rect className="sharing-news-clip sharing-news-two" x="236" y="71" width="120" height="24" rx="4" />
      <g className="sharing-news-playhead">
        <path d="M-5 10h10v6l-5 5l-5 -5z" />
        <rect x="-0.75" y="14" width="1.5" height="134" />
      </g>
      <g transform="translate(176 46)">
        <Pointer name={t('You')} person="one" />
      </g>
      <g transform="translate(300 82)">
        <Pointer name="Sam" person="two" />
      </g>
    </svg>
  );
}
