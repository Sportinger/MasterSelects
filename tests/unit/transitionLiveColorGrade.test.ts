import { expect, it } from 'vitest';
import { hydrateTransitionCompositionTimeline } from '../../src/services/layerBuilder/layerBuilderTransitionComposition';
import { createDefaultColorCorrectionState } from '../../src/types/colorCorrection';
import type { SerializableClip } from '../../src/types/timeline';

it('renders a transition with the live clips’ grades, not the copy stored when it was made', () => {
  const stale = { ...createDefaultColorCorrectionState(), enabled: false };
  const live = { ...createDefaultColorCorrectionState(), enabled: true, activeVersionId: 'version_main' };
  const snapshot = (id: string) => ({
    id, trackId: 'track', name: id, mediaFileId: 'totale', startTime: 0, duration: 2, inPoint: 0, outPoint: 2,
    sourceType: 'video', transform: {} as never, effects: [], colorCorrection: stale,
  }) as unknown as SerializableClip;
  const composition = {
    id: 'transition-comp',
    transitionComp: { kind: 'transition-comp', linkedOutgoingClipId: 'out', linkedIncomingClipId: 'in' },
    timelineData: { clips: [snapshot('out'), snapshot('in')], tracks: [] },
  } as never;
  const outgoingClip = { id: 'out', colorCorrection: live, source: { type: 'video', mediaFileId: 'totale' } } as never;
  const incomingClip = { id: 'in', colorCorrection: live, source: { type: 'video', mediaFileId: 'totale' } } as never;
  const { clips } = hydrateTransitionCompositionTimeline({ composition, activeTransition: { outgoingClip, incomingClip } as never });
  expect(clips.map(clip => clip.colorCorrection?.enabled)).toEqual([true, true]);
  expect(clips[0].colorCorrection).not.toBe(live);
});
