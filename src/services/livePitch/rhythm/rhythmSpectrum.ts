// Spectra for the rhythm analysers: every 294 samples (6.7 ms at 44.1 kHz,
// three per 882-sample hop) a short spectrum for transients above 400 Hz and a
// long one that resolves kick and bass below 520 Hz. A sine of amplitude a
// reads about a/2 in its bin, in both.

import { asymmetricWindow } from '../dsp/jitMpeFrontend';
import { RealFft } from '../dsp/realFft';

export const RHYTHM_RATE = 44_100;
export const RHYTHM_STEP = 294;
/** Spectrum frames per second. */
export const RHYTHM_FRAME_RATE = RHYTHM_RATE / RHYTHM_STEP;

const SHORT_FFT = 512;
const LONG_FFT = 2048;
/** Newest part of the long window: short, so a kick shows within a few milliseconds. */
const LONG_FALL_MS = 7;

export const SHORT_BIN_HZ = RHYTHM_RATE / SHORT_FFT;
export const LONG_BIN_HZ = RHYTHM_RATE / LONG_FFT;
export const SHORT_BINS = SHORT_FFT / 2 + 1;
/** Long-window bins that are kept (0 .. 517 Hz). */
export const LONG_BINS = 25;

export interface RhythmSpectrumFrame {
  /** Magnitudes of the long window, LONG_BIN_HZ per bin, 0 .. 517 Hz. */
  low: Float32Array;
  /** Magnitudes of the short window, SHORT_BIN_HZ per bin, 0 .. 22 kHz. */
  high: Float32Array;
}

export class RhythmSpectrum {
  private readonly history = new Float32Array(LONG_FFT);
  private readonly shortFft = new RealFft(SHORT_FFT);
  private readonly longFft = new RealFft(LONG_FFT);
  private readonly shortWindow = asymmetricWindow((SHORT_FFT * 1000) / RHYTHM_RATE, (SHORT_FFT * 500) / RHYTHM_RATE);
  private readonly longWindow = asymmetricWindow((LONG_FFT * 1000) / RHYTHM_RATE, LONG_FALL_MS);
  private readonly longMagnitude = new Float32Array(LONG_FFT / 2 + 1);
  private readonly frame: RhythmSpectrumFrame = {
    low: this.longMagnitude.subarray(0, LONG_BINS),
    high: new Float32Array(SHORT_BINS),
  };

  reset(): void {
    this.history.fill(0);
  }

  /** Append RHYTHM_STEP samples from `offset`; the returned frame is reused by the next call. */
  push(samples: Float32Array, offset: number): RhythmSpectrumFrame {
    const { history } = this;
    history.copyWithin(0, RHYTHM_STEP);
    const start = LONG_FFT - RHYTHM_STEP;
    for (let i = 0; i < RHYTHM_STEP; i += 1) history[start + i] = samples[offset + i];
    this.shortFft.magnitude(history, this.frame.high, this.shortWindow, LONG_FFT - SHORT_FFT, SHORT_FFT);
    this.longFft.magnitude(history, this.longMagnitude, this.longWindow);
    return this.frame;
  }
}
