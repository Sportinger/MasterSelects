import { readFileSync } from 'node:fs';
import * as ort from 'onnxruntime-web/wasm';
import { beforeAll, describe, expect, it } from 'vitest';
import { LiveNotesMidiDevice, LIVE_NOTES_CC } from '../../src/services/livePitch/liveNotesMidiDevice';
import { DEFAULT_LIVE_PITCH_OUTPUTS } from '../../src/services/livePitch/livePitchTypes';
import { VoicePitchDetector, VOICE_WINDOW } from '../../src/services/livePitch/voices/voicePitch';
import { PartLevels, VoiceTracker } from '../../src/services/livePitch/voices/voiceTracker';
import type { LiveVoicesFrame } from '../../src/services/livePitch/voices/liveVoicesTypes';

/** A plucked-string-like tone: falling partials. */
const tone = (note: number) => Float32Array.from({ length: VOICE_WINDOW }, (_, i) => {
  const phase = (2 * Math.PI * 440 * 2 ** ((note - 69) / 12) * i) / 44_100;
  return 0.2 * (Math.sin(phase) + 0.6 * Math.sin(2 * phase) + 0.4 * Math.sin(3 * phase) + 0.2 * Math.sin(4 * phase));
});

describe('Live Notes voices', () => {
  let detector: VoicePitchDetector;
  beforeAll(async () => {
    ort.env.wasm.numThreads = 1;
    const model = readFileSync('src/services/livePitch/model/swift-f0.onnx');
    detector = new VoicePitchDetector(ort, await ort.InferenceSession.create(new Uint8Array(model), { executionProviders: ['wasm'] }));
  });

  it.each([['bass', 26], ['bass', 28], ['bass', 43], ['melody', 57], ['melody', 69], ['melody', 88]] as const)('hears %s note %i', async (voice, note) => {
    const { pitch } = await detector.detect(voice, tone(note));
    expect(Math.abs((pitch ?? 0) - note)).toBeLessThan(0.5);
  });

  it('hears nothing in silence', async () => {
    expect((await detector.detect('melody', new Float32Array(VOICE_WINDOW))).pitch).toBeNull();
  });

  it('takes a note after two agreeing readings, rides vibrato and drops it after three gaps', () => {
    const tracker = new VoiceTracker();
    expect([60.1, 60, 60.5, 59.6, 72, 62, 62.1, null, null, null].map((pitch) => tracker.push(pitch)))
      .toEqual([null, 60, 60, 60, 60, 60, 62, 62, 62, null]);
  });

  it('sends notes over the full CC range and clears the split values when splitting ends', () => {
    const last = new Map<number, number>();
    const device = new LiveNotesMidiDevice({ channel: 16, outputs: { ...DEFAULT_LIVE_PITCH_OUTPUTS }, send: ([, cc, value]) => last.set(cc, value) });
    const frame: LiveVoicesFrame = {
      bass: { note: 23, strength: 1 }, melody: { note: 96, strength: 0.5 },
      parts: { drums: 1, bass: 0, vocals: 0, rest: 0 }, instruments: { piano: 1, guitar: 0, synth: 0, strings: 0, winds: 0, voice: 0 }, split: 'on', passMs: 10,
    };
    device.handleVoices(frame);
    expect([LIVE_NOTES_CC.bassNote, LIVE_NOTES_CC.bassStrength, LIVE_NOTES_CC.melodyNote, LIVE_NOTES_CC.partDrums, LIVE_NOTES_CC.piano].map((cc) => last.get(cc)))
      .toEqual([1, 127, 127, 127, 127]);
    device.handleVoices({ ...frame, bass: { note: null, strength: 0 }, parts: null, instruments: null, split: 'offline' });
    expect([LIVE_NOTES_CC.bassNote, LIVE_NOTES_CC.bassStrength, LIVE_NOTES_CC.partDrums, LIVE_NOTES_CC.piano].map((cc) => last.get(cc))).toEqual([1, 0, 0, 0]);
  });

  it('shows vocals only while someone sings, not what leaks into a silent part', () => {
    const levels = new PartLevels();
    const run = (vocals: number) => {
      let result = levels.push({ drums: 0.1, bass: 0.1, vocals, rest: 0.05 }, 0.023);
      for (let i = 0; i < 400; i += 1) result = levels.push({ drums: 0.1, bass: 0.1, vocals, rest: 0.05 }, 0.023);
      return result;
    };
    const silent = run(0.002);
    expect(silent.parts.vocals).toBeLessThan(0.08);
    expect(silent.voice).toBe(0);
    const singing = run(0.1);
    expect([singing.parts.vocals, singing.voice]).toEqual([1, 1]);
    expect(run(0.001).voice).toBeLessThan(0.01);
  });

  it('gives every output its own CC', () => {
    expect(new Set(Object.values(LIVE_NOTES_CC)).size).toBe(Object.keys(LIVE_NOTES_CC).length);
  });
});
