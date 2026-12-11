import { describe, expect, it } from 'vitest';

import {
  applyTransitionUpdateDurationOperation,
  applyTransitionUpdateOffsetOperation,
  applyTransitionUpdateTypeOperation,
} from '../../src/stores/timeline/editOperations/transitionOperations';
import { getStoredTransitionOverMaxDuration, getTransitionDurationClampMessage, planTransition } from '../../src/stores/timeline/editOperations/transitionPlanner';
import type { TimelineClip } from '../../src/types/timeline';
import { createMockClip, createMockTrack } from '../helpers/mockData';
import { useTimelineStore } from '../../src/stores/timeline';
import { handleAddTransition } from '../../src/services/aiTools/handlers/transitions';

function pair(type: string, duration: number): TimelineClip[] {
  const transition = { id: 'transition-t1', type, duration };
  return [
    createMockClip({ id: 'clip-a', trackId: 'video-1', startTime: 0, duration: 10, transitionOut: { ...transition, linkedClipId: 'clip-b' } }),
    createMockClip({ id: 'clip-b', trackId: 'video-1', startTime: 10, duration: 10, transitionIn: { ...transition, linkedClipId: 'clip-a' } }),
  ];
}
const tracks = [createMockTrack({ id: 'video-1', type: 'video' })];
const base = { transactionId: 'op', historyBatchId: 'op', source: 'ui' as const, clipId: 'clip-a', edge: 'out' as const, transitionId: 'transition-t1' };

describe('transition maximum length (X16)', () => {
  it('plans every length within the kind\'s limits and says when it clamped', () => {
    const [outgoingClip, incomingClip] = pair('flash', 1);
    const plan = planTransition({ outgoingClip, incomingClip, transitionType: 'flash', requestedDuration: 4.5, limitToMaxDuration: true })!;
    expect(plan.resolvedDuration).toBe(3);
    expect(getTransitionDurationClampMessage(plan)).toBe('Flash lasts at most 3 s; the requested 4.5 s was set to 3 s.');
    const inRange = planTransition({ outgoingClip, incomingClip, transitionType: 'flash', requestedDuration: 2, limitToMaxDuration: true })!;
    expect(inRange.resolvedDuration).toBe(2);
    expect(getTransitionDurationClampMessage(inRange)).toBeNull();
  });

  it('a transition saved longer than its maximum keeps playing at its stored length until it is edited', () => {
    const [outgoingClip, incomingClip] = pair('flash', 4.5);
    // Playback, export and display plan without limitToMaxDuration.
    const stored = planTransition({ outgoingClip, incomingClip, transitionType: 'flash', requestedDuration: 4.5 })!;
    expect(stored.resolvedDuration).toBe(4.5);
    expect(getStoredTransitionOverMaxDuration(outgoingClip.transitionOut!)).toBe(3);
    expect(getStoredTransitionOverMaxDuration({ type: 'flash', duration: 3 })).toBeNull();
    // Moving it is no length change: the stored length stays, no warning.
    const moved = applyTransitionUpdateOffsetOperation({ ...base, id: 'op', type: 'transition-update-offset', requestedOffset: 0.25 }, pair('flash', 4.5), tracks);
    expect(moved.clips.find((clip) => clip.id === 'clip-a')!.transitionOut).toMatchObject({ duration: 4.5, offset: 0.25 });
    expect(moved.warnings).toEqual([]);
    // A length change clamps it and says so.
    const resized = applyTransitionUpdateDurationOperation({ ...base, id: 'op', type: 'transition-update-duration', requestedDuration: 4 }, pair('flash', 4.5), tracks);
    expect(resized.clips.find((clip) => clip.id === 'clip-a')!.transitionOut?.duration).toBe(3);
    expect(resized.warnings.map((warning) => warning.code)).toEqual(['clamped']);
  });

  it('a kind change keeps the length only up to the new kind\'s maximum and warns', () => {
    const result = applyTransitionUpdateTypeOperation({ ...base, id: 'op', type: 'transition-update-type', transitionType: 'flash' }, pair('light-leak', 4.5), tracks);
    const clipA = result.clips.find((clip) => clip.id === 'clip-a')!;
    expect(clipA.transitionOut).toMatchObject({ type: 'flash', duration: 3 });
    expect(result.warnings).toEqual([expect.objectContaining({ code: 'clamped', message: expect.stringContaining('at most 3 s') })]);
  });

  it('a longer requested length (edge drag, length field) is clamped and warned', () => {
    const result = applyTransitionUpdateDurationOperation({ ...base, id: 'op', type: 'transition-update-duration', requestedDuration: 9 }, pair('flash', 2), tracks);
    expect(result.clips.find((clip) => clip.id === 'clip-a')!.transitionOut?.duration).toBe(3);
    expect(result.warnings.map((warning) => warning.code)).toEqual(['clamped']);
    const inRange = applyTransitionUpdateDurationOperation({ ...base, id: 'op', type: 'transition-update-duration', requestedDuration: 2.5 }, pair('flash', 2), tracks);
    expect(inRange.warnings).toEqual([]);
  });
});

describe('AI add-transition result (X16)', () => {
  it('reports the stored length and the clamp instead of the requested length', async () => {
    const original = useTimelineStore.getState();
    useTimelineStore.setState({
      tracks,
      clips: [
        createMockClip({ id: 'clip-a', trackId: 'video-1', startTime: 0, duration: 10, inPoint: 0, outPoint: 10 }),
        createMockClip({ id: 'clip-b', trackId: 'video-1', startTime: 10, duration: 10, inPoint: 0, outPoint: 10 }),
      ],
      isExporting: false,
    });
    try {
      const result = await handleAddTransition({ clipAId: 'clip-a', clipBId: 'clip-b', type: 'flash', duration: 10 }, useTimelineStore.getState());
      expect(result.success).toBe(true);
      expect(result.data).toMatchObject({ duration: 3, requestedDuration: 10, warnings: [expect.stringContaining('at most 3 s')] });
    } finally {
      useTimelineStore.setState({ clips: original.clips, tracks: original.tracks });
    }
  });
});
