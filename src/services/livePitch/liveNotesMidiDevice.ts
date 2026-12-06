// Virtual MIDI device of one Live Notes analysis. Turns frame results into
// raw MIDI messages on the analysis's channel and feeds them to the same
// dispatcher as hardware inputs, so MIDI learn and every mapping work as is.
//
// Notes: Note-On (velocity from the attack level) / Note-Off per detected pitch.
// CCs (sent only when their 7-bit value changes):
//   20 level (-60..0 dBFS)          21 attack trigger (127, then 0 two frames later)
//   22 attack strength              23 sounding notes (12 notes = 127)
//   24 lowest note number (0=none)  25 highest note number (0=none)
//   26 pitch class of the strongest note (C=0 .. B=127, held)
//   27 kick  28 snare  29 hi-hat     hit strength, falling back to 0 in 220 ms
//   30 pattern                      pulse on the steps the last bars have in common
//   31 tempo                        60 BPM = 1 .. 200 BPM = 127, 0 = no beat
//   102..113 chroma C..B (share of the strongest pitch class)
//   114 bass  115 mids  116 highs   smooth band levels with automatic gain
//   117 beat  118 beat phase  119 bar phase (four beats)
// While MIDI learn waits for a message, the continuous CCs pause (they would
// be learned instead of the intended control); notes still pass, and the
// panel's learn buttons send one chosen control on purpose.

import type { LiveRhythmFrame } from './rhythm/liveRhythmAnalyzer';
import type { LivePitchFrameResult, LivePitchOnset, LivePitchOutputs } from './livePitchTypes';

export const LIVE_NOTES_CC = {
  level: 20,
  onset: 21,
  onsetStrength: 22,
  count: 23,
  lowest: 24,
  highest: 25,
  pitchClass: 26,
  kick: 27,
  snare: 28,
  hat: 29,
  pattern: 30,
  tempo: 31,
  chromaBase: 102,
  bass: 114,
  mids: 115,
  highs: 116,
  beat: 117,
  beatPhase: 118,
  barPhase: 119,
} as const;

export type LiveNotesRhythmControl =
  | 'kick' | 'snare' | 'hat' | 'bass' | 'mids' | 'highs' | 'beat' | 'beatPhase' | 'barPhase' | 'tempo' | 'pattern';

export type LiveNotesLearnControl =
  | 'level' | 'onset' | 'onsetStrength' | 'count' | 'lowest' | 'highest' | 'pitchClass'
  | LiveNotesRhythmControl
  | `chroma${number}`;

const ONSET_HOLD_FRAMES = 2;

/** The CCs of each rhythm switch. */
const RHYTHM_CONTROLS = {
  drums: ['kick', 'snare', 'hat'],
  bands: ['bass', 'mids', 'highs'],
  beat: ['beat', 'beatPhase', 'barPhase'],
  tempo: ['tempo'],
  pattern: ['pattern'],
} as const satisfies Partial<Record<keyof LivePitchOutputs, readonly LiveNotesRhythmControl[]>>;
const RHYTHM_OUTPUTS = Object.keys(RHYTHM_CONTROLS) as Array<keyof typeof RHYTHM_CONTROLS>;

export interface LiveNotesMidiDeviceOptions {
  channel: number;
  outputs: LivePitchOutputs;
  send: (data: number[]) => void;
  isLearning?: () => boolean;
}

const clamp7 = (value: number) => Math.max(0, Math.min(127, Math.round(value)));

export function levelToCC(levelDb: number): number {
  return clamp7(((levelDb + 60) / 60) * 127);
}

export function onsetStrengthToCC(strengthDb: number): number {
  return clamp7(((strengthDb - 6) / 30) * 127);
}

/** 60 BPM = 1, 200 BPM = 127, in equal steps; 0 = no beat. */
export function tempoToCC(bpm: number): number {
  return bpm > 0 ? Math.max(1, clamp7(1 + ((bpm - 60) * 126) / 140)) : 0;
}

export function learnControlNumber(control: LiveNotesLearnControl): number {
  if (control.startsWith('chroma')) {
    const pc = Number(control.slice('chroma'.length));
    return LIVE_NOTES_CC.chromaBase + Math.max(0, Math.min(11, Number.isFinite(pc) ? pc : 0));
  }
  return LIVE_NOTES_CC[control as Exclude<LiveNotesLearnControl, `chroma${number}`>];
}

export class LiveNotesMidiDevice {
  private channel: number;
  private outputs: LivePitchOutputs;
  private readonly send: (data: number[]) => void;
  private readonly isLearning: () => boolean;
  private readonly held = new Set<number>();
  private readonly lastCC = new Map<number, number>();
  private onsetHold = 0;

  constructor(options: LiveNotesMidiDeviceOptions) {
    this.channel = this.clampChannel(options.channel);
    this.outputs = { ...options.outputs };
    this.send = options.send;
    this.isLearning = options.isLearning ?? (() => false);
  }

  get midiChannel(): number {
    return this.channel;
  }

  heldNotes(): number[] {
    return [...this.held].toSorted((a, b) => a - b);
  }

  setChannel(channel: number): void {
    const next = this.clampChannel(channel);
    if (next === this.channel) return;
    this.releaseAll();
    this.lastCC.clear();
    this.channel = next;
  }

  setOutputs(outputs: LivePitchOutputs): void {
    if (this.outputs.notes && !outputs.notes) this.releaseAll();
    // A parameter must not stay where the last pulse left it.
    for (const output of RHYTHM_OUTPUTS) if (this.outputs[output] && !outputs[output]) this.clearRhythm(output);
    this.outputs = { ...outputs };
  }

  handleFrame(result: LivePitchFrameResult): void {
    const status = this.channel - 1;
    for (const event of result.events) {
      if (event.type === 'on') {
        if (!this.outputs.notes) continue;
        if (this.held.has(event.note)) this.send([0x80 | status, event.note, 0]);
        this.held.add(event.note);
        this.send([0x90 | status, event.note, Math.max(1, Math.min(127, event.velocity))]);
      } else if (this.held.delete(event.note)) {
        this.send([0x80 | status, event.note, 0]);
      }
    }
    if (result.frame < 0) return;
    if (this.onsetHold > 0) {
      this.onsetHold -= 1;
      if (this.onsetHold === 0 && this.outputs.onset) this.cc(LIVE_NOTES_CC.onset, 0);
    }
    const o = this.outputs;
    const s = result.summary;
    if (o.level) this.cc(LIVE_NOTES_CC.level, levelToCC(result.levelDb));
    if (o.count) this.cc(LIVE_NOTES_CC.count, (Math.min(12, s.count) / 12) * 127);
    if (o.range) {
      this.cc(LIVE_NOTES_CC.lowest, s.lowest ?? 0);
      this.cc(LIVE_NOTES_CC.highest, s.highest ?? 0);
    }
    if (o.pitchClass && s.dominantPitchClass !== null) {
      this.cc(LIVE_NOTES_CC.pitchClass, (s.dominantPitchClass * 127) / 11);
    }
    if (o.chroma) {
      for (let pc = 0; pc < 12; pc += 1) this.cc(LIVE_NOTES_CC.chromaBase + pc, s.chroma[pc] * 127);
    }
  }

  handleRhythm(rhythm: LiveRhythmFrame): void {
    for (const output of RHYTHM_OUTPUTS) {
      if (!this.outputs[output]) continue;
      for (const control of RHYTHM_CONTROLS[output]) {
        const value = control === 'tempo' ? tempoToCC(rhythm.bpm)
          : control === 'beatPhase' || control === 'barPhase' ? Math.floor(rhythm[control] * 128) : rhythm[control] * 127;
        this.cc(LIVE_NOTES_CC[control], value);
      }
    }
  }

  private clearRhythm(output: keyof typeof RHYTHM_CONTROLS): void {
    for (const control of RHYTHM_CONTROLS[output]) {
      if (this.lastCC.get(LIVE_NOTES_CC[control])) this.cc(LIVE_NOTES_CC[control], 0);
    }
  }

  handleOnset(onset: LivePitchOnset): void {
    if (!this.outputs.onset) return;
    this.cc(LIVE_NOTES_CC.onsetStrength, onsetStrengthToCC(onset.strengthDb));
    this.lastCC.delete(LIVE_NOTES_CC.onset);
    this.cc(LIVE_NOTES_CC.onset, 127);
    this.onsetHold = ONSET_HOLD_FRAMES;
  }

  /** Send one control on purpose (for MIDI learn), even while learn pauses the CCs. */
  sendLearn(control: LiveNotesLearnControl): void {
    const number = learnControlNumber(control);
    this.lastCC.set(number, 127);
    this.send([0xb0 | (this.channel - 1), number, 127]);
  }

  /** Note-Off for every held note, the trigger and the rhythm values back to 0 (source stopped or removed). */
  releaseAll(): void {
    const status = this.channel - 1;
    for (const note of this.heldNotes()) this.send([0x80 | status, note, 0]);
    this.held.clear();
    if (this.onsetHold > 0 || this.lastCC.get(LIVE_NOTES_CC.onset) === 127) {
      this.onsetHold = 0;
      if (this.outputs.onset) this.cc(LIVE_NOTES_CC.onset, 0);
    }
    for (const output of RHYTHM_OUTPUTS) this.clearRhythm(output);
  }

  private cc(control: number, value: number): void {
    const v = clamp7(value);
    if (this.lastCC.get(control) === v) return;
    if (this.isLearning()) return;
    this.lastCC.set(control, v);
    this.send([0xb0 | (this.channel - 1), control, v]);
  }

  private clampChannel(channel: number): number {
    return Math.max(1, Math.min(16, Math.round(Number.isFinite(channel) ? channel : 16)));
  }
}
