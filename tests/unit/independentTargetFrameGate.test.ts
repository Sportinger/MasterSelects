import { describe, expect, it } from 'vitest';

import {
  IndependentTargetFrameGate,
  referenceKey,
} from '../../src/services/independentTargetFrameGate';

describe('independent target frame gate', () => {
  it('redraws an unchanged target only after its settle window, then once per heartbeat', () => {
    const gate = new IndependentTargetFrameGate(1000);
    const decision = { key: 'comp|1', settleMs: 600 };

    expect(gate.needsFrame('panel', decision, 0)).toBe(true);
    gate.markRendered('panel', decision.key, 0);
    expect(gate.needsFrame('panel', decision, 300)).toBe(true);
    gate.markRendered('panel', decision.key, 300);
    expect(gate.needsFrame('panel', decision, 700)).toBe(false);
    expect(gate.needsFrame('panel', decision, 1299)).toBe(false);
    expect(gate.needsFrame('panel', decision, 1300)).toBe(true);
    gate.markRendered('panel', decision.key, 1300);
    expect(gate.needsFrame('panel', decision, 1400)).toBe(false);
  });

  it('redraws at once when the key changes and always for animating layers', () => {
    const gate = new IndependentTargetFrameGate(1000);
    gate.markRendered('panel', 'copy|1', 0);
    expect(gate.needsFrame('panel', { key: 'copy|1', settleMs: 0 }, 10)).toBe(false);
    expect(gate.needsFrame('panel', { key: 'copy|2', settleMs: 0 }, 10)).toBe(true);

    gate.markRendered('panel', 'comp|1', 0, true);
    expect(gate.needsFrame('panel', { key: 'comp|1', settleMs: 0 }, 1)).toBe(true);

    gate.forget('panel');
    expect(gate.needsFrame('panel', { key: 'comp|1', settleMs: 0 }, 2)).toBe(true);
  });

  it('turns store references into stable numbers', () => {
    const clips: unknown[] = [];
    expect(referenceKey(clips)).toBe(referenceKey(clips));
    expect(referenceKey([])).not.toBe(referenceKey(clips));
    expect(referenceKey(null)).toBe(0);
    expect(referenceKey(undefined)).toBe(0);
  });
});
