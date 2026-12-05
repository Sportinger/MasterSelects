// Note-On/Off from JIT-MPE frame scores. The model only says which pitches
// sound in a frame; this turns that into MIDI-like note events:
// - on when a pitch's calibrated score (logit + bias + sensitivity) reaches 0,
// - off at once when it falls below -hysteresis, or after `releaseFrames`
//   frames below 0 (short dips do not chop a held note),
// - a held note restarts when its own level jumps by `retriggerRise` (a
//   repeated key the model would otherwise merge into one long note),
// - silence (the frontend's -96 dBFS floor) releases everything.
// Velocity comes from the note's level in the short window around the attack.

import { JIT_MPE_BANDS, JIT_MPE_LOWEST_MIDI, JIT_MPE_NOTES } from './dsp/jitMpeFrontend';

export interface LiveNoteTrackerOptions {
  /** Added to every score; > 0 detects more (quieter) notes. */
  sensitivity: number;
  /** Score below -hysteresis releases at once. */
  hysteresis: number;
  /** Frames (20 ms) below 0 before a note is released. */
  releaseFrames: number;
  /** Level rise (natural-log units of the frontend, ~8.7 dB each) that restarts a held note; 0 = off. */
  retriggerRise: number;
  /** Minimum frames between two attacks of the same note. */
  minRetriggerFrames: number;
  /** Level in dBFS that maps to velocity 1 and 127. */
  velocityFloorDb: number;
  velocityCeilDb: number;
}

export const DEFAULT_LIVE_NOTE_TRACKER_OPTIONS: LiveNoteTrackerOptions = {
  sensitivity: 0,
  hysteresis: 0.6,
  releaseFrames: 2,
  retriggerRise: 1.2,
  minRetriggerFrames: 4,
  velocityFloorDb: -54,
  velocityCeilDb: -6,
};

export interface LiveNoteEvent {
  type: 'on' | 'off';
  /** MIDI note number 21..108. */
  note: number;
  velocity: number;
}

export interface LiveNoteFrameInput {
  /** Calibrated scores of the published row, [88]. */
  scores: Float32Array;
  silent: boolean;
  /** Per-note level (frontend log units) at the attack, [88]. */
  levels: Float32Array;
  /** Per-note level rise against the previous row, [88]. */
  rises: Float32Array;
}

/** dBFS of a sine whose frontend feature value is `value` (features are log(1 + 1e4 * A / 2)). */
export function featureLevelDb(value: number): number {
  const amplitude = (2 * Math.expm1(Math.max(0, value))) / 1e4;
  return amplitude > 0 ? 20 * Math.log10(amplitude) : -120;
}

export function velocityFromLevel(value: number, options: LiveNoteTrackerOptions): number {
  const db = featureLevelDb(value);
  const span = Math.max(1, options.velocityCeilDb - options.velocityFloorDb);
  const t = Math.min(1, Math.max(0, (db - options.velocityFloorDb) / span));
  return Math.max(1, Math.min(127, Math.round(1 + t * 126)));
}

/**
 * Per-note level from the short-window features [300] of one frame: the
 * strongest of the note's three bands and of its second harmonic's bands
 * (low piano strings carry little energy at the fundamental).
 */
export function noteLevelsFromFeatures(shortFeatures: ArrayLike<number>, out: Float32Array): Float32Array {
  for (let note = 0; note < JIT_MPE_NOTES; note += 1) {
    let level = 0;
    for (const centre of [3 * note + 1, 3 * note + 1 + 36]) {
      for (let band = centre - 1; band <= centre + 1; band += 1) {
        if (band >= 0 && band < JIT_MPE_BANDS && shortFeatures[band] > level) level = shortFeatures[band];
      }
    }
    out[note] = level;
  }
  return out;
}

export class LiveNoteTracker {
  private options: LiveNoteTrackerOptions;
  private readonly on = new Uint8Array(JIT_MPE_NOTES);
  private readonly below = new Uint16Array(JIT_MPE_NOTES);
  private readonly age = new Uint32Array(JIT_MPE_NOTES);
  private readonly velocity = new Uint8Array(JIT_MPE_NOTES);

  constructor(options: Partial<LiveNoteTrackerOptions> = {}) {
    this.options = { ...DEFAULT_LIVE_NOTE_TRACKER_OPTIONS, ...options };
  }

  setOptions(options: Partial<LiveNoteTrackerOptions>): void {
    this.options = { ...this.options, ...options };
  }

  getOptions(): LiveNoteTrackerOptions {
    return { ...this.options };
  }

  isOn(note: number): boolean {
    return this.on[note - JIT_MPE_LOWEST_MIDI] === 1;
  }

  /** Notes currently held as MIDI numbers, ascending. */
  activeNotes(): number[] {
    const notes: number[] = [];
    for (let i = 0; i < JIT_MPE_NOTES; i += 1) if (this.on[i]) notes.push(JIT_MPE_LOWEST_MIDI + i);
    return notes;
  }

  velocityOf(note: number): number {
    return this.velocity[note - JIT_MPE_LOWEST_MIDI];
  }

  step(input: LiveNoteFrameInput): LiveNoteEvent[] {
    const events: LiveNoteEvent[] = [];
    const o = this.options;
    for (let i = 0; i < JIT_MPE_NOTES; i += 1) {
      const note = JIT_MPE_LOWEST_MIDI + i;
      const score = input.silent ? -Infinity : input.scores[i] + o.sensitivity;
      if (!this.on[i]) {
        if (score >= 0) {
          this.start(i, velocityFromLevel(input.levels[i], o));
          events.push({ type: 'on', note, velocity: this.velocity[i] });
        }
        continue;
      }
      this.age[i] += 1;
      if (score < -o.hysteresis) {
        this.release(i);
        events.push({ type: 'off', note, velocity: 0 });
        continue;
      }
      if (score < 0) {
        this.below[i] += 1;
        if (this.below[i] >= o.releaseFrames) {
          this.release(i);
          events.push({ type: 'off', note, velocity: 0 });
        }
        continue;
      }
      this.below[i] = 0;
      if (o.retriggerRise > 0 && input.rises[i] >= o.retriggerRise && this.age[i] >= o.minRetriggerFrames) {
        events.push({ type: 'off', note, velocity: 0 });
        this.start(i, velocityFromLevel(input.levels[i], o));
        events.push({ type: 'on', note, velocity: this.velocity[i] });
      }
    }
    return events;
  }

  /** Release every held note (source stopped); returns the Note-Offs. */
  releaseAll(): LiveNoteEvent[] {
    const events: LiveNoteEvent[] = [];
    for (let i = 0; i < JIT_MPE_NOTES; i += 1) {
      if (!this.on[i]) continue;
      this.release(i);
      events.push({ type: 'off', note: JIT_MPE_LOWEST_MIDI + i, velocity: 0 });
    }
    return events;
  }

  private start(i: number, velocity: number): void {
    this.on[i] = 1;
    this.below[i] = 0;
    this.age[i] = 0;
    this.velocity[i] = velocity;
  }

  private release(i: number): void {
    this.on[i] = 0;
    this.below[i] = 0;
    this.age[i] = 0;
    this.velocity[i] = 0;
  }
}

export interface LiveNoteSummary {
  count: number;
  /** MIDI numbers, null when nothing sounds. */
  lowest: number | null;
  highest: number | null;
  /** Share of each pitch class C..B among the held notes' amplitudes, 0..1 (max = 1). */
  chroma: number[];
  /** Pitch class 0..11 of the strongest chroma entry, null when nothing sounds. */
  dominantPitchClass: number | null;
}

/** Count, range and chroma of the held notes, weighted by their linear amplitude. */
export function summarizeNotes(notes: readonly number[], levels: Float32Array): LiveNoteSummary {
  const chroma = new Array<number>(12).fill(0);
  for (const note of notes) {
    const amplitude = Math.expm1(Math.max(0, levels[note - JIT_MPE_LOWEST_MIDI]));
    chroma[note % 12] += amplitude > 0 ? amplitude : 1e-6;
  }
  const max = Math.max(...chroma);
  let dominantPitchClass: number | null = null;
  if (max > 0) {
    dominantPitchClass = chroma.indexOf(max);
    for (let pc = 0; pc < 12; pc += 1) chroma[pc] /= max;
  }
  return {
    count: notes.length,
    lowest: notes.length ? notes[0] : null,
    highest: notes.length ? notes[notes.length - 1] : null,
    chroma,
    dominantPitchClass,
  };
}
