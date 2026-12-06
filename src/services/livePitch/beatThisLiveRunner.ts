// Streaming steps of Beat This! Live on an ONNX Runtime session
// (scripts/export_beat_this_live_onnx.py): four mel frames in, beat and downbeat
// logits out. The attention cache is a ring: new keys and values overwrite the
// oldest, and the mask hides entries that were never written.

import type { InferenceSession, Tensor, TypedTensor } from 'onnxruntime-common';
import { BEAT_MELS } from './rhythm/beatMel';

/** Frames per step (80 ms). */
export const BEAT_STEP_FRAMES = 4;
/** Frames the attention looks back (10.2 s). */
export const BEAT_WINDOW = 512;
/** The model marks a beat this many frames early (label shift of the checkpoint). */
export const BEAT_LABEL_SHIFT = 1;

const HEAD = 32;
const HIDDEN = -1e9;
const CONV_SHAPES = { c0: [1, 1, 128, 2], c1: [1, 32, 32, 2], c2: [1, 64, 16, 2], c3: [1, 128, 8, 2] } as const;
/** Rows and heads of each cache: three front-end blocks (per frequency), then the six layers. */
const CACHES = [['0', 32, 1], ['1', 16, 2], ['2', 8, 4], ['t', 6, 4]] as const;

interface OrtLike {
  Tensor: new (type: 'float32', data: Float32Array, dims: readonly number[]) => TypedTensor<'float32'>;
}

export class BeatThisLiveRunner {
  private readonly ort: OrtLike;
  private readonly session: InferenceSession;
  private readonly caches = new Map<string, { data: Float32Array; tensor: Tensor; rows: number }>();
  private convolutions: Record<string, Tensor> = {};
  private frame = 0;

  constructor(ort: OrtLike, session: InferenceSession) {
    if (!session.inputNames.includes('kt') || !session.outputNames.includes('logits')) {
      throw new Error(`Beat model IO mismatch: inputs [${session.inputNames.join(',')}], outputs [${session.outputNames.join(',')}]`);
    }
    this.ort = ort;
    this.session = session;
    for (const [name, rows, heads] of CACHES) {
      for (const kind of ['k', 'v']) {
        const data = new Float32Array(rows * heads * BEAT_WINDOW * HEAD);
        this.caches.set(kind + name, { data, tensor: new ort.Tensor('float32', data, [rows, heads, BEAT_WINDOW, HEAD]), rows: rows * heads });
      }
    }
    this.reset();
  }

  reset(): void {
    this.frame = 0;
    this.convolutions = Object.fromEntries(Object.entries(CONV_SHAPES).map(([name, shape]) => [
      name,
      new this.ort.Tensor('float32', new Float32Array(shape.reduce<number>((a, b) => a * b, 1)), shape),
    ]));
  }

  /** `mel` holds four frames of 128 values. Returns [beat, downbeat] logits per frame. */
  async run(mel: Float32Array): Promise<Float32Array> {
    const { ort, frame } = this;
    const cos = new Float32Array(BEAT_STEP_FRAMES * HEAD);
    const sin = new Float32Array(BEAT_STEP_FRAMES * HEAD);
    const columns = BEAT_WINDOW + BEAT_STEP_FRAMES;
    const mask = new Float32Array(BEAT_STEP_FRAMES * columns);
    for (let t = 0; t < BEAT_STEP_FRAMES; t += 1) {
      for (let i = 0; i < HEAD; i += 1) {
        const angle = (frame + t) / 10_000 ** ((i - (i % 2)) / HEAD);
        cos[t * HEAD + i] = Math.cos(angle);
        sin[t * HEAD + i] = Math.sin(angle);
      }
      mask.fill(HIDDEN, t * columns + Math.min(BEAT_WINDOW, frame), t * columns + BEAT_WINDOW);
      mask.fill(HIDDEN, t * columns + BEAT_WINDOW + t + 1, (t + 1) * columns);
    }
    const feeds: Record<string, Tensor> = {
      mel: new ort.Tensor('float32', mel, [BEAT_STEP_FRAMES, BEAT_MELS]),
      cos: new ort.Tensor('float32', cos, [BEAT_STEP_FRAMES, HEAD]),
      sin: new ort.Tensor('float32', sin, [BEAT_STEP_FRAMES, HEAD]),
      mask: new ort.Tensor('float32', mask, [BEAT_STEP_FRAMES, columns]),
      ...this.convolutions,
    };
    for (const [name, cache] of this.caches) feeds[name] = cache.tensor;
    const result = await this.session.run(feeds);
    for (const name of Object.keys(CONV_SHAPES)) this.convolutions[name] = result[`${name}_new`];
    const slot = frame % BEAT_WINDOW;
    for (const [name, { data, rows }] of this.caches) {
      const fresh = result[`${name}_new`].data as Float32Array;
      const length = BEAT_STEP_FRAMES * HEAD;
      for (let row = 0; row < rows; row += 1) {
        data.set(fresh.subarray(row * length, (row + 1) * length), (row * BEAT_WINDOW + slot) * HEAD);
      }
    }
    this.frame = frame + BEAT_STEP_FRAMES;
    return result.logits.data as Float32Array;
  }

  async dispose(): Promise<void> {
    await this.session.release();
  }
}
