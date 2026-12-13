import { memo, useEffect, useId, useRef, useState } from 'react';
import { t } from '../../i18n';
import './StartupFilm.css';

const DROP = 600;
const EDIT = 3 * DROP;
const CUT = EDIT + 930;
const RIPPLE = CUT + 480;
const EXPORT = RIPPLE + 470;
const DURATION = 1600;
const FINISH = EXPORT + DURATION;
const SHOTS = [0, 1, 2] as const;
const START = 36;
const SPAN = 360;
const lane = (index: number) => START + 136 * index;
const clamp = (x: number) => Math.min(1, Math.max(0, x));
function ease(x: number) {
  const u = clamp(x);
  return u * u * (3 - 2 * u);
}

// The three negatives are shared by the source bin, the timeline and the drag proxy.
const Negatives = memo(function Negatives({ prefix }: { prefix: string }) {
  return (
    <defs>
      <linearGradient id={prefix + 'sky'} x2="0" y2="1">
        <stop stopColor="#727272" />
        <stop offset="1" stopColor="#e4e4e4" />
      </linearGradient>
      {SHOTS.map(i => (
        <symbol key={i} id={prefix + i} viewBox="0 0 132 56" preserveAspectRatio="none">
          <rect width="132" height="56" fill={'url(#' + prefix + 'sky)'} />
          {i === 0 && <>
            <circle cx="98" cy="15" r="8" fill="#eee" />
            <path fill="#626262" d="M0 39 21 21 38 31 63 8 105 38 120 24 132 32V56H0Z" />
            <path fill="#e1e1e1" d="m43 27 20-19 21 15-15-6-4 4-6-5Z" />
            <path fill="#252525" d="M0 25 43 41 70 33 98 44 132 30V56H0Z" />
          </>}
          {i === 1 && <>
            <circle cx="53" cy="27" r="17" fill="#f3f3f3" />
            <path fill="#383838" d="M0 33H132V56H0Z" />
            <path stroke="#ccc" strokeWidth="1.6" d="M33 35h43m-31 4h26m-32 4h22m-14 4h20m-16 5h7" />
            <path fill="#181818" d="M76 56 103 41 112 39 132 20V56Z" />
          </>}
          {i === 2 && <>
            <path fill="#555" d="M0 35h12V23h18v8h10V19h10v22h82v15H0Z" />
            <path fill="#232323" d="M0 48h29V33h19v10h15V15h7V8h5v7h6v30h8V30h18v9h7V20h18v36H0Z" />
            <path stroke="#ddd" strokeWidth="2" strokeDasharray="2 4" d="M68 19v27m7-27v18m20-3v17m25-25v14" />
          </>}
        </symbol>
      ))}
      {SHOTS.map(i => (
        <symbol key={i} id={prefix + 'wave' + i} viewBox="0 0 132 20" preserveAspectRatio="none">
          {Array.from({ length: 64 }, (_, n) => {
            const h = 1 + 8 * Math.abs(Math.sin(n * 0.21 + i) * Math.cos(n * 1.7 + i));
            return <path key={n} stroke="#bdbdbd" d={`M${3 + n * 2} ${10 - h}v${h * 2}`} />;
          })}
        </symbol>
      ))}
    </defs>
  );
});

function position(i: number, time: number) {
  const drag = ease((time - i * DROP - 120) / 370);
  const swap = ease((time - EDIT - 130) / 610);
  const ripple = ease((time - RIPPLE) / 350);
  const lift = i === 2 ? Math.sin(Math.PI * swap) : 0;
  return {
    x: lane(i) + (i === 2 ? -136 * swap : i === 1 ? 136 * swap - 44 * ripple : 0),
    y: 6 + drag * 106 - lift * 46,
    drag,
  };
}

function cursor(time: number) {
  if (time < EDIT) {
    const i = Math.floor(time / DROP);
    const { x, y } = position(i, time);
    if (i > 0 && time % DROP < 120) {
      const travel = ease(time % DROP / 120);
      return [x + 62 - 136 * (1 - travel), 26 + 106 * (1 - travel)];
    }
    return [x + 62, y + 20];
  }
  const moving = position(2, time);
  const trim = ease((time - EDIT - 740) / 190);
  return [moving.x + 62 + 26 * trim, moving.y + 20 + 10 * trim];
}

function MiniTimeline({ time }: { time: number }) {
  const prefix = useId();
  const [x, y] = cursor(time);
  const cut = time >= CUT;
  const render = clamp((time - EXPORT) / DURATION);
  const exporting = time >= EXPORT;
  const tail = 1 - ease((time - CUT - 100) / 260);
  const head = START + SPAN * render;
  return (
    <svg className="startup-timeline" viewBox="0 0 448 188" aria-hidden="true">
      <Negatives prefix={prefix} />
      {SHOTS.map(i => (
        <g key={i}>
          <use href={'#' + prefix + i} x={lane(i)} y="6" width="132" height="56"
            opacity={time < i * DROP + 120 ? 1 : 0.35} />
          <rect x={lane(i) + 5} y="11" width="23" height="14" rx="2" fill="#111" />
          <text x={lane(i) + 10} y="21" fill="white" fontSize="10">0{i + 1}</text>
        </g>
      ))}
      <path stroke="#363636" d="M0 78H444M0 107H444M0 147H444M0 175H444" />
      <path stroke="#999" strokeWidth="1.6" fill="none" d="M3 121h12v10H3zM15 124l6-3v10l-6-3M3 159h2m2-4v9m4-13v17m4-13v10m4-7v4" />
      {Array.from({ length: 41 }, (_, i) => (
        <path key={i} stroke="#666" d={`M${START + i * 10} 104v${i % 5 ? -4 : -9}`} />
      ))}
      {[0, 1, 2, 3, 4].map(i => (
        <text key={i} x={START + i * 100} y="91" textAnchor="middle" fill="#999" fontSize="10">0{i}</text>
      ))}
      {SHOTS.map(i => {
        const pos = position(i, time);
        const width = i === 2 && cut ? 88 : 132;
        if (pos.drag === 0) return null;
        return (
          <g key={i} transform={`translate(${pos.x} ${pos.y})`} data-clip-id={i}>
            <svg width={width} height="58" overflow="hidden">
              <use href={'#' + prefix + i} width="132" height="33" />
              <rect y="38" width="132" height="20" rx="2" fill="#383838" />
              <use href={'#' + prefix + 'wave' + i} y="38" width="132" height="20" />
            </svg>
            {i === 2 && cut && tail > 0 && (
              <g opacity={tail} transform={`translate(91 ${(1 - tail) * 15})`}>
                <svg width="41" height="58" viewBox="91 0 41 58" overflow="hidden">
                  <use href={'#' + prefix + i} width="132" height="33" />
                  <use href={'#' + prefix + 'wave' + i} y="38" width="132" height="20" />
                </svg>
              </g>
            )}
            {pos.y < 112 && <rect width={width} height="58" stroke="white" fill="none" rx="2" />}
          </g>
        );
      })}
      {cut && time < RIPPLE && <path stroke="white" strokeWidth="2" d="M260 105v69" />}
      {time < EDIT + 740 && (
        <path transform={`translate(${x} ${y})`} fill="white" stroke="#111" strokeWidth="1.4"
          d="M0 0v19l5-5 4 8 4-2-4-8h8Z" />
      )}
      {time >= EDIT + 740 && time < RIPPLE && (
        <g transform={`translate(${x} ${y})`} stroke="white" fill="#111" strokeWidth="2">
          <circle cx="-8" cy="-6" r="4" /><circle cx="-8" cy="6" r="4" />
          <path d="M-5-4 10 7M-5 4 10-7" />
        </g>
      )}
      {time >= RIPPLE + 350 && !exporting && (
        <path className="startup-review" d="M36 100v76" stroke="white" />
      )}
      {exporting && <>
        <rect x={START} y="109" width={SPAN * render} height="63" fill="white" opacity=".18" />
        <path d={`M${head} 99v78`} stroke="white" strokeWidth="2" />
        <path d={`M${head - 5} 96h10v5l-5 5-5-5Z`} fill="white" />
        <rect x={START} y="180" width={SPAN} height="4" fill="#444" />
        <rect data-render-fill="" x={START} y="180" width={SPAN * render} height="4" fill="white" />
      </>}
    </svg>
  );
}

interface StartupFilmProps {
  loaded: boolean;
  percent: number;
  onFinish: () => void;
}

export function StartupFilm({ loaded, percent, onFinish }: StartupFilmProps) {
  const [time, setTime] = useState(0);
  const clock = useRef(0);
  const [reduced, setReduced] = useState(() => !!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches);
  useEffect(() => {
    const media = window.matchMedia?.('(prefers-reduced-motion: reduce)');
    const update = () => setReduced(!!media?.matches);
    media?.addEventListener('change', update);
    return () => media?.removeEventListener('change', update);
  }, []);

  useEffect(() => {
    if (reduced) {
      if (loaded) onFinish();
      return;
    }
    let previous = performance.now();
    let frame: number;
    const advance = (now: number) => {
      // Don't jump over the cut or the export during a long JS task or a tab switch.
      const limit = !loaded ? EXPORT - 1 : clock.current < EXPORT ? EXPORT : FINISH + 640;
      clock.current = Math.min(limit,
        clock.current + Math.max(0, Math.min(65, now - previous)));
      previous = now;
      setTime(clock.current);
      if (clock.current >= FINISH + 640) onFinish();
      else if (loaded || clock.current < EXPORT - 1) frame = requestAnimationFrame(advance);
    };
    frame = requestAnimationFrame(advance);
    return () => cancelAnimationFrame(frame);
  }, [loaded, reduced, onFinish]);

  const stage = time < EDIT ? 'import' : time < EXPORT ? 'edit' : time < FINISH ? 'export' : 'ready';
  const exporting = time >= EXPORT;
  const frames = Math.floor(90 * clamp((time - EXPORT) / DURATION));
  const label = stage === 'import' ? t('Import') : stage === 'edit' ? t('Edit') : stage === 'export' ? t('Export') : t('Ready');
  return (
    <section className={'startup-film' + (loaded ? ' is-docked' : '')} data-stage={stage}
      role="status" aria-label={t('Opening MasterSelects')}>
      <div className="startup-card">
        <div className="startup-brand">
          <svg width="21" height="18" viewBox="0 0 21 18" fill="none" stroke="currentColor" aria-hidden="true">
            <path d="M0 3h16M5 9h16M0 15h13" opacity=".65" /><path d="M8 0v18" />
          </svg>
          {t('MasterSelects')}
          <span className="startup-number" role="progressbar" aria-label={t('Opening MasterSelects')} aria-valuenow={percent}>
            {stage === 'ready' ? '✓' : loaded ? t('Ready') : percent + '%'}
          </span>
        </div>
        {!reduced && <MiniTimeline time={time} />}
        <div className="startup-caption">
          <span>{reduced ? t('Loading') : label}</span>
          {!reduced && <span aria-hidden="true">{exporting
            ? `00:00:0${Math.floor(frames / 25)}:${String(frames % 25).padStart(2, '0')}`
            : stage === 'edit' ? '02 / 03' : '01 / 03'}</span>}
          {exporting && <strong data-export-percent="">{Math.floor(100 * clamp((time - EXPORT) / DURATION))}%</strong>}
        </div>
      </div>
    </section>
  );
}
