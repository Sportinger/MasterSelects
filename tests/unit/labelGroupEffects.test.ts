import { describe, expect, it } from 'vitest';
import { adoptLabelGroupLook, countLabelGroupPeers, synchronizeLabelGroupEffects } from '../../src/types/labelGroupEffects';
import { createRestoredMotionClip } from '../../src/stores/timeline/nestedRestore';
import type { SerializableClip } from '../../src/types/timeline';

const adj = (id: string, trackId: string, labelColor: string | undefined, effects: unknown[] = []) => ({
  id, trackId, labelColor, source: { type: 'motion-adjustment' }, effects,
});

describe('label group effects', () => {
  it('copies the effect stack to adjustment layers of the same color on the same track only', () => {
    const blur = { id: 'fx1', type: 'blur', enabled: true, params: { radius: 4 } };
    const clips = [
      adj('a', 'group', 'red', [blur]),
      adj('b', 'group', 'red'),
      adj('c', 'group', 'yellow'),
      adj('d', 'single', 'red'),
      { ...adj('e', 'group', 'red'), source: { type: 'video' } },
    ];
    const synced = synchronizeLabelGroupEffects(clips, 'a');
    expect(synced.find(c => c.id === 'b')!.effects).toEqual([blur]);
    expect(synced.find(c => c.id === 'b')!.effects[0]).not.toBe(blur);
    for (const id of ['c', 'd', 'e']) expect(synced.find(c => c.id === id)!.effects).toEqual([]);
    expect(countLabelGroupPeers(clips, 'a')).toBe(1);
    expect(synchronizeLabelGroupEffects(synced, 'a')).toBe(synced);
  });

  it('leaves uncolored layers alone', () => {
    const clips = [adj('a', 'group', undefined, [{ id: 'fx' }]), adj('b', 'group', undefined)];
    expect(synchronizeLabelGroupEffects(clips, 'a')).toBe(clips);
  });

  it('keeps label color and grade mode when an adjustment layer is restored', () => {
    const restored = createRestoredMotionClip({
      id: 'adj', trackId: 't', name: 'holger', mediaFileId: '', startTime: 0, duration: 2, inPoint: 0, outPoint: 2,
      sourceType: 'motion-adjustment', effects: [], masks: [], labelColor: 'yellow', colorGradeMode: 'local',
      motion: { version: 1, kind: 'adjustment' },
    } as unknown as SerializableClip, 'adj');
    expect(restored?.labelColor).toBe('yellow');
    expect(restored?.colorGradeMode).toBe('local');
  });

  it('switches a relabelled layer to the look of its new color group, like a camera angle', () => {
    const clips = [
      { ...adj('a', 'group', 'purple', [{ id: 'fx' }]), colorCorrection: 'projection-grade' },
      { ...adj('b', 'group', 'purple'), colorCorrection: 'normal-grade' },
      { ...adj('c', 'group', 'blue'), colorCorrection: 'normal-grade' },
    ];
    const next = adoptLabelGroupLook(clips, 'b', (_target, source) => source);
    expect(next.find(c => c.id === 'b')).toMatchObject({ colorCorrection: 'projection-grade', effects: [{ id: 'fx' }] });
    const alone = adoptLabelGroupLook([{ ...adj('x', 'group', 'green'), colorCorrection: 'own' }], 'x', (_t, s) => s);
    expect(alone[0].colorCorrection).toBe('own');
  });
});
