import { describe, expect, it } from 'vitest';
import { advanceAnalogRollPhase, analogRollSpeed, type AnalogRollState } from '../../src/effects/analog/signal-lab/rollPhase';
import { getEffect } from '../../src/effects';
import { isComputeEffectDefinition } from '../../src/effects/types';

const fract = (value: number) => value - Math.floor(value);

describe('Analog Signal Lab roll phase', () => {
  it('equals time × speed while Sync Instability stays constant', () => {
    const speed = analogRollSpeed({ syncInstability: 0.6 });
    let state: AnalogRollState | undefined;
    for (let frame = 0; frame <= 250; frame++) state = advanceAnalogRollPhase(state, 40 + frame / 25, speed);
    expect(state!.phase).toBeCloseTo(fract(50 * speed), 9);
  });

  it('changes how fast the picture rolls, not where it is, when Sync Instability changes', () => {
    // 40 s into a free-run loop, Sync Instability jumps from 0.2 to 0.9 between two frames.
    const before = advanceAnalogRollPhase(advanceAnalogRollPhase(undefined, 40, analogRollSpeed({ syncInstability: 0.2 })), 40.04, analogRollSpeed({ syncInstability: 0.2 }));
    const after = advanceAnalogRollPhase(before, 40.08, analogRollSpeed({ syncInstability: 0.9 }));
    const step = fract(after.phase - before.phase);
    expect(step).toBeCloseTo(0.04 * analogRollSpeed({ syncInstability: 0.9 }), 9);
    // The stateless time × speed jumped by a large part of the picture height for the same change.
    const stateless = fract(40.08 * analogRollSpeed({ syncInstability: 0.9 }) - 40.04 * analogRollSpeed({ syncInstability: 0.2 }));
    expect(Math.min(stateless, 1 - stateless)).toBeGreaterThan(0.1);
  });

  it('holds still on a repeated frame and starts again from time × speed after a seek back', () => {
    const speed = analogRollSpeed({ syncInstability: 0.4 });
    const state = advanceAnalogRollPhase(advanceAnalogRollPhase(undefined, 10, speed), 10.04, speed);
    expect(advanceAnalogRollPhase(state, 10.04, analogRollSpeed({ syncInstability: 0.9 })).phase).toBe(state.phase);
    expect(advanceAnalogRollPhase(state, 3, speed).phase).toBeCloseTo(fract(3 * speed), 9);
  });

  it('passes the phase to the decoder uniform; without one the shader falls back to time × speed', () => {
    const effect = getEffect('analog-signal-lab');
    if (!isComputeEffectDefinition(effect)) throw new Error('compute effect expected');
    expect(effect.packUniforms({ __rollPhase: 0.375 }, 8, 6, 1)[31]).toBe(0.375);
    expect(effect.packUniforms({}, 8, 6, 1)[31]).toBe(-1);
  });
});
