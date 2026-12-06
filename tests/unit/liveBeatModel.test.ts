// @vitest-environment node
// Beat This! Live in the browser path: the streaming ONNX steps against the
// whole-clip reference (fixture of scripts/export_beat_this_live_onnx.py), and
// mel, model and clock together on a loop with known tempo.

import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import * as ort from 'onnxruntime-web/wasm';
import { BEAT_STEP_FRAMES, BEAT_WINDOW, BeatThisLiveRunner } from '../../src/services/livePitch/beatThisLiveRunner';
import { LiveBeatEngine } from '../../src/services/livePitch/liveBeatEngine';
import { BEAT_HOP, BEAT_MELS } from '../../src/services/livePitch/rhythm/beatMel';
import { LiveRhythmAnalyzer } from '../../src/services/livePitch/rhythm/liveRhythmAnalyzer';
import { RHYTHM_STEP } from '../../src/services/livePitch/rhythm/rhythmSpectrum';
import { renderRhythmClip } from '../helpers/rhythmTestAudio';

const root = resolve(__dirname, '../..');
const meta = JSON.parse(readFileSync(resolve(root, 'tests/fixtures/livePitch/beatThisLive.json'), 'utf8')) as { frames: number; window: number };
const blob = readFileSync(resolve(root, 'tests/fixtures/livePitch/beatThisLive.bin'));
const values = new Float32Array(blob.buffer.slice(blob.byteOffset, blob.byteOffset + blob.byteLength));

describe('Beat This! Live', () => {
  let runner: BeatThisLiveRunner;
  beforeAll(async () => {
    ort.env.wasm.numThreads = 1;
    const model = readFileSync(resolve(root, 'src/services/livePitch/model/beat-this-live.onnx'));
    runner = new BeatThisLiveRunner(ort, await ort.InferenceSession.create(new Uint8Array(model), { executionProviders: ['wasm'] }));
  }, 60_000);
  afterAll(() => runner.dispose());

  it('streaming steps match the reference over the whole clip', async () => {
    expect(meta.window).toBe(BEAT_WINDOW);
    let maxDiff = 0;
    for (let frame = 0; frame < meta.frames; frame += BEAT_STEP_FRAMES) {
      const logits = await runner.run(values.slice(frame * BEAT_MELS, (frame + BEAT_STEP_FRAMES) * BEAT_MELS));
      logits.forEach((logit, i) => {
        maxDiff = Math.max(maxDiff, Math.abs(logit - values[meta.frames * BEAT_MELS + frame * 2 + i]));
      });
    }
    expect(maxDiff).toBeLessThan(1e-2);
  }, 60_000);

  it('follows a loop from sound to beat pulses, on time', async () => {
    const clip = renderRhythmClip({ bpm: 128, bars: 6, kit: 'clap', kick: 'x...x...x...x...', snare: '....x.......x...', hat: '..x...x...x...x.', bass: 0.3 });
    const engine = new LiveBeatEngine(runner);
    engine.reset();
    const analyzer = new LiveRhythmAnalyzer();
    const pulses: number[] = [];
    let bpm = 0;
    let last = 0;
    for (let hop = 0; (hop + 1) * BEAT_HOP <= clip.audio.length; hop += 1) {
      const samples = clip.audio.subarray(hop * BEAT_HOP, (hop + 1) * BEAT_HOP);
      for (let step = 0; step < 3; step += 1) {
        const frame = analyzer.push(samples, step * RHYTHM_STEP);
        if (frame.beat > last) pulses.push((hop * BEAT_HOP + (step + 1) * RHYTHM_STEP) / 44_100);
        last = frame.beat;
        bpm = frame.bpm;
      }
      const frames = await engine.pushHop(samples);
      if (frames.length) analyzer.pushBeatFrames(frames, analyzer.stepCount);
    }
    expect(Math.abs(bpm - 128)).toBeLessThan(1.5);
    expect(pulses[0]).toBeLessThan(4);
    const settled = pulses.filter((time) => time > 5);
    expect(settled.length).toBeGreaterThanOrEqual(12);
    // Against the grid: the last pulse may belong to the beat right after the clip.
    const period = 60 / 128;
    for (const time of settled) {
      const beats = (time - clip.beats[0]) / period;
      expect(Math.abs(beats - Math.round(beats)) * period).toBeLessThan(0.045);
    }
  }, 60_000);
});
