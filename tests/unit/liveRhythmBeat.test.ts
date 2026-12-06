// @vitest-environment node
// Beat clock, pattern and the assembled rhythm analysis, driven by beat
// probabilities of known tempos (the model itself: liveBeatModel.test.ts).

import { describe, expect, it } from 'vitest';
import { BeatClock } from '../../src/services/livePitch/rhythm/beatClock';
import { HitEnvelope } from '../../src/services/livePitch/rhythm/hitEnvelope';
import { LiveRhythmAnalyzer } from '../../src/services/livePitch/rhythm/liveRhythmAnalyzer';
import { RHYTHM_RATE, RHYTHM_STEP } from '../../src/services/livePitch/rhythm/rhythmSpectrum';
import { RhythmPattern } from '../../src/services/livePitch/rhythm/rhythmPattern';
import { renderRhythmClip } from '../helpers/rhythmTestAudio';

const LEAD = 0.04;

/** Probability of a beat every `period` seconds; the curve peaks LEAD late, as the model's does. */
function probability(time: number, period: number, start = 0): number {
  const distance = Math.abs(((time - start - LEAD + period / 2) % period + period) % period - period / 2);
  return Math.max(0, 0.95 - distance / 0.035);
}

function runClock(clock: BeatClock, from: number, seconds: number, bpm: number, downbeatAt = 0): { bpm: number[]; beats: number[] } {
  const period = 60 / bpm;
  const result = { bpm: [] as number[], beats: [] as number[] };
  let last = Math.floor(clock.now(0).position);
  for (let f = 1; f <= seconds * 50; f += 1) {
    const time = f / 50;
    const beat = bpm > 0 ? probability(time, period) : 0;
    clock.pushFrame(beat, bpm > 0 ? probability(time, period * 4, downbeatAt * period) : 0, bpm === 0);
    const state = clock.now(0);
    if (state.running && Math.floor(state.position) > last) result.beats.push(from + time);
    last = Math.floor(state.position);
    result.bpm.push(state.bpm);
  }
  return result;
}

describe('BeatClock', () => {
  it.each([70, 90, 120, 128, 174])('locks to %i BPM within four seconds and stays on the beat', (bpm) => {
    const { beats, bpm: tempos } = runClock(new BeatClock(LEAD), 0, 20, bpm);
    expect(tempos[4.5 * 50]).toBeGreaterThan(0);
    for (const tempo of tempos.slice(6 * 50)) expect(Math.abs(tempo - bpm) / bpm).toBeLessThan(0.015);
    const period = 60 / bpm;
    for (const beat of beats.filter((time) => time > 6)) {
      expect(Math.abs(beat - Math.round(beat / period) * period)).toBeLessThan(0.035);
    }
  });

  it('follows a tempo change', () => {
    const clock = new BeatClock(LEAD);
    runClock(clock, 0, 12, 120);
    const { bpm } = runClock(clock, 12, 10, 140);
    expect(bpm[6 * 50]).toBeGreaterThan(137);
    expect(bpm.at(-1)).toBeLessThan(143);
  });

  it('runs through a short break and stops after a longer silence', () => {
    const clock = new BeatClock(LEAD);
    runClock(clock, 0, 10, 120);
    expect(runClock(clock, 10, 2, 0).beats.length).toBeGreaterThanOrEqual(3);
    runClock(clock, 12, 2, 0);
    expect(clock.now(0)).toMatchObject({ running: false, bpm: 0, position: 0 });
  });

  it('finds the "one"', () => {
    const clock = new BeatClock(LEAD);
    runClock(clock, 0, 16, 120, 2);
    // The clip ends on a multiple of eight seconds: beat 2 of 4 is the downbeat, two beats from now.
    const { position, downbeat } = clock.now(0);
    expect(((Math.round(position) - downbeat) % 4 + 4) % 4).toBe(2);
  });
});

describe('RhythmPattern', () => {
  it('learns what repeats and forgets a one-off hit', () => {
    const pattern = new RhythmPattern();
    for (let bar = 0; bar < 4; bar += 1) {
      pattern.addHit('kick', bar * 4, 1);
      pattern.addHit('snare', bar * 4 + 1.02, 0.9);
    }
    pattern.addHit('kick', 14.5, 1);
    expect(pattern.groove(16.01)).toBeCloseTo(1);
    expect(pattern.groove(16.5)).toBe(0);
    expect(pattern.groove(17.1)).toBeCloseTo(0.72);
    expect(pattern.groove(18.5)).toBe(0);
  });
});

describe('HitEnvelope', () => {
  it('jumps to the strength and is back at 0 after 220 ms', () => {
    const envelope = new HitEnvelope();
    envelope.hit(0.8);
    expect(envelope.value).toBeCloseTo(0.8);
    envelope.advance(0.1);
    expect(envelope.value).toBeGreaterThan(0.1);
    expect(envelope.value).toBeLessThan(0.4);
    envelope.advance(0.125);
    expect(envelope.value).toBe(0);
  });
});

describe('LiveRhythmAnalyzer', () => {
  it('shows the bar as a grid and pulses the learned groove, with late answers of the beat model', () => {
    const bpm = 120;
    const clip = renderRhythmClip({ bpm, bars: 10, kick: 'x.....x.x.......', snare: '....x.......x...' });
    const analyzer = new LiveRhythmAnalyzer();
    const delayed: Array<{ due: number; run: () => void }> = [];
    let frame = analyzer.push(clip.audio);
    let grid = frame.grid;
    let last = 0;
    const pulses: number[] = [];
    for (let step = 1; (step + 1) * RHYTHM_STEP <= clip.audio.length; step += 1) {
      const time = ((step + 1) * RHYTHM_STEP) / RHYTHM_RATE;
      if ((step + 1) % 12 === 0) {
        const frames = [3, 2, 1, 0].map((age) => ({
          beat: probability(time - age * 0.02 + 0.012, 0.5),
          downbeat: probability(time - age * 0.02 + 0.012, 2),
          silent: false,
        }));
        const count = analyzer.stepCount + 1;
        delayed.push({ due: step + 4, run: () => analyzer.pushBeatFrames(frames, count) });
      }
      while (delayed.length && delayed[0].due <= step) delayed.shift()!.run();
      frame = analyzer.push(clip.audio, step * RHYTHM_STEP);
      if (time < 19.7) grid = frame.grid ?? grid;
      if (frame.pattern > last + 0.2 && time > 14) pulses.push(Math.round((time % 2) * 8) % 16);
      last = frame.pattern;
    }
    expect(frame.bpm).toBeCloseTo(bpm, -0.5);
    const row = (drum: number) => Array.from({ length: 16 }, (_, i) => (grid![drum * 16 + i] ? 'x' : '.')).join('');
    expect(row(0)).toBe('x.....x.x.......');
    expect(row(1)).toBe('....x.......x...');
    expect([...new Set(pulses)].toSorted((a, b) => a - b)).toEqual([0, 4, 6, 8, 12]);
  });
});
