import {
  useEffect,
  useRef,
  useState,
  type CSSProperties,
} from 'react';
import './AppLoadingScreen.css';
import { t } from '../../i18n';

interface AppLoadingScreenProps {
  label?: string;
  overlay?: boolean;
  percent?: number;
}

type LoadingClipId = 'a' | 'b' | 'c' | 'd' | 'e' | 'f';

const CLIP_IDS: LoadingClipId[] = ['a', 'b', 'c', 'd', 'e', 'f'];
const CLIP_SLOTS = [
  { left: 0, top: '0.58rem' },
  { left: 34, top: '0.58rem' },
  { left: 68, top: '0.58rem' },
  { left: 0, top: '1.55rem' },
  { left: 34, top: '1.55rem' },
  { left: 68, top: '1.55rem' },
] as const;
const INITIAL_CLIP_SLOTS: Record<LoadingClipId, number> = {
  a: 0,
  b: 1,
  c: 2,
  d: 3,
  e: 4,
  f: 5,
};
const FINAL_SLOTS: Record<LoadingClipId, number> = { a: 0, b: 4, c: 2, d: 3, e: 1, f: 5 };
const INITIAL_CLIP_WIDTHS: Record<LoadingClipId, number> = {
  a: 20,
  b: 27,
  c: 31,
  d: 24,
  e: 16,
  f: 29,
};

function pickSwapPair(previousPair: string | null): [LoadingClipId, LoadingClipId] {
  let pair: [LoadingClipId, LoadingClipId] = ['a', 'b'];

  for (let attempt = 0; attempt < 5; attempt += 1) {
    const firstIndex = Math.floor(Math.random() * CLIP_IDS.length);
    let secondIndex = Math.floor(Math.random() * (CLIP_IDS.length - 1));
    if (secondIndex >= firstIndex) secondIndex += 1;
    pair = [CLIP_IDS[firstIndex], CLIP_IDS[secondIndex]];
    const pairKey = [...pair].sort().join(':');
    if (pairKey !== previousPair) break;
  }

  return pair;
}

export function AppLoadingScreen({
  label = t('Opening MasterSelects'),
  overlay = false,
  percent,
}: AppLoadingScreenProps) {
  const [clipSlots, setClipSlots] = useState(INITIAL_CLIP_SLOTS);
  const [clipWidths, setClipWidths] = useState(INITIAL_CLIP_WIDTHS);
  const [movingClipIds, setMovingClipIds] = useState<LoadingClipId[]>([]);
  const [trimmingClipId, setTrimmingClipId] = useState<LoadingClipId | null>(null);
  const previousPairRef = useRef<string | null>(null);

  useEffect(() => {
    if (percent !== undefined) return;
    if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return;

    let actionTimer: number | null = null;
    let settleTimer: number | null = null;

    const scheduleAction = (delay: number) => {
      actionTimer = window.setTimeout(() => {
        const pair = pickSwapPair(previousPairRef.current);
        previousPairRef.current = [...pair].sort().join(':');
        setMovingClipIds(pair);
        setClipSlots((currentSlots) => ({
          ...currentSlots,
          [pair[0]]: currentSlots[pair[1]],
          [pair[1]]: currentSlots[pair[0]],
        }));

        if (Math.random() < 0.55) {
          const trimTarget = pair[Math.random() < 0.5 ? 0 : 1];
          setTrimmingClipId(trimTarget);
          setClipWidths((currentWidths) => {
            const currentWidth = currentWidths[trimTarget];
            const trimAmount = 4 + Math.random() * 5;
            const wantsShorter = Math.random() < 0.5;
            let nextWidth = currentWidth + (wantsShorter ? -trimAmount : trimAmount);
            if (nextWidth < 14 || nextWidth > 31) {
              nextWidth = currentWidth + (wantsShorter ? trimAmount : -trimAmount);
            }

            return {
              ...currentWidths,
              [trimTarget]: Math.max(14, Math.min(31, nextWidth)),
            };
          });
        }

        settleTimer = window.setTimeout(() => {
          setMovingClipIds([]);
          setTrimmingClipId(null);
          scheduleAction(220);
        }, 280);
      }, delay);
    };

    scheduleAction(320);

    return () => {
      if (actionTimer !== null) window.clearTimeout(actionTimer);
      if (settleTimer !== null) window.clearTimeout(settleTimer);
    };
  }, [percent]);

  const stage = percent === undefined ? null : percent === 100 ? 'ready'
    : percent >= 70 ? 'export' : percent >= 30 ? 'edit' : 'import';
  const timeline = stage === 'export' || stage === 'ready' || (percent ?? 0) >= 55;
  const phaseLabel = stage === 'ready' ? t('Ready') : stage === 'export' ? t('Export')
    : stage === 'edit' ? t('Edit') : t('Import');

  return (
    <section
      className={`app-loading-screen ${overlay ? 'is-overlay' : ''}`.trim()}
      data-stage={stage}
      role="status"
      aria-label={label}
    >
      <div className="app-loading-lockup">
        <div className="app-loading-brand" aria-hidden="true">
          <span className="app-loading-mark">
            <i />
            <i />
            <i />
          </span>
          <span className="app-loading-wordmark">{t('MasterSelects')}</span>
        </div>

        <div className="app-loading-meta">
          <span>{label}</span>
          {percent === undefined
            ? <span className="app-loading-state" aria-hidden="true">{t('Loading')}</span>
            : <span className="app-loading-percent" aria-hidden="true">{percent}%</span>}
        </div>

        <div
          className="app-loading-progress"
          role="progressbar"
          aria-valuenow={percent}
          style={percent === undefined ? undefined : { '--position': percent + '%' } as CSSProperties}
          aria-label={t('{label} progress', { label })}
        >
          {CLIP_IDS.map((clipId) => {
            const slotIndex = timeline ? FINAL_SLOTS[clipId] : clipSlots[clipId];
            const slot = CLIP_SLOTS[slotIndex];
            const trimmed = clipId === 'a' && stage === 'edit' && !timeline;
            const width = timeline ? [26, 38, 34][slotIndex % 3] : trimmed ? 14 : clipWidths[clipId];
            const left = timeline ? [0, 27, 66][slotIndex % 3] : slot.left;
            const clipStyle = {
              '--app-loading-clip-left': `${left}%`,
              '--app-loading-clip-top': slot.top,
              '--app-loading-clip-width': `${width}%`,
            } as CSSProperties;
            const clipClassName = [
              'app-loading-clip',
              `app-loading-clip--${clipId}`,
              movingClipIds.includes(clipId) ? 'is-moving' : '',
              trimmed || trimmingClipId === clipId ? 'is-trimming' : '',
            ].filter(Boolean).join(' ');

            return (
              <span
                key={clipId}
                aria-hidden="true"
                className={clipClassName}
                data-clip-id={clipId}
                data-slot={slotIndex}
                style={clipStyle}
              />
            );
          })}
          <span className="app-loading-playhead" aria-hidden="true" />
          {stage && <span className="app-loading-render" aria-hidden="true" />}
        </div>
        {stage && (
          <div className="app-loading-story" aria-hidden="true">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
              {stage === 'import' && <path d="M12 3v12m-5-5 5 5 5-5M4 16v5h16v-5" />}
              {stage === 'edit' && <><circle cx="6" cy="6" r="3" /><circle cx="6" cy="18" r="3" /><path d="M8 8l12 12M8 16 20 4" /></>}
              {stage === 'export' && <path d="M12 16V3m-5 5 5-5 5 5M4 16v5h16v-5" />}
              {stage === 'ready' && <path d="m4 12 5 5L20 6" />}
            </svg>
            {phaseLabel}
            <span className="app-loading-reel">
              {CLIP_IDS.map(id => <i key={id} />)}
            </span>
          </div>
        )}
      </div>
    </section>
  );
}
