// Runs audio through the real note engine (front end, ONNX model on
// onnxruntime-web, note tracker) and keeps what taught parts need of each frame.

import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import * as ort from 'onnxruntime-web/wasm';
import { JIT_MPE_HOP } from '../../src/services/livePitch/dsp/jitMpeFrontend';
import { JitMpeOrtRunner } from '../../src/services/livePitch/jitMpeOrtRunner';
import { LivePitchEngine } from '../../src/services/livePitch/livePitchEngine';
import type { PartFrame } from '../../src/services/livePitch/parts/partNotes';

export async function createListener(): Promise<(audio: Float32Array) => Promise<PartFrame[]>> {
  ort.env.wasm.numThreads = 1;
  const model = readFileSync(resolve('src/services/livePitch/model/jit-mpe-s1.onnx'));
  const runner = new JitMpeOrtRunner(ort, await ort.InferenceSession.create(new Uint8Array(model), { executionProviders: ['wasm'] }));
  return async (audio) => {
    runner.reset();
    const engine = new LivePitchEngine(runner, { deadlineMs: 50, sensitivity: 0 });
    const frames: PartFrame[] = [];
    for (let at = 0; at + JIT_MPE_HOP <= audio.length; at += JIT_MPE_HOP) {
      const { events, notes } = await engine.pushHop(audio.slice(at, at + JIT_MPE_HOP));
      frames.push({ events, notes });
    }
    return frames;
  };
}
