import { expect, it } from 'vitest';
import { useTimelineStore } from '../../src/stores/timeline';
import { createMockClip, createMockKeyframe, createMockTrack } from '../helpers/mockData';

it('replaces matching keyframes of many clips in one store update and keeps the rest', () => {
  useTimelineStore.setState({
    clips: [createMockClip({ id: 'a', trackId: 'v', duration: 10 }), createMockClip({ id: 'b', trackId: 'v', duration: 4 })],
    tracks: [createMockTrack({ id: 'v', type: 'video' })],
    clipKeyframes: new Map([['a', [
      createMockKeyframe({ id: 'old', clipId: 'a', property: 'color.v.n.windowX' as never, time: 1, value: 0.9 }),
      createMockKeyframe({ id: 'keep', clipId: 'a', property: 'opacity', time: 2, value: 0.5 }),
    ]]]),
  });
  let updates = 0;
  const stop = useTimelineStore.subscribe(state => state.clipKeyframes, () => { updates++; });
  const result = useTimelineStore.getState().replaceClipKeyframes([
    { clipId: 'a', replacePrefixes: ['color.v.n.window'], keyframes: [{ property: 'color.v.n.windowX' as never, time: 3, value: 0.4 }] },
    { clipId: 'b', replacePrefixes: ['color.'], keyframes: [{ property: 'color.v.n.windowX' as never, time: 9, value: 0.6 }] },
    { clipId: 'missing', replacePrefixes: ['color.'], keyframes: [] },
  ]);
  stop();
  expect(updates).toBe(1);
  expect(result).toEqual({ written: 2, skipped: ['missing'] });
  const a = useTimelineStore.getState().clipKeyframes.get('a')!;
  expect(a.map(key => [key.property, key.time, key.value])).toEqual([['opacity', 2, 0.5], ['color.v.n.windowX', 3, 0.4]]);
  expect(useTimelineStore.getState().clipKeyframes.get('b')![0].time).toBe(4);
});
