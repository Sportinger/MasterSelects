// Kick, snare and hi-hat hits from rhythm spectra. Band energies of the last
// 67 ms and the sustained level behind them (drumFeatures.ts) go through a small
// classifier (drumNet.ts) that says whether a drum started about 20 ms ago. It
// knows basses, chords and voices as "no drum". A hit's strength is its level
// compared with the recent hits of the same drum, so it does not depend on how
// loud the source is.

import { DRUM_INPUTS, DrumFeatures } from './drumFeatures';
import { DrumNet } from './drumNet';
import { DRUM_NET_LAYERS } from './drumNetWeights';
import { RHYTHM_FRAME_RATE, type RhythmSpectrumFrame } from './rhythmSpectrum';

export const DRUMS = ['kick', 'snare', 'hat'] as const;
export type Drum = (typeof DRUMS)[number];

export interface DrumDetection {
  /** Strength 0..1 of a hit reported in this frame, 0 = none. */
  hits: Record<Drum, number>;
  /** Classifier output 0..1 of this frame. */
  scores: Record<Drum, number>;
}

/** A hit reads about this long after its start. */
export const DRUM_DELAY_SECONDS = 0.02;

const THRESHOLD: Record<Drum, number> = { kick: 0.7, snare: 0.7, hat: 0.4 };
/** The score has to fall below this share of the threshold before the next hit. */
const REARM = 0.6;
/** Frames between two hits of a drum (sixteenths at 200 BPM are 11 apart). */
const REFRACTORY: Record<Drum, number> = { kick: 11, snare: 10, hat: 9 };
const MEMORY = Math.exp(-1 / (8 * RHYTHM_FRAME_RATE));
/** Weakest strength, for a hit far below the recent ones. */
const SOFTEST = 0.3;

class DrumState {
  armed = true;
  since = 1e9;
  reference = 0;
  /** Highest level of the last frames. */
  level = 0;
}

export class DrumHitDetector {
  private readonly features = new DrumFeatures();
  private readonly net = new DrumNet(DRUM_NET_LAYERS);
  private readonly input = new Float32Array(DRUM_INPUTS);
  private states: Record<Drum, DrumState> = { kick: new DrumState(), snare: new DrumState(), hat: new DrumState() };
  private readonly result: DrumDetection = {
    hits: { kick: 0, snare: 0, hat: 0 },
    scores: { kick: 0, snare: 0, hat: 0 },
  };

  reset(): void {
    this.features.reset();
    this.states = { kick: new DrumState(), snare: new DrumState(), hat: new DrumState() };
  }

  /** The returned object is reused by the next call. */
  push(spectrum: RhythmSpectrumFrame): DrumDetection {
    const { features, result } = this;
    features.push(spectrum);
    const silent = features.silent;
    let scores: Float32Array | null = null;
    if (!silent) {
      features.write(this.input);
      scores = this.net.run(this.input);
    }
    DRUMS.forEach((drum, index) => {
      const state = this.states[drum];
      const score = scores ? scores[index] : 0;
      result.scores[drum] = score;
      result.hits[drum] = 0;
      state.since += 1;
      state.reference *= MEMORY;
      state.level = Math.max(features.drumLevel(drum), state.level * 0.7);
      if (score < THRESHOLD[drum] * REARM) state.armed = true;
      if (!state.armed || score < THRESHOLD[drum] || state.since < REFRACTORY[drum]) return;
      state.armed = false;
      state.since = 0;
      const relative = state.reference > 0 ? Math.min(1, state.level / state.reference) : 1;
      state.reference += (state.level - state.reference) * (state.level > state.reference ? 0.5 : 0.12);
      result.hits[drum] = SOFTEST + (1 - SOFTEST) * relative;
    });
    return result;
  }
}
