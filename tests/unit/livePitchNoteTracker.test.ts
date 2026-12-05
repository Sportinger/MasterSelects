import { describe, expect, it } from 'vitest';
import {
  DEFAULT_LIVE_NOTE_TRACKER_OPTIONS,
  LiveNoteTracker,
  featureLevelDb,
  summarizeNotes,
  velocityFromLevel,
  type LiveNoteFrameInput,
} from '../../src/services/livePitch/liveNoteTracker';
import {
  JIT_MPE_CALIBRATION,
  buildBiasMatrix,
  headScores,
  resolveDeadlineHead,
} from '../../src/services/livePitch/jitMpeCalibration';

const C4 = 60 - 21;
const E4 = 64 - 21;

function frame(scores: Record<number, number>, options: Partial<LiveNoteFrameInput> = {}): LiveNoteFrameInput {
  const s = new Float32Array(88).fill(-5);
  for (const [note, score] of Object.entries(scores)) s[Number(note)] = score;
  return {
    scores: s,
    silent: false,
    levels: options.levels ?? new Float32Array(88).fill(4),
    rises: options.rises ?? new Float32Array(88),
    ...options,
  };
}

describe('LiveNoteTracker', () => {
  it('starts a note at the calibrated threshold and keeps it through a short dip', () => {
    const tracker = new LiveNoteTracker();
    expect(tracker.step(frame({ [C4]: -0.1 }))).toEqual([]);
    const on = tracker.step(frame({ [C4]: 0.2 }));
    expect(on).toEqual([{ type: 'on', note: 60, velocity: expect.any(Number) }]);
    // One frame between -hysteresis and 0 does not release (releaseFrames = 2).
    expect(tracker.step(frame({ [C4]: -0.3 }))).toEqual([]);
    expect(tracker.step(frame({ [C4]: 0.5 }))).toEqual([]);
    expect(tracker.activeNotes()).toEqual([60]);
  });

  it('releases after releaseFrames below 0, or at once below -hysteresis', () => {
    const tracker = new LiveNoteTracker();
    tracker.step(frame({ [C4]: 1, [E4]: 1 }));
    expect(tracker.step(frame({ [C4]: -0.2, [E4]: -1 }))).toEqual([{ type: 'off', note: 64, velocity: 0 }]);
    expect(tracker.step(frame({ [C4]: -0.2 }))).toEqual([{ type: 'off', note: 60, velocity: 0 }]);
    expect(tracker.activeNotes()).toEqual([]);
  });

  it('sensitivity shifts the threshold', () => {
    const tracker = new LiveNoteTracker({ sensitivity: 0.5 });
    expect(tracker.step(frame({ [C4]: -0.4 })).map((e) => e.type)).toEqual(['on']);
  });

  it('retriggers a held note on a level jump (repeated key) but not too often', () => {
    const tracker = new LiveNoteTracker();
    tracker.step(frame({ [C4]: 2 }));
    const rises = new Float32Array(88);
    rises[C4] = 2;
    // Too soon after the attack: no retrigger.
    expect(tracker.step(frame({ [C4]: 2 }, { rises }))).toEqual([]);
    for (let i = 0; i < 3; i += 1) tracker.step(frame({ [C4]: 2 }));
    const events = tracker.step(frame({ [C4]: 2 }, { rises }));
    expect(events.map((e) => `${e.type}${e.note}`)).toEqual(['off60', 'on60']);
  });

  it('silence releases everything and releaseAll returns the Note-Offs', () => {
    const tracker = new LiveNoteTracker();
    tracker.step(frame({ [C4]: 2, [E4]: 2 }));
    expect(tracker.step(frame({ [C4]: 2 }, { silent: true })).map((e) => e.type)).toEqual(['off', 'off']);
    tracker.step(frame({ [C4]: 2 }));
    expect(tracker.releaseAll()).toEqual([{ type: 'off', note: 60, velocity: 0 }]);
  });

  it('maps the frontend level to velocity and dBFS', () => {
    // A full-scale sine has feature value log(1 + 1e4 / 2).
    expect(featureLevelDb(Math.log1p(1e4 / 2))).toBeCloseTo(0, 5);
    expect(featureLevelDb(Math.log1p(1e4 * 0.01 / 2))).toBeCloseTo(-40, 5);
    const o = DEFAULT_LIVE_NOTE_TRACKER_OPTIONS;
    expect(velocityFromLevel(Math.log1p(1e4 / 2), o)).toBe(127);
    expect(velocityFromLevel(0, o)).toBe(1);
    const mid = velocityFromLevel(Math.log1p(1e4 * 10 ** (-30 / 20) / 2), o);
    expect(mid).toBeGreaterThan(50);
    expect(mid).toBeLessThan(80);
  });

  it('summarises count, range and chroma', () => {
    const levels = new Float32Array(88).fill(1);
    levels[67 - 21] = 4;
    const summary = summarizeNotes([48, 60, 64, 67], levels);
    expect(summary).toMatchObject({ count: 4, lowest: 48, highest: 67, dominantPitchClass: 7 });
    expect(summary.chroma[7]).toBe(1);
    expect(summary.chroma[0]).toBeGreaterThan(summary.chroma[4]);
    expect(summarizeNotes([], levels)).toMatchObject({ count: 0, lowest: null, dominantPitchClass: null });
  });
});

describe('JIT-MPE calibration', () => {
  it('uses the register biases of the released calibration', () => {
    const bias = buildBiasMatrix();
    const heads = JIT_MPE_CALIBRATION.delays.length;
    expect(heads).toBe(5);
    expect(bias[0 * heads]).toBeCloseTo(JIT_MPE_CALIBRATION.registers['21-47'][0]);
    expect(bias[26 * heads + 2]).toBeCloseTo(JIT_MPE_CALIBRATION.registers['21-47'][2]);
    expect(bias[27 * heads]).toBeCloseTo(JIT_MPE_CALIBRATION.registers['48-71'][0]);
    expect(bias[70 * heads + 4]).toBeCloseTo(JIT_MPE_CALIBRATION.registers['72-91'][4]);
    expect(bias[71 * heads + 1]).toBeCloseTo(JIT_MPE_CALIBRATION.global[1]);
    expect(bias[87 * heads + 3]).toBeCloseTo(JIT_MPE_CALIBRATION.global[3]);
  });

  it('applies the threshold logit + bias >= 0 per head', () => {
    const bias = buildBiasMatrix();
    const logits = new Float32Array(440).fill(-10);
    const c4 = 60 - 21;
    logits[c4 * 5 + 2] = -bias[c4 * 5 + 2];
    logits[c4 * 5 + 2 + 5] = -bias[c4 * 5 + 2 + 5] - 0.01;
    const scores = headScores(logits, bias, 2, 5);
    expect(scores[c4]).toBeGreaterThanOrEqual(0);
    expect(scores[c4 + 1]).toBeLessThan(0);
  });

  it('maps deadlines to the paper head selection', () => {
    expect(resolveDeadlineHead(0)).toEqual({ deadlineMs: 0, headIndex: 0, delayFrames: 0 });
    expect(resolveDeadlineHead(50)).toEqual({ deadlineMs: 50, headIndex: 2, delayFrames: 2 });
    expect(resolveDeadlineHead(55)).toMatchObject({ deadlineMs: 50, delayFrames: 2 });
    expect(resolveDeadlineHead(100)).toMatchObject({ delayFrames: 4 });
    expect(resolveDeadlineHead(200)).toMatchObject({ headIndex: 4, delayFrames: 8 });
    expect(resolveDeadlineHead(Number.NaN)).toMatchObject({ deadlineMs: 50 });
  });
});
