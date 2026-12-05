// @vitest-environment node
// Parity of the browser path with the PyTorch reference of JIT-MPE (fixture
// written by scripts/export_jit_mpe_onnx.py): the TypeScript frontend against
// jit_mpe.frontend, and the exported ONNX step (run on onnxruntime-web, as in
// the worker) fed by that frontend against model.step logits.

import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import * as ort from 'onnxruntime-web/wasm';
import { JitMpeFrontend, JIT_MPE_BANDS, JIT_MPE_HOP } from '../../src/services/livePitch/dsp/jitMpeFrontend';
import { JitMpeOrtRunner } from '../../src/services/livePitch/jitMpeOrtRunner';
import { buildBiasMatrix } from '../../src/services/livePitch/jitMpeCalibration';
import { LivePitchEngine } from '../../src/services/livePitch/livePitchEngine';

const root = resolve(__dirname, '../..');
const meta = JSON.parse(readFileSync(resolve(root, 'tests/fixtures/livePitch/jitMpeParity.json'), 'utf8')) as {
  samples: number;
  frameCount: number;
  frames: number[];
};
const blob = readFileSync(resolve(root, 'tests/fixtures/livePitch/jitMpeParity.bin'));
const bytes = blob.buffer.slice(blob.byteOffset, blob.byteOffset + blob.byteLength);
const pcm = new Int16Array(bytes, 0, meta.samples);
const featureCount = meta.frames.length * 2 * JIT_MPE_BANDS;
const refFeatures = new Float32Array(bytes, meta.samples * 2, featureCount);
const refLogits = new Float32Array(bytes, meta.samples * 2 + featureCount * 4, meta.frames.length * 88 * 5);
const audio = Float32Array.from(pcm, (v) => v / 32768);

function frontendFrames(): Float32Array[] {
  const frontend = new JitMpeFrontend();
  const frames: Float32Array[] = [];
  for (let t = 0; t < meta.frameCount; t += 1) {
    frames.push(Float32Array.from(frontend.push(audio.subarray(t * JIT_MPE_HOP, (t + 1) * JIT_MPE_HOP)).features));
  }
  return frames;
}

describe('JIT-MPE browser parity', () => {
  const frames = frontendFrames();

  it('frontend features match jit_mpe.frontend', () => {
    let maxDiff = 0;
    meta.frames.forEach((frame, i) => {
      const ref = refFeatures.subarray(i * 2 * JIT_MPE_BANDS, (i + 1) * 2 * JIT_MPE_BANDS);
      for (let k = 0; k < ref.length; k += 1) maxDiff = Math.max(maxDiff, Math.abs(frames[frame][k] - ref[k]));
    });
    expect(maxDiff).toBeLessThan(1e-4);
  });

  it('ONNX step on onnxruntime-web matches model.step logits and decisions', async () => {
    ort.env.wasm.numThreads = 1;
    const model = readFileSync(resolve(root, 'src/services/livePitch/model/jit-mpe-s1.onnx'));
    const session = await ort.InferenceSession.create(new Uint8Array(model), { executionProviders: ['wasm'] });
    const runner = new JitMpeOrtRunner(ort, session);
    const bias = buildBiasMatrix();
    const logitsByFrame = new Map<number, Float32Array>();
    for (let t = 0; t < meta.frameCount; t += 1) {
      const logits = await runner.run(frames[t]);
      if (meta.frames.includes(t)) logitsByFrame.set(t, Float32Array.from(logits));
    }
    let maxDiff = 0;
    let flips = 0;
    meta.frames.forEach((frame, i) => {
      const ref = refLogits.subarray(i * 440, (i + 1) * 440);
      const got = logitsByFrame.get(frame)!;
      for (let k = 0; k < 440; k += 1) {
        maxDiff = Math.max(maxDiff, Math.abs(got[k] - ref[k]));
        if ((got[k] + bias[k] >= 0) !== (ref[k] + bias[k] >= 0)) flips += 1;
      }
    });
    expect(maxDiff).toBeLessThan(1e-3);
    expect(flips).toBe(0);
    // The chord C4-E4-G4 sounds at frame 20 (head 0).
    const frame20 = logitsByFrame.get(20)!;
    const active = Array.from({ length: 88 }, (_, n) => n).filter((n) => frame20[n * 5] + bias[n * 5] >= 0).map((n) => n + 21);
    expect(active).toEqual([60, 64, 67]);
    await runner.dispose();
  }, 60_000);

  it('the engine turns the clip into Note-On/Off with the 50 ms deadline head', async () => {
    ort.env.wasm.numThreads = 1;
    const model = readFileSync(resolve(root, 'src/services/livePitch/model/jit-mpe-s1.onnx'));
    const session = await ort.InferenceSession.create(new Uint8Array(model), { executionProviders: ['wasm'] });
    const runner = new JitMpeOrtRunner(ort, session);
    const engine = new LivePitchEngine(runner, { deadlineMs: 50, sensitivity: 0 });
    const onFrames = new Map<number, number>();
    const offNotes: number[] = [];
    let delay = -1;
    for (let t = 0; t < meta.frameCount; t += 1) {
      const result = await engine.pushHop(audio.slice(t * JIT_MPE_HOP, (t + 1) * JIT_MPE_HOP));
      delay = result.delayFrames;
      for (const event of result.events) {
        if (event.type === 'on' && !onFrames.has(event.note)) onFrames.set(event.note, t);
        if (event.type === 'off') offNotes.push(event.note);
      }
    }
    expect(delay).toBe(2);
    expect([...onFrames.keys()].toSorted((a, b) => a - b)).toEqual([45, 60, 64, 67]);
    // Chord at 0.05 s (frame 2), A2 at 0.45 s (frame 22): published within a few frames of the attack + 40 ms head.
    for (const note of [60, 64, 67]) expect(onFrames.get(note)!).toBeLessThanOrEqual(2 + 2 + 3);
    expect(onFrames.get(45)!).toBeGreaterThanOrEqual(22);
    expect(onFrames.get(45)!).toBeLessThanOrEqual(22 + 2 + 3);
    expect(offNotes).not.toContain(62);
    await runner.dispose();
  }, 60_000);
});
