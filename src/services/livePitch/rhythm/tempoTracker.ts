// Tempo and beat position from an onset strength curve, whatever produced it.
//
// Tempo: an autocorrelation with a fading memory of a few seconds; a tempo
// scores by how well the curve repeats after one, two, three and four beats.
// The running tempo is kept until another one is clearly better for a while,
// which avoids jumps between half and double tempo.
// Beat: a clock runs at that tempo and is pulled gently towards the phase at
// which the last eight beats line up with the onsets. It keeps running through
// breaks and stops after a longer silence.

export interface TempoState {
  locked: boolean;
  /** 0 until locked. */
  bpm: number;
  /** How well the onsets repeat at this tempo, 0..1. */
  confidence: number;
  /** Beats since the clock started; the fraction is the beat phase. Never runs backwards. */
  position: number;
}

export const TEMPO_MIN_BPM = 60;
export const TEMPO_MAX_BPM = 200;

export interface TempoTrackerOptions {
  frameRate: number;
  /** How late the onset curve is, plus how far ahead the beat should fire (seconds). */
  leadSeconds: number;
}

/** Memory of the autocorrelation. */
const MEMORY_SECONDS = 3;
const BEATS_COMPARED = 4;
/** Most music sits around this tempo; far away a tempo has to repeat better to win. */
const PREFERRED_BPM = 125;
const PREFERENCE_OCTAVES = 1;
const TEMPO_STEP = 1.01;

const EVALUATE_SECONDS = 0.1;
const LOCK_CONFIDENCE = 0.34;
const UNLOCK_CONFIDENCE = 0.16;
const UNLOCK_SECONDS = 4;
/** Onsets heard before a tempo can lock. */
const LOCK_ONSETS = 5;
/** A tempo within this ratio is the same tempo drifting. */
const SAME_TEMPO = 1.045;
const SWITCH_ADVANTAGE = 1.18;
const SWITCH_SECONDS = 0.8;
/** Half and double tempo fit the same music, so that change needs more. */
const OCTAVE_ADVANTAGE = 1.5;
const OCTAVE_SECONDS = 5;
const PHASE_BEATS = 8;
const PHASE_FADE = 0.86;
const PHASE_JUMP_ADVANTAGE = 1.3;
const PHASE_JUMP_SECONDS = 1.2;
/** Onset strength that counts as an onset for the hold times. */
const ONSET = 0.3;
const HOLD_SILENT_SECONDS = 3;
const HOLD_NO_ONSET_SECONDS = 9;

export class TempoTracker {
  private readonly rate: number;
  private readonly lead: number;
  private readonly forget: number;
  private readonly maxLag: number;
  private readonly correlation: Float64Array;
  private readonly curve: Float32Array;
  private readonly mask: number;
  private readonly periods: number[] = [];
  private readonly preference: number[] = [];
  private readonly evaluateEvery: number;
  private time = 0;
  private mean = 0;
  private period = 0;
  /** Beats since the clock started. */
  position = 0;
  /** Phase correction still to apply, in beats. */
  private correction = 0;
  private confidence = 0;
  private onsets = 0;
  private above = false;
  private sinceOnset = 1e9;
  private silentFor = 0;
  private weakFor = 0;
  private challengerFor = 0;
  private challenger = 0;
  private offPhaseFor = 0;
  private readonly state: TempoState = { locked: false, bpm: 0, confidence: 0, position: 0 };

  constructor({ frameRate, leadSeconds }: TempoTrackerOptions) {
    this.rate = frameRate;
    this.lead = leadSeconds * frameRate;
    this.forget = Math.exp(-1 / (MEMORY_SECONDS * frameRate));
    const longest = (60 / TEMPO_MIN_BPM) * frameRate;
    this.maxLag = Math.ceil(longest * BEATS_COMPARED) + 3;
    this.correlation = new Float64Array(this.maxLag + 1);
    const size = 2 ** Math.ceil(Math.log2(longest * (PHASE_BEATS + 2)));
    this.curve = new Float32Array(size);
    this.mask = size - 1;
    for (let bpm = TEMPO_MIN_BPM; bpm <= TEMPO_MAX_BPM; bpm *= TEMPO_STEP) {
      this.periods.push((60 / bpm) * frameRate);
      this.preference.push(Math.exp(-0.5 * (Math.log2(bpm / PREFERRED_BPM) / PREFERENCE_OCTAVES) ** 2));
    }
    this.evaluateEvery = Math.round(EVALUATE_SECONDS * frameRate);
  }

  reset(): void {
    this.correlation.fill(0);
    this.curve.fill(0);
    this.mean = 0;
    this.onsets = 0;
    this.above = false;
    this.sinceOnset = 1e9;
    this.unlock();
  }

  /** One frame of onset strength (about 0..1); `silent` when the source makes no sound. */
  push(onset: number, silent: boolean): TempoState {
    const { curve, mask, correlation, time, forget } = this;
    this.mean += (onset - this.mean) * (0.6 / this.rate);
    const value = onset - this.mean;
    curve[time & mask] = value;
    if (this.onsets > 0) {
      for (let lag = 0; lag <= this.maxLag; lag += 1) {
        correlation[lag] = correlation[lag] * forget + value * curve[(time - lag) & mask];
      }
    }
    this.sinceOnset += 1;
    if (onset >= ONSET) {
      if (!this.above) this.onsets += 1;
      this.above = true;
      this.sinceOnset = 0;
    } else if (onset < ONSET * 0.6) this.above = false;
    this.silentFor = silent ? this.silentFor + 1 : 0;

    if (this.period > 0) {
      // Phase corrections only bend the clock: it runs at half to one and a half speed.
      const step = 1 / this.period;
      const bend = Math.max(-0.5 * step, Math.min(0.5 * step, (this.correction * 15) / this.rate));
      this.correction -= bend;
      this.position += step + bend;
    }
    this.time = time + 1;
    const holdOver = this.silentFor > HOLD_SILENT_SECONDS * this.rate || this.sinceOnset > HOLD_NO_ONSET_SECONDS * this.rate;
    if (holdOver && this.onsets > 0) this.reset();
    else if (this.time % this.evaluateEvery === 0 && this.sinceOnset < 2 * this.rate) this.evaluate();

    const { state } = this;
    state.locked = this.period > 0;
    state.bpm = state.locked ? (60 * this.rate) / this.period : 0;
    state.confidence = state.locked ? this.confidence : 0;
    state.position = this.position;
    return state;
  }

  private unlock(): void {
    this.period = 0;
    this.position = 0;
    this.correction = 0;
    this.confidence = 0;
    this.weakFor = 0;
    this.challengerFor = 0;
    this.offPhaseFor = 0;
  }

  private correlationAt(lag: number): number {
    const i = Math.floor(lag);
    const t = lag - i;
    return this.correlation[i] * (1 - t) + this.correlation[i + 1] * t;
  }

  /** Mean repetition after 1..4 beats, 1 = perfect. */
  private repetition(period: number): number {
    let sum = 0;
    for (let beat = 1; beat <= BEATS_COMPARED; beat += 1) sum += this.correlationAt(period * beat);
    return sum / BEATS_COMPARED / (this.correlation[0] + 1e-9);
  }

  /** Exact period near `period`, from the correlation peak four beats back. */
  private refine(period: number): number {
    let best = period;
    let bestScore = -Infinity;
    for (let factor = 0.98; factor <= 1.0201; factor += 0.002) {
      const score = this.repetition(period * factor);
      if (score > bestScore) {
        bestScore = score;
        best = period * factor;
      }
    }
    return Math.min(best, (this.maxLag - 2) / BEATS_COMPARED);
  }

  private evaluate(): void {
    let best = 0;
    let bestScore = 0;
    let currentScore = 0;
    this.periods.forEach((period, i) => {
      const score = this.repetition(period) * this.preference[i];
      if (score > bestScore) {
        bestScore = score;
        best = period;
      }
      if (this.period > 0 && Math.max(period / this.period, this.period / period) < SAME_TEMPO) currentScore = Math.max(currentScore, score);
    });
    const seconds = this.evaluateEvery / this.rate;
    if (this.period === 0) {
      if (this.onsets < LOCK_ONSETS || best === 0) return;
      const period = this.refine(best);
      this.confidence = this.repetition(period);
      if (this.confidence < LOCK_CONFIDENCE) return;
      this.period = period;
      this.position = this.phaseNow(this.alignment().best);
      return;
    }

    const same = Math.max(best / this.period, this.period / best) < SAME_TEMPO;
    const octaves = best > 0 ? Math.abs(Math.log2(best / this.period)) : 0;
    const octave = Math.abs(octaves - 1) < 0.07;
    if (!same && best > 0 && bestScore > currentScore * (octave ? OCTAVE_ADVANTAGE : SWITCH_ADVANTAGE)) {
      const steady = Math.max(best / this.challenger, this.challenger / best) < SAME_TEMPO;
      this.challengerFor = steady ? this.challengerFor + seconds : 0;
      this.challenger = best;
      if (this.challengerFor >= (octave ? OCTAVE_SECONDS : SWITCH_SECONDS)) {
        this.period = this.refine(best);
        this.challengerFor = 0;
        this.jumpTo(this.alignment().best);
      }
    } else {
      this.challengerFor = 0;
      if (currentScore > 0) this.period += (this.refine(this.period) - this.period) * 0.25;
    }
    const confidence = Math.max(0, this.repetition(this.period));
    this.confidence += (confidence - this.confidence) * 0.2;
    this.weakFor = this.confidence < UNLOCK_CONFIDENCE ? this.weakFor + seconds : 0;
    if (this.weakFor > UNLOCK_SECONDS) {
      this.unlock();
      return;
    }
    this.followPhase(seconds);
  }

  /** How well the last beats line up when the newest one was `age` frames ago, for every age. */
  private alignment(): { best: number; bestScore: number; near: number; nearScore: number } {
    const { curve, mask, time, period } = this;
    const expected = this.expectedAge();
    const result = { best: 0, bestScore: -Infinity, near: expected, nearScore: -Infinity };
    const window = period * 0.12;
    for (let age = 0; age < period; age += 1) {
      let score = 0;
      let weight = 1;
      for (let beat = 0; beat < PHASE_BEATS; beat += 1) {
        const at = age + beat * period;
        const i = Math.floor(at);
        const t = at - i;
        score += weight * (curve[(time - 1 - i) & mask] * (1 - t) + curve[(time - 2 - i) & mask] * t);
        weight *= PHASE_FADE;
      }
      if (score > result.bestScore) {
        result.bestScore = score;
        result.best = age;
      }
      const distance = Math.abs(this.wrap(age - expected));
      if (distance <= window && score > result.nearScore) {
        result.nearScore = score;
        result.near = age;
      }
    }
    return result;
  }

  private followPhase(seconds: number): void {
    const { best, bestScore, near, nearScore } = this.alignment();
    if (bestScore > Math.max(0, nearScore) * PHASE_JUMP_ADVANTAGE) {
      this.offPhaseFor += seconds;
      if (this.offPhaseFor >= PHASE_JUMP_SECONDS) this.jumpTo(best);
      return;
    }
    this.offPhaseFor = 0;
    this.correction = (0.35 * this.wrap(near - this.expectedAge())) / this.period;
  }

  private jumpTo(age: number): void {
    this.offPhaseFor = 0;
    this.correction = 0;
    const phase = this.phaseNow(age);
    const current = this.position % 1;
    this.position += phase >= current ? phase - current : phase - current + 1;
  }

  /** Beat phase now when the onset of the newest beat was seen `age` frames ago. */
  private phaseNow(age: number): number {
    return ((age + this.lead) / this.period) % 1;
  }

  /** Age in frames at which the running clock expects the newest beat's onset. */
  private expectedAge(): number {
    const age = (this.position % 1) * this.period - this.lead;
    return ((age % this.period) + this.period) % this.period;
  }

  private wrap(frames: number): number {
    return frames - Math.round(frames / this.period) * this.period;
  }
}
