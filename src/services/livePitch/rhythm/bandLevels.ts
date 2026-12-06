// Smooth levels of bass, mids and highs from rhythm spectra, with slow automatic
// gain: each band is shown between the quietest and loudest it has been lately,
// so a quiet recording uses the same range as a loud one.

import { LONG_BIN_HZ, RHYTHM_FRAME_RATE, SHORT_BIN_HZ, type RhythmSpectrumFrame } from './rhythmSpectrum';

export interface BandLevels {
  bass: number;
  mids: number;
  highs: number;
}

const ATTACK = 1 - Math.exp(-1 / (0.02 * RHYTHM_FRAME_RATE));
const RELEASE = 1 - Math.exp(-1 / (0.16 * RHYTHM_FRAME_RATE));
/** The range follows a louder passage at once, a quieter one within about ten seconds. */
const RANGE_FAST = 1 - Math.exp(-1 / (0.15 * RHYTHM_FRAME_RATE));
const RANGE_SLOW = 1 - Math.exp(-1 / (10 * RHYTHM_FRAME_RATE));
const SMALLEST_RANGE_DB = 14;
const LARGEST_RANGE_DB = 36;
/** Anything quieter than this is silence and reads 0. */
const FLOOR_DB = -72;

class BandLevel {
  value = 0;
  private top = FLOOR_DB;
  private bottom = FLOOR_DB;

  push(energy: number): void {
    const db = Math.max(FLOOR_DB, 10 * Math.log10(energy + 1e-12));
    if (db > FLOOR_DB) {
      this.top += (db - this.top) * (db > this.top ? RANGE_FAST : RANGE_SLOW);
      this.bottom += (db - this.bottom) * (db < this.bottom ? RANGE_FAST : RANGE_SLOW);
    }
    const top = Math.max(this.top, FLOOR_DB + SMALLEST_RANGE_DB);
    const range = Math.max(SMALLEST_RANGE_DB, Math.min(LARGEST_RANGE_DB, top - this.bottom));
    const target = db <= FLOOR_DB ? 0 : Math.max(0, Math.min(1, (db - (top - range)) / range));
    this.value += (target - this.value) * (target > this.value ? ATTACK : RELEASE);
  }
}

function energy(values: Float32Array, binHz: number, fromHz: number, toHz: number): number {
  let sum = 0;
  for (let i = Math.round(fromHz / binHz), end = Math.round(toHz / binHz); i < end; i += 1) sum += values[i] * values[i];
  return sum;
}

export class BandLevelMeter {
  private bass = new BandLevel();
  private mids = new BandLevel();
  private highs = new BandLevel();

  reset(): void {
    this.bass = new BandLevel();
    this.mids = new BandLevel();
    this.highs = new BandLevel();
  }

  push({ low, high }: RhythmSpectrumFrame): void {
    this.bass.push(energy(low, LONG_BIN_HZ, 35, 200));
    this.mids.push(energy(high, SHORT_BIN_HZ, 300, 3000));
    this.highs.push(energy(high, SHORT_BIN_HZ, 4000, 15_000));
  }

  /** 0..1 each. */
  levels(): BandLevels {
    return { bass: this.bass.value, mids: this.mids.value, highs: this.highs.value };
  }
}
