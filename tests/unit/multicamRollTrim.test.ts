import { describe, expect, it } from 'vitest';
import { multicamRollDeltaLimits, multicamRollNeighborTrim, multicamRollNeighbors } from '../../src/components/timeline/hooks/multicamRollTrim';
import { resolveClipGeometry } from '../../src/components/timeline/utils/timelineClipCanvasClipGeometry';
import type { TimelineClip } from '../../src/types/timeline';

const piece = (id: string, trackId: string, startTime: number, duration: number, inPoint: number, group = 'mc') => ({
  id, trackId, startTime, duration, inPoint, outPoint: inPoint + duration, linkedGroupId: group,
  source: { type: 'video', mediaFileId: trackId, naturalDuration: 1000 },
}) as unknown as TimelineClip;

describe('multicam roll trim', () => {
  const jonas = piece('j', 'jonas', 10, 5, 100);
  const holger = piece('h', 'holger', 15, 8, 200);
  const other = piece('x', 'stem', 15, 8, 0, 'other');

  it('finds the other camera meeting the grabbed edge', () => {
    expect(multicamRollNeighbors(jonas, 'right', [jonas, holger, other], 25)).toEqual(['h']);
    expect(multicamRollNeighbors(holger, 'left', [jonas, holger, other], 25)).toEqual(['j']);
    expect(multicamRollNeighbors(jonas, 'left', [jonas, holger], 25)).toEqual([]);
  });

  it('limits the roll so both sides keep a frame and their material', () => {
    const limits = multicamRollDeltaLimits(jonas, 'right', [holger], 25);
    expect(limits.max).toBeCloseTo(8 - 0.04);
    expect(limits.min).toBeCloseTo(-(5 - 0.04));
    const early = piece('h0', 'holger', 15, 8, 1);
    expect(multicamRollDeltaLimits(jonas, 'right', [early], 25).min).toBeCloseTo(-1);
  });

  it('moves the neighbor\'s opposite edge with the cut, in the commit and the live preview', () => {
    expect(multicamRollNeighborTrim(holger, 'right', 2)).toEqual({ clipId: 'h', startTime: 17, inPoint: 202, outPoint: 208 });
    expect(multicamRollNeighborTrim(jonas, 'left', -1)).toEqual({ clipId: 'j', inPoint: 100, outPoint: 104 });
    const clipTrim = {
      clipId: 'j', edge: 'right', originalStartTime: 10, originalDuration: 5, originalInPoint: 100, originalOutPoint: 105,
      startX: 0, currentX: 0, altKey: false, snapIndicatorTime: null, isSnapping: false, appliedDelta: 2, rollClipIds: ['h'],
    } as const;
    const geometry = resolveClipGeometry(holger as never, { clipTrim, trackId: 'holger' } as never);
    expect(geometry.startTime).toBeCloseTo(17);
    expect(geometry.duration).toBeCloseTo(6);
    expect(geometry.inPoint).toBeCloseTo(202);
  });
});
