// Magnitude spectrum of a real signal: radix-2 complex FFT of half length plus
// the standard split step. Allocation-free after construction; used by the
// JIT-MPE frontend (4096 and 16384 points every 20 ms).

export class RealFft {
  readonly size: number;
  private readonly half: number;
  private readonly bitReverse: Uint32Array;
  private readonly cos: Float64Array;
  private readonly sin: Float64Array;
  private readonly splitCos: Float64Array;
  private readonly splitSin: Float64Array;
  private readonly re: Float64Array;
  private readonly im: Float64Array;

  constructor(size: number) {
    if (size < 4 || (size & (size - 1)) !== 0) {
      throw new Error(`RealFft size must be a power of two >= 4, got ${size}`);
    }
    this.size = size;
    const half = size / 2;
    this.half = half;
    this.re = new Float64Array(half);
    this.im = new Float64Array(half);
    this.bitReverse = new Uint32Array(half);
    const bits = Math.log2(half);
    for (let i = 0; i < half; i += 1) {
      let reversed = 0;
      for (let b = 0; b < bits; b += 1) reversed |= ((i >> b) & 1) << (bits - 1 - b);
      this.bitReverse[i] = reversed;
    }
    this.cos = new Float64Array(half / 2);
    this.sin = new Float64Array(half / 2);
    for (let i = 0; i < half / 2; i += 1) {
      this.cos[i] = Math.cos((2 * Math.PI * i) / half);
      this.sin[i] = -Math.sin((2 * Math.PI * i) / half);
    }
    this.splitCos = new Float64Array(half + 1);
    this.splitSin = new Float64Array(half + 1);
    for (let k = 0; k <= half; k += 1) {
      this.splitCos[k] = Math.cos((2 * Math.PI * k) / size);
      this.splitSin[k] = -Math.sin((2 * Math.PI * k) / size);
    }
  }

  /**
   * |X[k]| for k = 0..size/2 of `input` read as `length` samples (default all)
   * starting at `offset`, scaled by `window` and zero-padded to `size`.
   */
  magnitude(
    input: ArrayLike<number>,
    out: Float32Array | Float64Array,
    window?: ArrayLike<number>,
    offset = 0,
    length = input.length - offset,
  ): void {
    const { re, im, half, bitReverse } = this;
    const n = Math.min(length, this.size);
    for (let i = 0; i < half; i += 1) {
      const a = 2 * i;
      const b = a + 1;
      const xa = a < n ? input[offset + a] * (window ? window[a] : 1) : 0;
      const xb = b < n ? input[offset + b] * (window ? window[b] : 1) : 0;
      const j = bitReverse[i];
      re[j] = xa;
      im[j] = xb;
    }
    this.transform();
    // Split: X[k] = E[k] + W^k O[k], with E/O recovered from Z[k] and conj(Z[half-k]).
    out[0] = Math.abs(re[0] + im[0]);
    out[half] = Math.abs(re[0] - im[0]);
    for (let k = 1; k < half; k += 1) {
      const zr = re[k];
      const zi = im[k];
      const cr = re[half - k];
      const ci = -im[half - k];
      const er = 0.5 * (zr + cr);
      const ei = 0.5 * (zi + ci);
      const or = 0.5 * (zi - ci);
      const oi = -0.5 * (zr - cr);
      const wr = this.splitCos[k];
      const wi = this.splitSin[k];
      const xr = er + wr * or - wi * oi;
      const xi = ei + wr * oi + wi * or;
      out[k] = Math.sqrt(xr * xr + xi * xi);
    }
  }

  private transform(): void {
    const { re, im, half } = this;
    for (let span = 1, step = half / 2; span < half; span *= 2, step /= 2) {
      for (let start = 0; start < half; start += 2 * span) {
        for (let k = 0; k < span; k += 1) {
          const wr = this.cos[k * step];
          const wi = this.sin[k * step];
          const a = start + k;
          const b = a + span;
          const tr = re[b] * wr - im[b] * wi;
          const ti = re[b] * wi + im[b] * wr;
          re[b] = re[a] - tr;
          im[b] = im[a] - ti;
          re[a] += tr;
          im[a] += ti;
        }
      }
    }
  }
}
