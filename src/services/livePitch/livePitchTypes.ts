// Shared contracts of the Live Notes feature: analysis settings (durable),
// worker frame results and the worker/worklet message shapes (runtime only).

import type { LiveNoteEvent, LiveNoteSummary } from './liveNoteTracker';
import type { TaughtPart } from './parts/taughtParts';
import type { LiveSplitMode } from './voices/liveVoicesTypes';
import type { BeatModelFrame, LiveRhythmFrame } from './rhythm/liveRhythmAnalyzer';

export type LivePitchSourceKind = 'input' | 'tab' | 'track' | 'master';

/** Which derived values the analysis sends as CCs of its virtual MIDI device. */
export interface LivePitchOutputs {
  notes: boolean;
  level: boolean;
  onset: boolean;
  count: boolean;
  range: boolean;
  pitchClass: boolean;
  chroma: boolean;
  /** Kick, snare and hi-hat. */
  drums: boolean;
  /** Bass, mids and highs. */
  bands: boolean;
  /** Beat, beat phase and bar phase. */
  beat: boolean;
  tempo: boolean;
  pattern: boolean;
  /** Bass and melody: note and strength. */
  voices: boolean;
  /** Levels of the split parts (needs `split`). */
  parts: boolean;
  /** Instruments heard (needs `split`). */
  instruments: boolean;
  /** Taught parts: playing and position of each. */
  taught: boolean;
}

/** Durable settings of one analysis (no runtime handles). */
export interface LivePitchAnalysisSettings {
  id: string;
  label: string;
  source: LivePitchSourceKind;
  /** Audio input device for source 'input' ('' = default). */
  deviceId: string;
  /** Timeline track for source 'track'. */
  trackId: string;
  /** Input channel (0-based) or -1 for a mono sum of all channels. */
  channel: number;
  deadlineMs: number;
  /** MIDI channel 1..16 the virtual device sends on. */
  midiChannel: number;
  sensitivity: number;
  /** Split the sound into drums, bass, vocals and the rest on the graphics card. */
  split: LiveSplitMode;
  /** Changed only through the store's part actions, so no edit can drop another part. */
  taughtParts: TaughtPart[];
  outputs: LivePitchOutputs;
}

export interface LivePitchNote {
  note: number;
  velocity: number;
  /** Fine frequency (20-cent cells) from the long window. */
  hz: number;
}

export interface LivePitchFrameResult {
  frame: number;
  /** Row the published notes describe (frame - delayFrames). */
  publishedRow: number;
  deadlineMs: number;
  delayFrames: number;
  events: LiveNoteEvent[];
  notes: LivePitchNote[];
  summary: LiveNoteSummary;
  silent: boolean;
  /** Smoothed RMS level of the newest hop in dBFS. */
  levelDb: number;
  peakDb: number;
  /** Frontend + network time of this hop in ms. */
  computeMs: number;
  /** Hops waiting behind this one. */
  backlog: number;
}

export interface LivePitchOnset {
  /** Rise of the fast over the slow envelope in dB. */
  strengthDb: number;
  levelDb: number;
}

/** Worklet -> worker over the transferred MessagePort. */
export type LivePitchCaptureMessage =
  | { type: 'block'; samples: Float32Array; peak: number; sumSquares: number }
  | { type: 'onset'; strengthDb: number; levelDb: number }
  | { type: 'format'; inputRate: number; channels: number };

/** Main -> worker. */
export type LivePitchWorkerRequest =
  | { type: 'init'; modelUrl: string }
  | { type: 'attach'; port: MessagePort }
  /** Port to the beat worker; null when beat tracking is switched off. */
  | { type: 'attachBeat'; port: MessagePort | null }
  /** Port to the bass and melody worker (gets every block); null when it is switched off. */
  | { type: 'attachVoices'; port: MessagePort | null }
  | { type: 'configure'; deadlineMs: number; sensitivity: number }
  | { type: 'reset' }
  | { type: 'dispose' };

/** Worker -> main. */
export type LivePitchWorkerMessage =
  | { type: 'ready'; backend: string }
  | { type: 'frame'; result: LivePitchFrameResult }
  | { type: 'rhythm'; rhythm: LiveRhythmFrame }
  | { type: 'onset'; onset: LivePitchOnset }
  | { type: 'format'; inputRate: number; channels: number }
  | { type: 'error'; message: string };

/** Main -> beat worker. */
export type LiveBeatWorkerRequest =
  | { type: 'init'; modelUrl: string; port: MessagePort }
  | { type: 'dispose' };

/** Beat worker -> main. */
export type LiveBeatWorkerMessage = { type: 'error'; message: string };

/** Between the analysis worker (hops) and the beat worker (answers). */
export type LiveBeatPortMessage =
  | { type: 'hop'; samples: Float32Array; stepCount: number }
  /** The last frame ends where the hop with this `stepCount` ended. */
  | { type: 'beat'; frames: BeatModelFrame[]; stepCount: number };

export const DEFAULT_LIVE_PITCH_OUTPUTS: LivePitchOutputs = {
  notes: true,
  level: true,
  onset: true,
  count: true,
  range: true,
  pitchClass: true,
  chroma: false,
  drums: true,
  bands: true,
  beat: true,
  tempo: true,
  pattern: true,
  voices: true,
  parts: true,
  instruments: true,
  taught: true,
};

/** Bass, melody, parts and instruments share one worker. */
export function needsVoices(outputs: LivePitchOutputs): boolean {
  return outputs.voices || outputs.parts || outputs.instruments;
}

/** Outputs that need the beat model. */
export function needsBeatModel(outputs: LivePitchOutputs): boolean {
  return outputs.beat || outputs.tempo || outputs.pattern;
}
