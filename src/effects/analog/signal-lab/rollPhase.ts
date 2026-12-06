// Vertical roll of Analog Signal Lab: where in its roll cycle the picture is.
//
// The roll speed (picture heights per second) grows with Sync Instability. Computing the phase as
// time × speed, as the stateless shader did, made every change of Sync Instability move the picture
// by time × Δspeed: driven live (MIDI, Live Notes) late in a free-run loop, the picture jumped back and
// forth and seemed to roll faster and slower at random. The runtime now integrates the speed per
// effect instance from frame to frame, so a changing speed changes how fast the picture rolls, never
// where it is. A constant speed gives exactly time × speed, as before.

/** Runtime-only stage value: the roll phase in [0, 1) the decoder uses instead of time × speed. */
export const ANALOG_ROLL_PHASE_PARAM = '__rollPhase';

/** Steps longer than this (a seek, a loop wrap, a pause in rendering) start again from time × speed. */
const MAX_CONTINUOUS_STEP_S = 1;

/** Roll cycles per second; mirrors `params.time * (0.08 + params.syncInstability * 0.22)` in shader.wgsl. */
export function analogRollSpeed(params: Record<string, unknown>): number {
  const syncInstability = params.syncInstability;
  return 0.08 + (typeof syncInstability === 'number' && Number.isFinite(syncInstability) ? syncInstability : 0.18) * 0.22;
}

export interface AnalogRollState {
  time: number;
  phase: number;
}

const wrap = (value: number) => value - Math.floor(value);

/** The roll phase at `time`, continued from the previous frame of the same instance when that frame is close. */
export function advanceAnalogRollPhase(previous: AnalogRollState | undefined, time: number, speed: number): AnalogRollState {
  const safeTime = Number.isFinite(time) ? time : 0;
  const step = previous ? safeTime - previous.time : Number.NaN;
  const phase = step >= 0 && step <= MAX_CONTINUOUS_STEP_S
    ? previous!.phase + step * speed
    : safeTime * speed;
  return { time: safeTime, phase: wrap(phase) };
}
