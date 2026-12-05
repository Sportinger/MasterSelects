// One JIT-MPE streaming step per call on an ONNX Runtime session
// (scripts/export_jit_mpe_onnx.py): features of one frame in, presence logits
// of the five delay heads out, GRU and stem state carried between calls.
// The ORT module is injected so the worker uses onnxruntime-web and the
// parity test may use any runtime with the same API.

import type { InferenceSession, Tensor, TypedTensor } from 'onnxruntime-common';
import { JIT_MPE_BANDS, JIT_MPE_NOTES } from './dsp/jitMpeFrontend';

export const JIT_MPE_HEADS = 5;
const GRU_SHAPE = [1, JIT_MPE_NOTES, 64] as const;
const STEM0_SHAPE = [1, 2, 2, JIT_MPE_BANDS] as const;
const STEM_SHAPE = [7, 24, 2, JIT_MPE_BANDS] as const;

export interface JitMpeModelRunner {
  /** Logits [88 * 5], note-major, of the frame whose features are given ([2 * 300]). */
  run(features: Float32Array): Promise<Float32Array>;
  reset(): void;
  dispose(): Promise<void>;
}

interface OrtLike {
  Tensor: new (type: 'float32', data: Float32Array, dims: readonly number[]) => TypedTensor<'float32'>;
}

const size = (shape: readonly number[]) => shape.reduce((a, b) => a * b, 1);

export class JitMpeOrtRunner implements JitMpeModelRunner {
  private gru!: Tensor;
  private stem0!: Tensor;
  private stem!: Tensor;
  private readonly ort: OrtLike;
  private readonly session: InferenceSession;

  constructor(ort: OrtLike, session: InferenceSession) {
    const inputs = [...session.inputNames].toSorted().join(',');
    const outputs = [...session.outputNames].toSorted().join(',');
    if (inputs !== 'features,gru_state,stem_state,stem_state0'
      || outputs !== 'gru_state_out,presence,stem_state0_out,stem_state_out') {
      throw new Error(`JIT-MPE model IO mismatch: inputs [${inputs}], outputs [${outputs}]`);
    }
    this.ort = ort;
    this.session = session;
    this.reset();
  }

  reset(): void {
    const zeros = (shape: readonly number[]) => new this.ort.Tensor('float32', new Float32Array(size(shape)), shape);
    this.gru = zeros(GRU_SHAPE);
    this.stem0 = zeros(STEM0_SHAPE);
    this.stem = zeros(STEM_SHAPE);
  }

  async run(features: Float32Array): Promise<Float32Array> {
    const result = await this.session.run({
      features: new this.ort.Tensor('float32', features, [1, 1, 2, JIT_MPE_BANDS]),
      gru_state: this.gru,
      stem_state0: this.stem0,
      stem_state: this.stem,
    });
    this.gru = result.gru_state_out;
    this.stem0 = result.stem_state0_out;
    this.stem = result.stem_state_out;
    const presence = result.presence.data as Float32Array;
    if (presence.length !== JIT_MPE_NOTES * JIT_MPE_HEADS) {
      throw new Error(`JIT-MPE presence has ${presence.length} values, expected ${JIT_MPE_NOTES * JIT_MPE_HEADS}`);
    }
    return presence;
  }

  async dispose(): Promise<void> {
    await this.session.release();
  }
}
