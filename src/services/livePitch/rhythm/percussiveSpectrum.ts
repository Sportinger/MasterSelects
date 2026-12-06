// Percussive enhancement of a magnitude spectrum: per bin the median of the
// recent past is the sustained part (held notes, pads, cymbal wash), and what
// exceeds it is fresh energy. Causal, so a hit passes without delay.

export class PercussiveSpectrum {
  /** What exceeds the sustained part, per bin. */
  readonly fresh: Float32Array;
  /** The sustained part (median of the last `length` frames before this one). */
  readonly sustained: Float32Array;
  private readonly bins: number;
  private readonly length: number;
  private readonly ring: Float32Array;
  private readonly sorted: Float32Array;
  private head = 0;

  constructor(bins: number, length: number) {
    this.bins = bins;
    this.length = length;
    this.fresh = new Float32Array(bins);
    this.sustained = new Float32Array(bins);
    this.ring = new Float32Array(bins * length);
    this.sorted = new Float32Array(bins * length);
  }

  reset(): void {
    this.ring.fill(0);
    this.sorted.fill(0);
    this.fresh.fill(0);
    this.sustained.fill(0);
  }

  push(magnitude: ArrayLike<number>): void {
    const { bins, length, ring, sorted, head } = this;
    const middle = length >> 1;
    for (let k = 0; k < bins; k += 1) {
      const base = k * length;
      // A broken source (NaN) reads as silence; the sorted window must stay ordered.
      const value = magnitude[k] > 0 ? Math.fround(magnitude[k]) : 0;
      const median = sorted[base + middle];
      this.sustained[k] = median;
      this.fresh[k] = value > median ? value - median : 0;
      // Replace the oldest value in the sorted window by shifting what lies between.
      const oldest = ring[base + head];
      ring[base + head] = value;
      let i = base;
      while (sorted[i] !== oldest) i += 1;
      const last = base + length - 1;
      while (i < last && sorted[i + 1] < value) {
        sorted[i] = sorted[i + 1];
        i += 1;
      }
      while (i > base && sorted[i - 1] > value) {
        sorted[i] = sorted[i - 1];
        i -= 1;
      }
      sorted[i] = value;
    }
    this.head = (head + 1) % length;
  }
}
