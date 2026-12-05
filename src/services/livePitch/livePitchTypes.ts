// Shared contracts of the Live Notes feature: analysis settings (durable),
// worker frame results and the worker/worklet message shapes (runtime only).

import type { LiveNoteEvent, LiveNoteSummary } from './liveNoteTracker';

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
  | { type: 'configure'; deadlineMs: number; sensitivity: number }
  | { type: 'reset' }
  | { type: 'dispose' };

/** Worker -> main. */
export type LivePitchWorkerMessage =
  | { type: 'ready'; backend: string }
  | { type: 'frame'; result: LivePitchFrameResult }
  | { type: 'onset'; onset: LivePitchOnset }
  | { type: 'format'; inputRate: number; channels: number }
  | { type: 'error'; message: string };

export const DEFAULT_LIVE_PITCH_OUTPUTS: LivePitchOutputs = {
  notes: true,
  level: true,
  onset: true,
  count: true,
  range: true,
  pitchClass: true,
  chroma: false,
};
