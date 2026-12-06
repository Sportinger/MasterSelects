// Finds one taught part in the live notes: a local alignment (subsequence DTW
// with a score instead of a cost). Every place in the part can be a start; the
// tempo may be half to double. A similar tick adds to the score of its path, a
// different one takes away, so the score is the matched music in seconds.

import { PART_OVERSAMPLING, PART_TICKS_PER_SECOND, type PartTick } from './partFeatures';

/** Weight of the pitch classes in the similarity; the rest compares the keys themselves. */
const CHROMA = 0.2;
/** Similarity above which a tick speaks for the part. */
const SIMILAR = 0.75;
/** Price in live ticks of moving on by 1, 2, 3 or 4 ticks of the part: half to double tempo. */
const STEP_PRICE = [0.1, 0, 0.1, 0.2];
/** A tick without a new attack counts this much: a long chord alone proves little. */
const HELD_TICK = 0.4;
/** The part may start over from its last second, for a price in ticks. */
const LOOP_TICKS = 10 * PART_OVERSAMPLING;
const LOOP_PRICE = 2;
/** A path forgets with this time constant in ticks, so a part that ends lets go in time. */
const MEMORY_TICKS = 50;
const KEEP = 1 - 1 / MEMORY_TICKS;
/** A path this close to the best one is as good: the position keeps to it. */
const AS_GOOD = 0.85;

export class PartMatcher {
  private readonly ticks: readonly PartTick[];
  /** Scores in live ticks of the paths that end at each tick of the part, now and one live tick ago. */
  private scores: Float32Array;
  private last: Float32Array;
  private place = -1;
  /** Best path score in seconds of matched music. */
  score = 0;

  constructor(ticks: readonly PartTick[]) {
    this.ticks = ticks;
    this.scores = new Float32Array(ticks.length);
    this.last = new Float32Array(ticks.length);
  }

  /** 0..1 through the part. */
  get position(): number {
    return this.ticks.length > 1 ? Math.max(0, this.place) / (this.ticks.length - 1) : 0;
  }

  reset(): void {
    this.scores.fill(0);
    this.place = -1;
    this.score = 0;
  }

  push(tick: PartTick): void {
    const { ticks } = this;
    [this.scores, this.last] = [this.last, this.scores];
    const { scores, last } = this;
    const sounding: number[] = [];
    tick.keys.forEach((weight, key) => { if (weight > 0) sounding.push(key); });
    const weight = tick.attacks > 0 ? 1 : HELD_TICK;
    let loop = 0;
    for (let i = Math.max(0, ticks.length - LOOP_TICKS); i < ticks.length; i += 1) loop = Math.max(loop, KEEP * last[i] - LOOP_PRICE);
    let best = 0;
    for (let i = 0; i < ticks.length; i += 1) {
      let keys = 0;
      let chroma = 0;
      for (const key of sounding) keys += tick.keys[key] * ticks[i].keys[key];
      for (let pc = 0; pc < 12; pc += 1) chroma += tick.chroma[pc] * ticks[i].chroma[pc];
      const over = CHROMA * chroma + (1 - CHROMA) * keys - SIMILAR;
      const gain = weight * (over >= 0 ? over / (1 - SIMILAR) : over / SIMILAR);
      // A path starts here, or goes on from one of the ticks before.
      let before = i < PART_OVERSAMPLING ? loop : 0;
      for (let step = 1; step <= STEP_PRICE.length && step <= i; step += 1) {
        before = Math.max(before, KEEP * last[i - step] - STEP_PRICE[step - 1]);
      }
      scores[i] = Math.max(0, before + gain);
      best = Math.max(best, scores[i]);
    }
    this.score = best / PART_TICKS_PER_SECOND;
    this.follow(best);
  }

  /**
   * The position moves on from where it was while that path is about as good as the best
   * one. Otherwise it jumps to the first good path: a repeated phrase counts as its first time.
   */
  private follow(best: number): void {
    const { scores } = this;
    if (best <= 0) return;
    const good = best * AS_GOOD;
    const peak = (from: number, to: number) => {
      let at = Math.max(0, from);
      for (let i = at; i <= Math.min(scores.length - 1, to); i += 1) if (scores[i] > scores[at]) at = i;
      return at;
    };
    if (this.place >= 0) {
      const near = peak(this.place - PART_OVERSAMPLING, this.place + 3 * PART_OVERSAMPLING);
      if (scores[near] >= good) {
        this.place = Math.max(this.place, near);
        return;
      }
    }
    const first = scores.findIndex((score) => score >= good);
    this.place = peak(first, first + 5 * PART_OVERSAMPLING);
  }
}
