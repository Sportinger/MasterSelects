// Streaming port of the JIT-MPE frontend (jit_mpe/frontend.py and the fine
// offsets / silence floor of jit_mpe/eval/deadline.py, commit 08bbd5a, MIT).
//
// Every 882-sample hop at 44.1 kHz the two asymmetric windows of system S end
// at the newest sample; their magnitude spectra (window normalised to sum 1)
// are projected onto 300 log-frequency bands (MIDI 20 2/3 .. 120 1/3, three
// per semitone) and compressed as log(1 + 1e4 * a). Samples before the start
// of the stream read as zero, exactly like the reference's zero padding.

import { RealFft } from './realFft';

export const JIT_MPE_RATE = 44_100;
export const JIT_MPE_HOP = 882;
export const JIT_MPE_BANDS = 300;
export const JIT_MPE_NOTES = 88;
export const JIT_MPE_LOWEST_MIDI = 21;
const GAIN = 1e4;
const BINS_PER_SEMITONE = 3;
/** Short-window variance of silence (-96 dBFS) from deadline.py. */
export const JIT_MPE_SILENCE_FLOOR = 2.511886431509582e-10;
/** Length of the short Hann window whose variance decides silence. */
const SILENCE_WINDOW = Math.round((4096 / 48) * JIT_MPE_RATE / 1000);

interface WindowSpec {
  lengthMs: number;
  fallMs: number;
}

/** Channels 2 and 3 of the reference frontend: the asymmetric windows of system S. */
const ASYM_WINDOWS: readonly WindowSpec[] = [
  { lengthMs: 4096 / 48, fallMs: 10 },
  { lengthMs: 16384 / 48, fallMs: 20 },
];

/** Asymmetric window, oldest sample first, normalised to sum 1. */
export function asymmetricWindow(lengthMs: number, fallMs: number, rate = JIT_MPE_RATE): Float64Array {
  const n = Math.round((lengthMs * rate) / 1000);
  const fall = Math.round((fallMs * rate) / 1000);
  const rise = n - fall;
  const w = new Float64Array(n);
  let sum = 0;
  for (let i = 0; i < rise; i += 1) {
    w[i] = 0.5 * (1 - Math.cos((Math.PI * (i + 0.5)) / rise));
    sum += w[i];
  }
  for (let i = 0; i < fall; i += 1) {
    w[rise + i] = 0.5 * (1 + Math.cos((Math.PI * (i + 0.5)) / fall));
    sum += w[rise + i];
  }
  for (let i = 0; i < n; i += 1) w[i] /= sum;
  return w;
}

function midiHz(midi: number): number {
  return 440 * 2 ** ((midi - 69) / 12);
}

/** Sparse band projection: per band the FFT bins it reads and their weights. */
export interface SparseBands {
  start: Int32Array;
  count: Int32Array;
  bins: Int32Array;
  weights: Float64Array;
}

/** Port of logfreq_matrix(nfft): triangles where a band is wider than a bin, else linear interpolation. */
export function logFrequencyBands(nfft: number, rate = JIT_MPE_RATE): SparseBands {
  const df = rate / nfft;
  const binCount = nfft / 2 + 1;
  const start = new Int32Array(JIT_MPE_BANDS);
  const count = new Int32Array(JIT_MPE_BANDS);
  const bins: number[] = [];
  const weights: number[] = [];
  for (let k = 0; k < JIT_MPE_BANDS; k += 1) {
    const centre = JIT_MPE_LOWEST_MIDI + (k - (BINS_PER_SEMITONE - 1) / 2) / BINS_PER_SEMITONE;
    const fc = midiHz(centre);
    const fl = midiHz(centre - 1 / BINS_PER_SEMITONE);
    const fh = midiHz(centre + 1 / BINS_PER_SEMITONE);
    start[k] = bins.length;
    const first = Math.max(0, Math.floor(fl / df));
    const last = Math.min(binCount - 1, Math.ceil(fh / df));
    let triangleSum = 0;
    const triangle: Array<[number, number]> = [];
    for (let b = first; b <= last; b += 1) {
      const f = b * df;
      const value = Math.max(0, Math.min((f - fl) / (fc - fl), (fh - f) / (fh - fc)));
      if (value > 0) {
        triangle.push([b, value]);
        triangleSum += value;
      }
    }
    if ((fh - fl) / 2 > df && triangleSum > 0) {
      for (const [b, value] of triangle) {
        bins.push(b);
        weights.push(value / triangleSum);
      }
    } else {
      const j = fc / df;
      const j0 = Math.floor(j);
      bins.push(j0, j0 + 1);
      weights.push(1 - (j - j0), j - j0);
    }
    count[k] = bins.length - start[k];
  }
  return { start, count, bins: Int32Array.from(bins), weights: Float64Array.from(weights) };
}

interface WindowState {
  length: number;
  window: Float64Array;
  fft: RealFft;
  magnitude: Float64Array;
  bands: SparseBands;
}

export interface JitMpeFrame {
  /** [2 * 300]: short then long asymmetric window features of the frame. */
  features: Float32Array;
  /** Short-window variance below the silence floor. */
  silent: boolean;
}

export class JitMpeFrontend {
  readonly historyLength: number;
  private readonly history: Float32Array;
  private readonly windows: WindowState[];
  private frames = 0;

  constructor() {
    this.windows = ASYM_WINDOWS.map(({ lengthMs, fallMs }) => {
      const window = asymmetricWindow(lengthMs, fallMs);
      const nfft = 2 ** Math.ceil(Math.log2(window.length));
      return {
        length: window.length,
        window,
        fft: new RealFft(nfft),
        magnitude: new Float64Array(nfft / 2 + 1),
        bands: logFrequencyBands(nfft),
      };
    });
    this.historyLength = Math.max(...this.windows.map((w) => w.length), SILENCE_WINDOW);
    this.history = new Float32Array(this.historyLength);
  }

  get frameCount(): number {
    return this.frames;
  }

  reset(): void {
    this.history.fill(0);
    this.frames = 0;
  }

  /** Append one 882-sample hop and compute the frame that ends with it. */
  push(hop: ArrayLike<number>, out: Float32Array = new Float32Array(2 * JIT_MPE_BANDS)): JitMpeFrame {
    if (hop.length !== JIT_MPE_HOP) {
      throw new Error(`JIT-MPE hop must have ${JIT_MPE_HOP} samples, got ${hop.length}`);
    }
    const { history, historyLength } = this;
    history.copyWithin(0, JIT_MPE_HOP);
    for (let i = 0; i < JIT_MPE_HOP; i += 1) history[historyLength - JIT_MPE_HOP + i] = hop[i];
    this.frames += 1;
    this.windows.forEach((state, channel) => {
      state.fft.magnitude(history, state.magnitude, state.window, historyLength - state.length, state.length);
      const { start, count, bins, weights } = state.bands;
      const base = channel * JIT_MPE_BANDS;
      for (let k = 0; k < JIT_MPE_BANDS; k += 1) {
        let sum = 0;
        for (let e = start[k], end = start[k] + count[k]; e < end; e += 1) {
          sum += state.magnitude[bins[e]] * weights[e];
        }
        out[base + k] = Math.log1p(GAIN * sum);
      }
    });
    return { features: out, silent: this.isSilent() };
  }

  private isSilent(): boolean {
    const { history, historyLength } = this;
    let sum = 0;
    let sumSq = 0;
    for (let i = historyLength - SILENCE_WINDOW; i < historyLength; i += 1) {
      sum += history[i];
      sumSq += history[i] * history[i];
    }
    const mean = sum / SILENCE_WINDOW;
    return sumSq / SILENCE_WINDOW - mean * mean < JIT_MPE_SILENCE_FLOOR;
  }

  /**
   * Fine pitch of note index p (0 = MIDI 21) in Hz from the long window of the
   * last frame: deadline.fine_offsets, 20-cent cells in -2..2.
   */
  fineFrequency(note: number): number {
    return midiHz(JIT_MPE_LOWEST_MIDI + note + fineOffsetCells(this.windows[1].magnitude, note) / 5);
  }
}

/** Port of deadline.fine_offsets for one note: -2..2 cells of 20 cents. */
export function fineOffsetCells(mag: Float64Array, note: number, rate = JIT_MPE_RATE): number {
  const df = rate / (2 * (mag.length - 1));
  const f0 = midiHz(JIT_MPE_LOWEST_MIDI + note);
  let weight = 0;
  let weighted = 0;
  for (let h = 1; h <= 4; h += 1) {
    const center = f0 * h;
    if (center >= rate * 0.45) break;
    const width = Math.max(center * (2 ** (60 / 1200) - 1), df);
    const first = Math.max(1, Math.floor((center - width) / df + 0.5));
    const last = Math.min(mag.length - 2, Math.floor((center + width) / df + 0.5));
    if (first > last) continue;
    let best = first;
    for (let b = first + 1; b <= last; b += 1) if (mag[b] > mag[best]) best = b;
    const m = mag[best];
    const left = mag[best - 1];
    const right = mag[best + 1];
    const a = Math.log(left * left + 1e-30);
    const b = Math.log(m * m + 1e-30);
    const c = Math.log(right * right + 1e-30);
    const curvature = a - 2 * b + c;
    const delta = curvature < 0 ? (0.5 * (a - c)) / curvature : 0;
    const peak = Math.exp(0.5 * (b - 0.25 * (a - c) * delta));
    if (m >= left && m >= right && peak >= 1.12e-5) {
      weighted += 1200 * Math.log2(((best + delta) * df) / center) * peak;
      weight += peak;
    }
  }
  const cents = weight > 0 ? weighted / weight : 0;
  return Math.min(4, Math.max(0, Math.floor((cents + 50) / 20))) - 2;
}
