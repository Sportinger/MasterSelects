import { useLayoutEffect, useRef, useState } from 'react';
import { t } from '../../i18n';
import './StartupFilm.css';

// Final edit positions, in percent of the timeline. Only transforms and opacity
// change during playback, even while the browser is evaluating the editor bundle.
const tracks = [
  [[0, 25], [26, 14], [41, 34], [76, 24]],
  [[0, 15], [16, 44], [61, 14], [76, 24]],
  [[0, 39], [40, 19], [60, 40]],
];

const timingKey = 'ms.startup.duration:' + (typeof location === 'undefined' ? '' : location.pathname);
const defaultMs = import.meta.env.DEV ? 1800 : 650;

function previousDuration() {
  try {
    const saved = Number(localStorage.getItem(timingKey));
    if (Number.isFinite(saved) && saved > 0) return saved;
  } catch {
    // Storage may be disabled.
  }
  return defaultMs;
}

function exportStart(duration: number) {
  return Math.max(360, Math.min(5000, duration * 0.64));
}

interface StartupFilmProps {
  loaded: boolean;
  percent: number;
  onFinish: () => void;
}

export function StartupFilm({ loaded, percent, onFinish }: StartupFilmProps) {
  const film = useRef<HTMLElement>(null);
  const started = useRef(0);
  const [prediction] = useState(previousDuration);
  const plannedStart = useRef(exportStart(prediction));
  const sweep = useRef<HTMLDivElement>(null);
  const checkpoint = Math.min(2, Math.floor(percent / 20));

  useLayoutEffect(() => {
    started.current = performance.now();
  }, []);

  useLayoutEffect(() => {
    const element = film.current;
    if (!element) return;
    if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) {
      if (loaded) onFinish();
      return;
    }

    const elapsed = performance.now() - started.current;
    if (!loaded) {
      // Only refine the plan early. Never rewind a sweep already in flight.
      if (elapsed >= plannedStart.current) return;
      const observed = elapsed * 5 / Math.max(1, checkpoint);
      const estimate = checkpoint && elapsed > 40
        ? (prediction + 2 * observed) / 3
        : prediction;
      const start = Math.max(elapsed, exportStart(estimate));
      plannedStart.current = start;
      element.style.setProperty('--edit', start + 'ms');
      // Keep the swap readable even on a very fast cache hit.
      const rate = Math.max(0.45, Math.min(1.25, 490 / start));
      for (const clip of element.querySelectorAll('.startup-track i')) {
        for (const animation of clip.getAnimations?.() ?? []) animation.updatePlaybackRate(rate);
      }
      return;
    }

    if (!document.hidden && elapsed > 0) {
      try {
        localStorage.setItem(timingKey, String(Math.round(0.25 * prediction + 0.75 * Math.min(elapsed, 8000))));
      } catch {
        // Prediction is optional.
      }
    }

    // Continue from the compositor's current position, even after a long JS task.
    const transform = sweep.current && getComputedStyle(sweep.current).transform;
    if (transform && transform !== 'none') element.style.setProperty('--from', transform);
    element.dataset.stage = 'export';
    // A busy main thread can delay the first paint. Only the browser knows when
    // the sweep has actually finished. A hidden tab need not replay it on return.
    if (document.hidden) {
      onFinish();
      return;
    }
    const hide = () => { if (document.hidden) onFinish(); };
    document.addEventListener('visibilitychange', hide);
    return () => document.removeEventListener('visibilitychange', hide);
  }, [checkpoint, loaded, onFinish, prediction]);

  const label = t('Opening MasterSelects');
  return (
    <section
      className="startup-film"
      ref={film}
      role="status"
      aria-label={label}
      onAnimationEnd={event => {
        if (loaded && event.target === event.currentTarget) onFinish();
      }}
    >
      <div className="startup-lockup">
        <div className="startup-brand">
          <span className="app-loading-mark" aria-hidden="true"><i /><i /><i /></span>
          {t('MasterSelects')}
          <span className="startup-number" role="progressbar"
            aria-label={t('{label} progress', { label })} aria-valuenow={percent}>
            {percent}%
          </span>
        </div>
        <div className="startup-tracks" aria-hidden="true">
          {tracks.map((clips, row) => (
            <div className="startup-track" key={row}>
              {clips.map(([left, width], index) => (
                <i key={index} style={{ left: left + '%', width: width + '%' }} />
              ))}
            </div>
          ))}
          <div className="startup-preview" />
          <div ref={sweep} className="startup-export" />
        </div>
      </div>
    </section>
  );
}
