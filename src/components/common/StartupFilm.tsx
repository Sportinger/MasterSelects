import { useLayoutEffect, useRef } from 'react';
import { t } from '../../i18n';
import './StartupFilm.css';

// Final edit positions, in percent of the timeline. Only transforms and opacity
// change during playback, even while the browser is evaluating the editor bundle.
const tracks = [
  [[0, 25], [26, 14], [41, 34], [76, 24]],
  [[0, 15], [16, 44], [61, 14], [76, 24]],
  [[0, 39], [40, 19], [60, 40]],
];

// Do not seek animations to the measured percentage. Module arrivals are bursty.
// Keep the edit readable on a cache hit and calm on a slow connection.
function playbackRate(estimatedMs: number) {
  return Math.max(1, Math.min(1.6, 1.8 - estimatedMs / 1600));
}

interface StartupFilmProps {
  loaded: boolean;
  percent: number;
  onFinish: () => void;
}

export function StartupFilm({ loaded, percent, onFinish }: StartupFilmProps) {
  const film = useRef<HTMLElement>(null);
  const started = useRef(0);
  const checkpoint = Math.floor(percent / 20);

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
      if (checkpoint === 0 || !element.getAnimations) return;
      const rate = playbackRate(elapsed * 5 / checkpoint);
      // updatePlaybackRate preserves the current frame when changing speed.
      for (const animation of element.getAnimations({ subtree: true })) {
        if (animation.playState === 'running') animation.updatePlaybackRate(rate);
      }
      return;
    }

    const sweepMs = Math.round(224 / playbackRate(elapsed));
    element.style.setProperty('--sweep', sweepMs + 'ms');
    // A busy main thread can delay the first paint. Only the browser knows when
    // the sweep has actually finished. A hidden tab need not replay it on return.
    if (document.hidden) {
      onFinish();
      return;
    }
    const hide = () => { if (document.hidden) onFinish(); };
    document.addEventListener('visibilitychange', hide);
    return () => document.removeEventListener('visibilitychange', hide);
  }, [checkpoint, loaded, onFinish]);

  const label = t('Opening MasterSelects');
  return (
    <section
      className="startup-film"
      data-stage={loaded ? 'export' : 'edit'}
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
          <div className="startup-export" />
        </div>
      </div>
    </section>
  );
}
