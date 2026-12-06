// Rhythm analysis of one source: puts the independent parts together (spectrum,
// drum hits, band levels, beat clock, pattern) and turns them into the values
// that Live Notes sends. Runs on 294-sample steps (6.7 ms) at 44.1 kHz.

import { BandLevelMeter } from './bandLevels';
import { BeatClock } from './beatClock';
import { BEAT_MEL_DELAY_SECONDS } from './beatMel';
import { DRUM_DELAY_SECONDS, DRUMS, DrumHitDetector, type Drum } from './drumHitDetector';
import { HitEnvelope } from './hitEnvelope';
import { patternColumn, RhythmPattern } from './rhythmPattern';
import { RHYTHM_FRAME_RATE, RhythmSpectrum } from './rhythmSpectrum';

export interface LiveRhythmFrame {
  /** Envelopes and levels 0..1. */
  kick: number;
  snare: number;
  hat: number;
  bass: number;
  mids: number;
  highs: number;
  beat: number;
  pattern: number;
  /** 0..1 ramps; 0 without a beat. */
  beatPhase: number;
  barPhase: number;
  /** 0 without a beat. */
  bpm: number;
  confidence: number;
  /** Last bar of kick, snare, hat (3 x 16, 0..255); null when it did not change. */
  grid: Uint8Array | null;
  /** Column of the grid that plays now, -1 without a beat. */
  step: number;
  /** A hit, a beat or a groove step starts here: worth sending at once. */
  urgent: boolean;
}

/** One 20 ms frame of the beat model. */
export interface BeatModelFrame {
  beat: number;
  downbeat: number;
  silent: boolean;
}

const STEP_SECONDS = 1 / RHYTHM_FRAME_RATE;
/** The model's probability peaks this long after a beat reached us (measured on clips with known beats). */
const BEAT_PEAK_DELAY = BEAT_MEL_DELAY_SECONDS + 0.005;
/** Run ahead by the usual way from the sound card to the parameter. */
const BEAT_AHEAD = 0.012;
/** Stop running on when the model has not answered for this long. */
const BEAT_STALE_SECONDS = 2;

export class LiveRhythmAnalyzer {
  private readonly spectrum = new RhythmSpectrum();
  private readonly drums = new DrumHitDetector();
  private readonly bands = new BandLevelMeter();
  private readonly clock = new BeatClock(BEAT_PEAK_DELAY + BEAT_AHEAD);
  private readonly pattern = new RhythmPattern();
  private readonly envelopes: Record<Drum | 'beat' | 'pattern', HitEnvelope> = {
    kick: new HitEnvelope(), snare: new HitEnvelope(), hat: new HitEnvelope(), beat: new HitEnvelope(), pattern: new HitEnvelope(),
  };
  /** Steps heard, and how many of them the beat model has answered. */
  private steps = 0;
  private beatSteps = 0;
  private lastSixteenth = -1;
  private gridDirty = true;

  reset(): void {
    this.spectrum.reset();
    this.drums.reset();
    this.bands.reset();
    this.resetBeat();
    Object.values(this.envelopes).forEach((envelope) => envelope.reset());
  }

  resetBeat(): void {
    this.clock.reset();
    this.pattern.reset();
    this.lastSixteenth = -1;
    this.gridDirty = true;
  }

  /** Steps heard so far; goes with each hop to the beat model and comes back with its answer. */
  get stepCount(): number {
    return this.steps;
  }

  /** Answer of the beat model; the last frame ends at `stepCount`. */
  pushBeatFrames(frames: readonly BeatModelFrame[], stepCount: number): void {
    this.beatSteps = stepCount;
    for (const { beat, downbeat, silent } of frames) this.clock.pushFrame(beat, downbeat, silent);
  }

  /** 294 new samples from `offset`. */
  push(samples: Float32Array, offset = 0): LiveRhythmFrame {
    const { envelopes, pattern } = this;
    this.steps += 1;
    const spectrum = this.spectrum.push(samples, offset);
    this.bands.push(spectrum);
    const { hits } = this.drums.push(spectrum);
    Object.values(envelopes).forEach((envelope) => envelope.advance(STEP_SECONDS));

    const ahead = (this.steps - this.beatSteps) * STEP_SECONDS;
    if (ahead > BEAT_STALE_SECONDS && this.lastSixteenth >= 0) this.resetBeat();
    const { running, bpm, confidence, position, downbeat } = this.clock.now(ahead);
    let urgent = false;
    for (const drum of DRUMS) {
      if (hits[drum] === 0) continue;
      urgent = true;
      envelopes[drum].hit(hits[drum]);
      if (running) {
        pattern.addHit(drum, position - ((DRUM_DELAY_SECONDS + BEAT_AHEAD) * bpm) / 60, hits[drum]);
        this.gridDirty = true;
      }
    }

    const sixteenth = running ? Math.floor(position * 4) : -1;
    if (sixteenth !== this.lastSixteenth) {
      if (!running) pattern.reset();
      else if (this.lastSixteenth >= 0) {
        if (Math.floor(sixteenth / 4) !== Math.floor(this.lastSixteenth / 4)) {
          envelopes.beat.hit(1);
          urgent = true;
        }
        const groove = pattern.groove(position);
        if (groove > 0) {
          envelopes.pattern.hit(groove);
          urgent = true;
        }
      }
      this.lastSixteenth = sixteenth;
      this.gridDirty = true;
    }
    const grid = this.gridDirty ? pattern.lastBar(position, downbeat) : null;
    this.gridDirty = false;
    return {
      kick: envelopes.kick.value,
      snare: envelopes.snare.value,
      hat: envelopes.hat.value,
      ...this.bands.levels(),
      beat: envelopes.beat.value,
      pattern: envelopes.pattern.value,
      beatPhase: position % 1,
      barPhase: ((position - downbeat + 4) % 4) / 4,
      bpm,
      confidence,
      grid,
      step: running ? patternColumn(sixteenth, downbeat) : -1,
      urgent,
    };
  }
}
