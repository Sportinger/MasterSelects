// Capture core of the Live Notes AudioWorklet: picks one input channel (or
// the mono sum), low-passes and resamples it to 44.1 kHz, cuts 882-sample
// hops and runs a model-free onset detector on every resampled sample.
//
// The class must stay self-contained (no imports, no module-level values):
// the worklet source is built from LiveCaptureCore.toString() because an
// AudioWorkletGlobalScope cannot load the app's module graph.

export interface LiveCaptureBlock {
  samples: Float32Array;
  peak: number;
  sumSquares: number;
}

export interface LiveCaptureOnset {
  strengthDb: number;
  levelDb: number;
}

export class LiveCaptureCore {
  readonly inputRate: number;
  readonly outputRate: number;
  readonly blockSize: number;
  channel: number;
  onsetThresholdDb: number;
  private readonly step: number;
  // Resampler: four-point Catmull-Rom over a three-sample carry-over.
  private buffer: Float64Array;
  private position = 1;
  // Anti-alias biquad (RBJ low-pass), only when the input rate is higher.
  private readonly filter: boolean;
  private b0 = 1;
  private b1 = 0;
  private b2 = 0;
  private a1 = 0;
  private a2 = 0;
  private x1 = 0;
  private x2 = 0;
  private y1 = 0;
  private y2 = 0;
  // Block assembly.
  private block: Float32Array;
  private fill = 0;
  private peak = 0;
  private sumSquares = 0;
  // Onset detector: fast/slow power envelopes of the pre-emphasised signal.
  private previous = 0;
  private fast = 0;
  private slow = 0;
  private readonly fastCoef: number;
  private readonly slowCoef: number;
  private sinceOnset = 1e9;
  private readonly refractory: number;
  onBlock: (block: LiveCaptureBlock) => void = () => {};
  onOnset: (onset: LiveCaptureOnset) => void = () => {};

  constructor(inputRate: number, options: { channel?: number; outputRate?: number; blockSize?: number; onsetThresholdDb?: number } = {}) {
    this.inputRate = inputRate;
    this.outputRate = options.outputRate ?? 44100;
    this.blockSize = options.blockSize ?? 882;
    this.channel = options.channel ?? -1;
    this.onsetThresholdDb = options.onsetThresholdDb ?? 9;
    this.step = inputRate / this.outputRate;
    this.buffer = new Float64Array(3 + 1024);
    this.block = new Float32Array(this.blockSize);
    this.filter = inputRate > this.outputRate * 1.01;
    if (this.filter) {
      const cutoff = Math.min(0.45 * this.outputRate, 0.45 * inputRate);
      const w0 = (2 * Math.PI * cutoff) / inputRate;
      const alpha = Math.sin(w0) / (2 * Math.SQRT1_2);
      const cos = Math.cos(w0);
      const a0 = 1 + alpha;
      this.b0 = (1 - cos) / 2 / a0;
      this.b1 = (1 - cos) / a0;
      this.b2 = this.b0;
      this.a1 = (-2 * cos) / a0;
      this.a2 = (1 - alpha) / a0;
    }
    this.fastCoef = 1 - Math.exp(-1 / (0.003 * this.outputRate));
    this.slowCoef = 1 - Math.exp(-1 / (0.12 * this.outputRate));
    this.refractory = Math.round(0.06 * this.outputRate);
  }

  /** Feed one render quantum: `channels[c][i]`, all of equal length. */
  process(channels: ArrayLike<ArrayLike<number>>): void {
    const count = channels.length;
    if (!count) return;
    const frames = channels[0].length;
    if (this.buffer.length < 3 + frames) {
      const grown = new Float64Array(3 + frames);
      grown.set(this.buffer.subarray(0, 3));
      this.buffer = grown;
    }
    const buf = this.buffer;
    const pick = this.channel >= 0 && this.channel < count ? this.channel : -1;
    for (let i = 0; i < frames; i += 1) {
      let x: number;
      if (pick >= 0) {
        x = channels[pick][i];
      } else {
        x = 0;
        for (let c = 0; c < count; c += 1) x += channels[c][i];
        x /= count;
      }
      if (this.filter) {
        const y = this.b0 * x + this.b1 * this.x1 + this.b2 * this.x2 - this.a1 * this.y1 - this.a2 * this.y2;
        this.x2 = this.x1;
        this.x1 = x;
        this.y2 = this.y1;
        this.y1 = y;
        x = y;
      }
      buf[3 + i] = x;
    }
    const length = 3 + frames;
    let pos = this.position;
    while (pos + 2 < length) {
      const i = Math.floor(pos);
      const t = pos - i;
      const p0 = buf[i - 1];
      const p1 = buf[i];
      const p2 = buf[i + 1];
      const p3 = buf[i + 2];
      const value = p1 + 0.5 * t * (p2 - p0 + t * (2 * p0 - 5 * p1 + 4 * p2 - p3 + t * (3 * (p1 - p2) + p3 - p0)));
      this.emit(value);
      pos += this.step;
    }
    this.position = pos - frames;
    buf[0] = buf[length - 3];
    buf[1] = buf[length - 2];
    buf[2] = buf[length - 1];
  }

  private emit(value: number): void {
    const block = this.block;
    block[this.fill] = value;
    this.fill += 1;
    const magnitude = value < 0 ? -value : value;
    if (magnitude > this.peak) this.peak = magnitude;
    this.sumSquares += value * value;

    const emphasised = value - 0.95 * this.previous;
    this.previous = value;
    const power = emphasised * emphasised;
    this.fast += (power - this.fast) * this.fastCoef;
    this.slow += (power - this.slow) * this.slowCoef;
    this.sinceOnset += 1;
    if (this.sinceOnset >= this.refractory && this.fast > 1e-7) {
      const ratio = this.fast / (this.slow + 1e-12);
      const strengthDb = 10 * Math.log10(ratio);
      if (strengthDb >= this.onsetThresholdDb) {
        this.sinceOnset = 0;
        this.onOnset({ strengthDb, levelDb: 10 * Math.log10(this.fast + 1e-18) });
      }
    }

    if (this.fill === this.blockSize) {
      this.onBlock({ samples: block, peak: this.peak, sumSquares: this.sumSquares });
      this.block = new Float32Array(this.blockSize);
      this.fill = 0;
      this.peak = 0;
      this.sumSquares = 0;
    }
  }
}
