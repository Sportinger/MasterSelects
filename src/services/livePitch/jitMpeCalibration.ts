// Calibrated decisions of the released JIT-MPE system S (weights.py):
// a note is active when presence logit + bias >= 0, with one bias per delay
// head and register (MIDI 21-47, 48-71, 72-91; the global bias above).
// The head published for a deadline follows the paper's head selection for
// the "scheduled_stale_hold" clock.

import calibrationJson from './model/jitMpeCalibration.json';
import { JIT_MPE_NOTES } from './dsp/jitMpeFrontend';

export interface JitMpeCalibration {
  delays: number[];
  global: number[];
  registers: Record<string, number[]>;
  headByDeadlineMs: Record<string, number>;
}

export const JIT_MPE_CALIBRATION: JitMpeCalibration = calibrationJson;
/** Frame period of the model in ms. */
export const JIT_MPE_FRAME_MS = 20;
export const JIT_MPE_DEADLINES_MS: readonly number[] = Object.keys(JIT_MPE_CALIBRATION.headByDeadlineMs)
  .map(Number)
  .toSorted((a, b) => a - b);
export const DEFAULT_LIVE_PITCH_DEADLINE_MS = 50;

const REGISTERS: Record<string, [number, number]> = {
  '21-47': [0, 27],
  '48-71': [27, 51],
  '72-91': [51, 71],
};

/** Decision biases [88 * heads], note-major. */
export function buildBiasMatrix(calibration: JitMpeCalibration = JIT_MPE_CALIBRATION): Float32Array {
  const heads = calibration.delays.length;
  const bias = new Float32Array(JIT_MPE_NOTES * heads);
  for (let note = 0; note < JIT_MPE_NOTES; note += 1) {
    for (let head = 0; head < heads; head += 1) bias[note * heads + head] = calibration.global[head];
  }
  for (const [register, [lo, hi]] of Object.entries(REGISTERS)) {
    const values = calibration.registers[register];
    if (!values) continue;
    for (let note = lo; note < hi; note += 1) {
      for (let head = 0; head < heads; head += 1) bias[note * heads + head] = values[head];
    }
  }
  return bias;
}

export interface DeadlineHead {
  /** Supported deadline actually used (the largest one <= the request). */
  deadlineMs: number;
  /** Index into the model's presence heads. */
  headIndex: number;
  /** How many 20 ms frames the head looks back. */
  delayFrames: number;
}

export function resolveDeadlineHead(
  requestedMs: number,
  calibration: JitMpeCalibration = JIT_MPE_CALIBRATION,
): DeadlineHead {
  const supported = Object.keys(calibration.headByDeadlineMs).map(Number).toSorted((a, b) => a - b);
  const request = Number.isFinite(requestedMs) ? requestedMs : DEFAULT_LIVE_PITCH_DEADLINE_MS;
  let deadlineMs = supported[0];
  for (const value of supported) if (value <= request) deadlineMs = value;
  const delayFrames = calibration.headByDeadlineMs[String(deadlineMs)];
  const headIndex = Math.max(0, calibration.delays.indexOf(delayFrames));
  return { deadlineMs, headIndex, delayFrames: calibration.delays[headIndex] };
}

/** Score = logit + bias of one head for all notes; >= 0 means active at the calibrated point. */
export function headScores(
  logits: Float32Array,
  bias: Float32Array,
  headIndex: number,
  heads: number,
  out: Float32Array = new Float32Array(JIT_MPE_NOTES),
): Float32Array {
  for (let note = 0; note < JIT_MPE_NOTES; note += 1) {
    out[note] = logits[note * heads + headIndex] + bias[note * heads + headIndex];
  }
  return out;
}
