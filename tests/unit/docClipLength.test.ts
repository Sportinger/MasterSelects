// Docs clip length: doc-clip checks a clip against the docs sync's clip budget (12 s) before recording and after
// encoding, so an over-long clip shows when it is made, not first at the sync.
import { describe, expect, it } from 'vitest';
import { CLIP_SECONDS, expectedLength, lengthPrecheck, lengthProblem } from '../../scripts/docClipLength.mjs';

describe('doc clip length budget', () => {
  it('uses the same budget as the docs sync', () => {
    expect(CLIP_SECONDS).toBe(12);
  });

  it('fails an exported range over the budget before recording, minus the loop crossfade', () => {
    expect(expectedLength({ name: 'a', range: [0, 12.5] }, 'loop')?.seconds).toBeCloseTo(12);
    expect(lengthPrecheck({ name: 'a', range: [0, 12.5] }, 'loop')).toBeUndefined();
    expect(lengthPrecheck({ name: 'a', range: [0, 14] }, 'loop')?.fail).toBe(true);
    expect(lengthPrecheck({ name: 'a', range: [0, 14], loop: 0 }, 'variant-grid')?.message).toContain('14.0 s');
  });

  it('accepts a longer clip that says why', () => {
    const check = lengthPrecheck({ name: 'a', range: [0, 20], overBudget: 'the tracker needs the whole shot' }, 'effect');
    expect(check?.fail).toBe(false);
    expect(check?.message).toContain('the tracker needs the whole shot');
  });

  it('only warns about recorded steps, whose length is an estimate', () => {
    const steps = Array.from({ length: 10 }, () => ({ pause: 1200 }));
    const check = lengthPrecheck({ name: 'a', steps }, 'operation');
    expect(check?.fail).toBe(false);
    expect(check?.message).toContain('WARNING');
    expect(lengthPrecheck({ name: 'a', steps: steps.slice(0, 5) }, 'operation')).toBeUndefined();
  });

  it('names editor steps whose time the estimate leaves out', () => {
    const basis = expectedLength({ name: 'a', steps: [{ pause: 500 }, { tool: 'play' }] }, 'operation')?.basis;
    expect(basis).toContain('1 editor steps');
  });

  it('fails a finished clip over the budget, never a still', () => {
    expect(lengthProblem({ name: 'a' }, 'operation', 13.5)?.fail).toBe(true);
    expect(lengthProblem({ name: 'a' }, 'operation', 12.04)).toBeUndefined();
    expect(lengthProblem({ name: 'a', at: 3 }, 'loop', 30)).toBeUndefined();
    expect(lengthProblem({ name: 'a' }, 'editor-compare', 30)).toBeUndefined();
  });
});
