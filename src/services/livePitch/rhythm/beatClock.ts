// Beat and bar position "now" from the beat and downbeat probabilities of the
// beat model. The probabilities arrive in late batches of 20 ms frames; the
// clock runs on between them, so lateness does not delay the beat.

import { TempoTracker } from './tempoTracker';

export interface BeatClockState {
  running: boolean;
  bpm: number;
  /** 0..1: how regular the beats are. */
  confidence: number;
  /** Beats since the clock started, for the present moment; never runs backwards. */
  position: number;
  /** Which beat of four is the "one" (0..3). */
  downbeat: number;
}

const FRAME_RATE = 50;
const BEATS_PER_BAR = 4;
/** Evidence for the "one" fades to a third in about ten beats. */
const BAR_MEMORY_BEATS = 10;
const BAR_ADVANTAGE = 1.3;
/** Share of a beat around it in which downbeat probability counts. */
const BEAT_WINDOW = 0.2;

export class BeatClock {
  private readonly lead: number;
  private readonly tempo: TempoTracker;
  private readonly bars = new Float64Array(BEATS_PER_BAR);
  private last = 0;
  private wasRunning = false;
  private readonly state: BeatClockState = { running: false, bpm: 0, confidence: 0, position: 0, downbeat: 0 };

  /** `leadSeconds`: age of a beat when its probability peaks, plus how far ahead the clock shall run. */
  constructor(leadSeconds: number) {
    this.lead = leadSeconds;
    this.tempo = new TempoTracker({ frameRate: FRAME_RATE, leadSeconds });
  }

  reset(): void {
    this.tempo.reset();
    this.pushFrame(0, 0, true);
  }

  /** One 20 ms frame of model output (probabilities). */
  pushFrame(beat: number, downbeat: number, silent: boolean): void {
    const { state, bars } = this;
    const tempo = this.tempo.push(beat, silent);
    if (tempo.locked !== this.wasRunning) {
      this.wasRunning = tempo.locked;
      bars.fill(0);
      this.last = 0;
      state.downbeat = 0;
    }
    state.running = tempo.locked;
    state.bpm = tempo.bpm;
    state.confidence = tempo.confidence;
    state.position = tempo.position;
    if (!tempo.locked) return;
    const beatsPerSecond = tempo.bpm / 60;
    const heard = tempo.position - this.lead * beatsPerSecond;
    const nearest = Math.round(heard);
    const fade = Math.exp(-beatsPerSecond / FRAME_RATE / BAR_MEMORY_BEATS);
    for (let i = 0; i < BEATS_PER_BAR; i += 1) bars[i] *= fade;
    if (nearest >= 0 && Math.abs(heard - nearest) < BEAT_WINDOW) bars[nearest % BEATS_PER_BAR] += downbeat;
    const best = bars.indexOf(Math.max(...bars));
    if (bars[best] > bars[state.downbeat] * BAR_ADVANTAGE + 0.2) state.downbeat = best;
  }

  /** State `ahead` seconds after the newest frame. The returned object is reused. */
  now(ahead: number): BeatClockState {
    const { state } = this;
    if (!state.running) {
      state.position = 0;
      return state;
    }
    this.last = Math.max(this.last, this.tempo.position + (ahead * state.bpm) / 60);
    state.position = this.last;
    return state;
  }
}
