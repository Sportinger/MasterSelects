// Live piano roll of one Live Notes analysis: the last 5 s of held notes
// scroll upwards over an 88-key keyboard; attacks of the model-free onset
// detector are ticks on the left edge. Reads the manager's ring buffer once
// per animation frame (no React state per frame).

import { useEffect, useRef } from 'react';
import { LIVE_PITCH_ROLL_FRAMES, livePitchManager } from '../../../services/livePitch/livePitchManager';
import { prefersSoftwareTimelineCanvas } from '../../../utils/canvasPlatform';
import { t } from '../../../i18n';

const KEYS = 88;
const KEYBOARD_HEIGHT = 22;
const BLACK = new Set([1, 3, 6, 8, 10]);

function isBlack(index: number): boolean {
  return BLACK.has((index + 21) % 12);
}

export function LivePitchRollCanvas({ analysisId, running }: { analysisId: string; running: boolean }) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return undefined;
    const ctx = canvas.getContext('2d', { willReadFrequently: prefersSoftwareTimelineCanvas() });
    if (!ctx) return undefined;
    let frameId = 0;
    let lastVersion = -1;
    let lastWidth = 0;

    const draw = () => {
      frameId = requestAnimationFrame(draw);
      const roll = livePitchManager.getRoll(analysisId);
      const dpr = Math.min(2, globalThis.devicePixelRatio || 1);
      const width = Math.max(88, Math.floor(canvas.clientWidth * dpr));
      const height = Math.max(40, Math.floor(canvas.clientHeight * dpr));
      const version = roll?.version ?? -2;
      if (version === lastVersion && width === lastWidth) return;
      lastVersion = version;
      lastWidth = width;
      if (canvas.width !== width || canvas.height !== height) {
        canvas.width = width;
        canvas.height = height;
      }
      const keyWidth = width / KEYS;
      const keyboardHeight = KEYBOARD_HEIGHT * dpr;
      const rollHeight = height - keyboardHeight;
      const rowHeight = rollHeight / LIVE_PITCH_ROLL_FRAMES;
      ctx.fillStyle = '#121418';
      ctx.fillRect(0, 0, width, height);
      for (let octave = 0; octave < 8; octave += 1) {
        const x = (3 + octave * 12) * keyWidth;
        ctx.fillStyle = '#1d2027';
        ctx.fillRect(x, 0, 1, rollHeight);
      }
      const latest = new Uint8Array(KEYS);
      if (roll) {
        for (let age = 0; age < LIVE_PITCH_ROLL_FRAMES; age += 1) {
          const row = (roll.head - 1 - age + LIVE_PITCH_ROLL_FRAMES) % LIVE_PITCH_ROLL_FRAMES;
          const y = rollHeight - (age + 1) * rowHeight;
          const base = row * KEYS;
          for (let key = 0; key < KEYS; key += 1) {
            const velocity = roll.velocities[base + key];
            if (!velocity) continue;
            if (age === 0) latest[key] = velocity;
            ctx.fillStyle = `hsl(${(key % 12) * 30}, 80%, ${35 + (velocity / 127) * 30}%)`;
            ctx.fillRect(key * keyWidth, y, Math.max(1, keyWidth - 1), Math.ceil(rowHeight) + 0.5);
          }
          if (roll.onsets[row]) {
            ctx.fillStyle = '#f5f5f5';
            ctx.fillRect(0, y, 3 * dpr, Math.max(1, rowHeight));
          }
        }
      }
      for (let key = 0; key < KEYS; key += 1) {
        const black = isBlack(key);
        ctx.fillStyle = latest[key] ? `hsl(${(key % 12) * 30}, 85%, 60%)` : black ? '#22252b' : '#d9dce2';
        const keyHeight = black ? keyboardHeight * 0.62 : keyboardHeight;
        ctx.fillRect(key * keyWidth, rollHeight, Math.max(1, keyWidth - 0.5), keyHeight);
      }
    };
    frameId = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(frameId);
  }, [analysisId, running]);

  return (
    <canvas
      ref={canvasRef}
      className="live-notes-roll"
      aria-label={t('Detected notes (piano roll)')}
      data-testid={`live-notes-roll-${analysisId}`}
    />
  );
}
