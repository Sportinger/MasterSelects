// @vitest-environment node
// Taught parts from sound to decision: rendered music, the real note engine, two
// parts in C major. The full measurement is scripts/live-parts/benchmark.ts.

import { describe, expect, it } from 'vitest';
import { LiveParts } from '../../src/services/livePitch/parts/liveParts';
import { createListener } from '../../scripts/live-parts/hear';
import { FOREIGN_PIECES, perform, TAUGHT_PIECES } from '../../scripts/live-parts/testMusic';

describe('taught parts through the note engine', () => {
  it('recognises changed replays and ignores another tune in the same key', async () => {
    const listen = await createListener();
    const [ode, twinkle] = TAUGHT_PIECES;
    const saved = [];
    for (const [slot, score] of [ode, twinkle].entries()) {
      const teacher = new LiveParts();
      teacher.startTeaching();
      (await listen(perform(score, { to: 16 }))).forEach((frame) => teacher.push(frame));
      const result = teacher.finishTeaching();
      if (!result || 'problem' in result) throw new Error('not taught');
      saved.push({ id: score.name, name: score.name, slot, ...result.draft });
    }
    const heard = async (audio: Float32Array) => {
      const parts = new LiveParts();
      parts.setParts(saved);
      const names = new Set<string>();
      for (const frame of await listen(audio)) {
        parts.push(frame)?.forEach((state) => { if (state.playing) names.add(state.id); });
      }
      return [...names];
    };
    expect(await heard(perform(ode, { to: 13, tempo: 1.15, velocities: true, seed: 3 }))).toEqual([ode.name]);
    expect(await heard(perform(twinkle, { from: 4, to: 16, tempo: 0.85, instrument: '0004.json', seed: 4 }))).toEqual([twinkle.name]);
    expect(await heard(perform(FOREIGN_PIECES[0], { to: 18 }))).toEqual([]);
  }, 120_000);
});
