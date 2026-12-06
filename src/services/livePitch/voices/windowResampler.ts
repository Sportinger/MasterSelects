// Resamples the newest part of a 44.1 kHz window to 16 kHz (or 8 kHz) with a
// windowed sinc. Samples after the end of the window count as silence.

const LOBES = 8;

export class WindowResampler {
  private readonly table: Float32Array;
  private readonly taps: number;
  private readonly half: number;
  private readonly up: number;

  /** `up`: output samples per 441 input samples (160 = 16 kHz, 80 = 8 kHz). */
  constructor(up: number) {
    this.up = up;
    const cutoff = (up / 441) * 0.94;
    this.half = Math.ceil(LOBES / cutoff);
    this.taps = 2 * this.half + 1;
    this.table = new Float32Array(up * this.taps);
    for (let phase = 0; phase < up; phase += 1) {
      for (let tap = 0; tap < this.taps; tap += 1) {
        const x = tap - this.half - phase / up;
        const edge = Math.min(1, Math.abs(x) / this.half);
        const sinc = x === 0 ? 1 : Math.sin(Math.PI * cutoff * x) / (Math.PI * cutoff * x);
        this.table[phase * this.taps + tap] = cutoff * sinc * Math.cos((Math.PI / 2) * edge) ** 2;
      }
    }
  }

  /** The last `count` output samples; the newest one sits on the window's last input sample. */
  run(window: Float32Array, count: number): Float32Array {
    const out = new Float32Array(count);
    for (let i = 0; i < count; i += 1) {
      const back = (count - 1 - i) * 441;
      const steps = Math.ceil(back / this.up);
      const phase = steps * this.up - back;
      const first = window.length - 1 - steps - this.half;
      let sum = 0;
      for (let tap = Math.max(0, -first); tap < this.taps && first + tap < window.length; tap += 1) {
        sum += window[first + tap] * this.table[phase * this.taps + tap];
      }
      out[i] = sum;
    }
    return out;
  }
}
