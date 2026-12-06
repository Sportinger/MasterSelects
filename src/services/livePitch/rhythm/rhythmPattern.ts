// Sixteenth-note pattern of the drum hits, locked to the beat position. Steps
// are counted from the start of the clock, so what repeats after a bar repeats
// whichever beat is the "one".

import { DRUMS, type Drum } from './drumHitDetector';

export const PATTERN_STEPS = 16;
const STEPS_PER_BEAT = 4;
const BARS_COMPARED = 4;
/** Bars (of the last four) that must have the hit; with fewer bars heard, all of them, at least two. */
const BARS_NEEDED = 3;
const HISTORY = PATTERN_STEPS * (BARS_COMPARED + 2);
/** How strongly a drum shows in the groove pulse. */
const WEIGHT: Record<Drum, number> = { kick: 1, snare: 0.8, hat: 0.35 };

export class RhythmPattern {
  private readonly strengths = new Float32Array(HISTORY * DRUMS.length);
  /** Newest step whose column is in use. */
  private newest = -1;

  reset(): void {
    this.strengths.fill(0);
    this.newest = -1;
  }

  /** A hit at `position` (beats). */
  addHit(drum: Drum, position: number, strength: number): void {
    const step = Math.round(position * STEPS_PER_BEAT);
    if (step < 0) return;
    this.openSteps(step);
    if (step <= this.newest - HISTORY) return;
    const index = this.index(step, DRUMS.indexOf(drum));
    this.strengths[index] = Math.max(this.strengths[index], strength);
  }

  /** Strength 0..1 of the learned groove at the step that contains `position`. */
  groove(position: number): number {
    const step = Math.floor(position * STEPS_PER_BEAT);
    this.openSteps(step);
    const bars = Math.min(BARS_COMPARED, Math.floor(step / PATTERN_STEPS));
    if (bars < 2) return 0;
    let strongest = 0;
    DRUMS.forEach((drum, row) => {
      let count = 0;
      let sum = 0;
      for (let bar = 1; bar <= bars; bar += 1) {
        const strength = this.strengths[this.index(step - bar * PATTERN_STEPS, row)];
        if (strength > 0) count += 1;
        sum += strength;
      }
      if (count >= Math.min(bars, BARS_NEEDED)) strongest = Math.max(strongest, (WEIGHT[drum] * sum) / count);
    });
    return strongest;
  }

  /** The last 16 steps as [drum][column], 0..255, column 0 = the "one" (`downbeat` 0..3). */
  lastBar(position: number, downbeat: number): Uint8Array {
    const grid = new Uint8Array(DRUMS.length * PATTERN_STEPS);
    const step = Math.floor(position * STEPS_PER_BEAT);
    for (let s = Math.max(0, step - PATTERN_STEPS + 1); s <= step; s += 1) {
      const column = patternColumn(s, downbeat);
      for (let row = 0; row < DRUMS.length; row += 1) {
        grid[row * PATTERN_STEPS + column] = s <= this.newest ? Math.round(this.strengths[this.index(s, row)] * 255) : 0;
      }
    }
    return grid;
  }

  private openSteps(step: number): void {
    const first = Math.max(this.newest + 1, step - HISTORY + 1);
    for (let s = first; s <= step; s += 1) {
      for (let row = 0; row < DRUMS.length; row += 1) this.strengths[this.index(s, row)] = 0;
    }
    this.newest = Math.max(this.newest, step);
  }

  private index(step: number, row: number): number {
    return (step % HISTORY) * DRUMS.length + row;
  }
}

export function patternColumn(step: number, downbeat: number): number {
  return (step - downbeat * STEPS_PER_BEAT + PATTERN_STEPS) % PATTERN_STEPS;
}
