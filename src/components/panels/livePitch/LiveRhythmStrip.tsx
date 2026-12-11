// Tempo and drum pattern of one Live Notes analysis: BPM with a hint how sure it
// is, and the last bar of kick, snare and hi-hat in sixteenths. The grid reads the
// manager's view once per animation frame (no React state per step).

import { useEffect, useRef } from 'react';
import { livePitchManager } from '../../../services/livePitch/livePitchManager';
import { prefersSoftwareTimelineCanvas } from '../../../utils/canvasPlatform';
import { t } from '../../../i18n';

const STEPS = 16;
const ROWS = ['Kick', 'Snare', 'Hat'] as const;
const ROW_COLORS = ['232, 120, 80', '96, 165, 250', '226, 185, 59'] as const;

interface LiveRhythmStripProps {
  analysisId: string;
  running: boolean;
  /** A beat output is switched on. */
  tracking: boolean;
  bpm: number;
  confidence: number;
}

function tempoHint({ running, tracking, bpm, confidence }: Omit<LiveRhythmStripProps, 'analysisId'>): string {
  if (!running) return '';
  if (!tracking) return t('beat off');
  if (bpm === 0) return t('listening');
  return confidence >= 0.55 ? t('steady') : confidence >= 0.3 ? t('fair') : t('unsure');
}

export function LiveRhythmStrip({ analysisId, ...state }: LiveRhythmStripProps) {
  const { running, bpm } = state;
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext('2d', { willReadFrequently: prefersSoftwareTimelineCanvas() });
    if (!canvas || !ctx) return undefined;
    let frameId = 0;
    let lastVersion = -1;
    let lastWidth = 0;
    const draw = () => {
      if (running) frameId = requestAnimationFrame(draw);
      const view = livePitchManager.getRhythm(analysisId);
      const dpr = Math.min(2, globalThis.devicePixelRatio || 1);
      const width = Math.max(STEPS * 4, Math.floor(canvas.clientWidth * dpr));
      const height = Math.max(ROWS.length * 4, Math.floor(canvas.clientHeight * dpr));
      const version = view?.version ?? -2;
      if (version === lastVersion && width === lastWidth) return;
      lastVersion = version;
      lastWidth = width;
      if (canvas.width !== width || canvas.height !== height) {
        canvas.width = width;
        canvas.height = height;
      }
      ctx.fillStyle = '#121418';
      ctx.fillRect(0, 0, width, height);
      const cellWidth = width / STEPS;
      const cellHeight = height / ROWS.length;
      for (let step = 0; step < STEPS; step += 1) {
        for (let row = 0; row < ROWS.length; row += 1) {
          const strength = (view?.grid[row * STEPS + step] ?? 0) / 255;
          ctx.fillStyle = strength > 0 ? `rgba(${ROW_COLORS[row]}, ${0.35 + 0.65 * strength})` : step % 4 === 0 ? '#2a2e37' : '#1d2027';
          ctx.fillRect(step * cellWidth + dpr, row * cellHeight + dpr, cellWidth - 2 * dpr, cellHeight - 2 * dpr);
        }
      }
      if (view && view.step >= 0) {
        ctx.strokeStyle = '#f5f5f5';
        ctx.lineWidth = dpr;
        ctx.strokeRect(view.step * cellWidth + dpr / 2, dpr / 2, cellWidth - dpr, height - dpr);
      }
    };
    draw();
    return () => cancelAnimationFrame(frameId);
  }, [analysisId, running]);

  return (
    <div className="live-notes-rhythm" data-testid={`live-notes-rhythm-${analysisId}`}>
      <div className="live-notes-tempo" title={t('Tempo, and how regular the beats are')}>
        <span>{bpm > 0 ? t('{bpm} BPM', { bpm: bpm.toFixed(0) }) : t('– BPM')}</span>
        <span className="live-notes-muted">{tempoHint(state)}</span>
      </div>
      <canvas
        ref={canvasRef}
        className="live-notes-pattern"
        aria-label={t('Drum pattern of the last bar: kick, snare, hi-hat')}
        title={t('Last bar in sixteenths, top to bottom: Kick, Snare, Hat')}
      />
    </div>
  );
}
