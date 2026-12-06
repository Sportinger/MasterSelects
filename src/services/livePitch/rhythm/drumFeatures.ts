// Input of the drum classifier: log band energies of the last ten spectrum
// frames (67 ms) plus the sustained level of each band, relative to the
// recent loudness of the source.

import { PercussiveSpectrum } from './percussiveSpectrum';
import { RHYTHM_FRAME_RATE, type RhythmSpectrumFrame } from './rhythmSpectrum';

/** Long-window bins (21.5 Hz each), end exclusive. */
const LOW_BANDS = [[2, 3], [3, 4], [4, 5], [5, 7], [7, 9], [9, 12], [12, 16], [16, 25]] as const;
/** Short-window bins (86 Hz each), end exclusive. */
const HIGH_BANDS = [[1, 3], [3, 5], [5, 8], [8, 13], [13, 21], [21, 33], [33, 51], [51, 76], [76, 106], [106, 129]] as const;
/** Noise measure: median bin, which partials of a tone do not raise. */
const NOISE_BANDS = [[13, 33], [33, 76], [76, 129]] as const;

export const DRUM_BANDS = LOW_BANDS.length + HIGH_BANDS.length + NOISE_BANDS.length;
export const DRUM_CONTEXT = 10;
export const DRUM_INPUTS = DRUM_BANDS * (DRUM_CONTEXT + 1);
const FIRST_NOISE_BAND = LOW_BANDS.length + HIGH_BANDS.length;

const SUSTAIN_FRAMES = 19;
/** Loudness memory of the normalisation; quieter sources than the floor are not raised further. */
const LOUDNESS_SECONDS = 4;
const LOUDNESS_FLOOR = 6e-4;
const LOUDNESS_DECAY = Math.exp(-1 / (LOUDNESS_SECONDS * RHYTHM_FRAME_RATE));
/** -74 dB below the loudness reference is nothing. */
const RELATIVE_FLOOR = 2e-4;

const sortBuffer = new Float32Array(64);

export class DrumFeatures {
  /** Newest band energies (linear). */
  readonly bands = new Float32Array(DRUM_BANDS);
  private readonly sustain = new PercussiveSpectrum(DRUM_BANDS, SUSTAIN_FRAMES);
  private readonly history = new Float32Array(DRUM_BANDS * DRUM_CONTEXT);
  private head = 0;
  private loudness = 0;

  reset(): void {
    this.sustain.reset();
    this.history.fill(0);
    this.loudness = 0;
  }

  push({ low, high }: RhythmSpectrumFrame): void {
    const { bands } = this;
    let total = 0;
    let index = 0;
    for (const [from, to] of LOW_BANDS) {
      let sum = 0;
      for (let i = from; i < to; i += 1) sum += low[i] * low[i];
      total += sum;
      bands[index] = Math.sqrt(sum);
      index += 1;
    }
    for (const [from, to] of HIGH_BANDS) {
      let sum = 0;
      for (let i = from; i < to; i += 1) sum += high[i] * high[i];
      total += sum;
      bands[index] = Math.sqrt(sum);
      index += 1;
    }
    for (const [from, to] of NOISE_BANDS) {
      const part = sortBuffer.subarray(0, to - from);
      for (let i = from; i < to; i += 1) part[i - from] = high[i];
      part.sort();
      // Scaled to the band's width, so noise reads the same here and in its energy band.
      bands[index] = part[part.length >> 1] * Math.sqrt(to - from);
      index += 1;
    }
    this.sustain.push(bands);
    this.history.set(bands, this.head * DRUM_BANDS);
    this.head = (this.head + 1) % DRUM_CONTEXT;
    this.loudness = Math.max(Math.sqrt(total), this.loudness * LOUDNESS_DECAY);
  }

  /** True when the source is too quiet to hold a hit. */
  get silent(): boolean {
    return this.loudness < LOUDNESS_FLOOR;
  }

  /** Fill the classifier input: ten frames, oldest first, then the sustained levels. */
  write(out: Float32Array): void {
    const scale = 1 / Math.max(this.loudness, LOUDNESS_FLOOR);
    let o = 0;
    for (let f = 0; f < DRUM_CONTEXT; f += 1) {
      const base = ((this.head + f) % DRUM_CONTEXT) * DRUM_BANDS;
      for (let b = 0; b < DRUM_BANDS; b += 1) {
        out[o] = Math.log(this.history[base + b] * scale + RELATIVE_FLOOR) * 0.4 + 2;
        o += 1;
      }
    }
    for (let b = 0; b < DRUM_BANDS; b += 1) {
      out[o] = Math.log(this.sustain.sustained[b] * scale + RELATIVE_FLOOR) * 0.4 + 2;
      o += 1;
    }
  }

  /** Energy and noise of the newest frame in the range a drum is judged by (hit strength). */
  drumLevel(drum: 'kick' | 'snare' | 'hat'): number {
    const { bands } = this;
    if (drum === 'kick') return Math.hypot(bands[0], bands[1], bands[2], bands[3]);
    return drum === 'snare' ? bands[FIRST_NOISE_BAND + 1] : bands[FIRST_NOISE_BAND + 2];
  }
}
