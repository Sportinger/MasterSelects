import { beforeEach, describe, expect, it } from 'vitest';

import { useTimelineStore } from '../../src/stores/timeline';
import { fadeDurationOfCurve, fadeEnvelopePlateau } from '../../src/stores/timeline/editOperations/fadeCurveShape';
import type { AnimatableProperty } from '../../src/types/animationProperties';
import type { Effect } from '../../src/types/effects';
import type { Keyframe } from '../../src/types/keyframes';
import { createMockClip, createMockKeyframe, createMockTrack } from '../helpers/mockData';

/**
 * A1: the yellow fade handles wrote volume keyframes 0 -> 1, so a clip set to -6 dB (0.5) played at
 * 0 dB after its fade. A fade runs from silence to the level that is set and follows later level
 * changes (the same shape the phone Volume sheet writes).
 */
const VOLUME = 'effect.vol.volume' as AnimatableProperty;
const volumeEffect = (volume: number): Effect => ({ id: 'vol', name: 'Volume', type: 'audio-volume', enabled: true, params: { volume } } as Effect);
const keyframesOf = (property: string) => (useTimelineStore.getState().clipKeyframes.get('clip-1') ?? [])
  .filter(keyframe => keyframe.property === property)
  .toSorted((a, b) => a.time - b.time)
  .map(keyframe => [keyframe.time, keyframe.value]);

function setAudioClip(volume: number, keyframes: Keyframe[] = []) {
  useTimelineStore.setState({
    tracks: [createMockTrack({ id: 'audio-1', type: 'audio' })],
    clips: [createMockClip({ id: 'clip-1', trackId: 'audio-1', duration: 10, effects: [volumeEffect(volume)] })],
    clipKeyframes: new Map(keyframes.length ? [['clip-1', keyframes]] : []),
    keyframeRecordingEnabled: new Set(),
    selectedKeyframeIds: new Set(),
  });
}

function dragFade(edge: 'left' | 'right', duration: number, property: AnimatableProperty, ids: { zero?: string; one?: string } = {}) {
  const id = `fade-${edge}-${duration}`;
  const store = useTimelineStore.getState();
  store.applyTimelineEditOperation({
    id: `${id}:begin`, type: 'fade-transaction-begin', transactionId: id, historyBatchId: id, source: 'ui', phase: 'begin',
    clipId: 'clip-1', edge, originalFadeDuration: 0, clipDuration: 10, property,
  }, { source: 'ui', historyLabel: 'Begin fade transaction' });
  return useTimelineStore.getState().applyTimelineEditOperation({
    id: `${id}:commit`, type: 'fade-transaction-commit', transactionId: id, historyBatchId: id, source: 'ui', phase: 'commit',
    clipId: 'clip-1', edge, finalFadeDuration: duration,
    keyframePlan: {
      clipId: 'clip-1', property, edge, duration, zeroKeyframeId: ids.zero, oneKeyframeId: ids.one,
      createdKeyframeIds: ids.zero ? [] : [`${id}:zero`, `${id}:one`], movedKeyframeIds: [], removedKeyframeIds: [],
    },
  }, { source: 'ui', historyLabel: 'Commit fade transaction' });
}

const kf = (id: string, property: string, time: number, value: number) =>
  createMockKeyframe({ id, clipId: 'clip-1', property: property as AnimatableProperty, time, value });

describe('clip fades keep the clip level (A1)', () => {
  beforeEach(() => setAudioClip(1));

  it('fades an audio clip from silence to its -6 dB level, not to 0 dB', () => {
    setAudioClip(0.5);
    expect(dragFade('left', 2, VOLUME).success).toBe(true);
    expect(dragFade('right', 3, VOLUME).success).toBe(true);
    expect(keyframesOf(VOLUME)).toEqual([[0, 0], [2, 0.5], [7, 0.5], [10, 0]]);
  });

  it('moves the fade plateau with a later level change instead of adding a keyframe', () => {
    setAudioClip(0.5);
    dragFade('left', 2, VOLUME);
    dragFade('right', 3, VOLUME);
    useTimelineStore.setState({ playheadPosition: 5 });
    useTimelineStore.getState().setPropertyValue('clip-1', VOLUME, 0.25);

    expect(keyframesOf(VOLUME)).toEqual([[0, 0], [2, 0.25], [7, 0.25], [10, 0]]);
    expect(useTimelineStore.getState().clips[0].effects[0].params.volume).toBe(0.25);
  });

  it('brings a fade written before the fix (peak 1) to the level when either fade is touched', () => {
    setAudioClip(0.5, [kf('in-0', VOLUME, 0, 0), kf('in-1', VOLUME, 2, 1), kf('out-1', VOLUME, 7, 1), kf('out-0', VOLUME, 10, 0)]);
    expect(dragFade('left', 1, VOLUME, { zero: 'in-0', one: 'in-1' }).success).toBe(true);
    expect(keyframesOf(VOLUME)).toEqual([[0, 0], [1, 0.5], [7, 0.5], [10, 0]]);
  });

  it('keeps drawn automation: a level change there still adds a keyframe', () => {
    setAudioClip(0.5, [kf('a', VOLUME, 0, 0.2), kf('b', VOLUME, 4, 0.9), kf('c', VOLUME, 8, 0.3)]);
    useTimelineStore.setState({ playheadPosition: 6 });
    useTimelineStore.getState().setPropertyValue('clip-1', VOLUME, 0.7);
    expect(keyframesOf(VOLUME)).toEqual([[0, 0.2], [4, 0.9], [6, 0.7], [8, 0.3]]);
  });

  it('fades a video clip to its set opacity', () => {
    useTimelineStore.setState({
      tracks: [createMockTrack({ id: 'video-1', type: 'video' })],
      clips: [createMockClip({ id: 'clip-1', trackId: 'video-1', duration: 10, transform: { ...createMockClip().transform, opacity: 0.6 } })],
      clipKeyframes: new Map(),
    });
    dragFade('left', 2, 'opacity');
    expect(keyframesOf('opacity')).toEqual([[0, 0], [2, 0.6]]);
  });

  it('reads fades at any level for the handles and the drawn curve', () => {
    const curve = [{ time: 0, value: 0 }, { time: 2, value: 0.5 }, { time: 7, value: 0.5 }, { time: 10, value: 0 }];
    expect(fadeDurationOfCurve(curve, 'left', 10)).toBe(2);
    expect(fadeDurationOfCurve(curve, 'right', 10)).toBe(3);
    const keyframes = curve.map((point, index) => kf(`k${index}`, VOLUME, point.time, point.value));
    expect(fadeEnvelopePlateau(keyframes, VOLUME, 10)?.map(keyframe => keyframe.id)).toEqual(['k1', 'k2']);
    expect(fadeEnvelopePlateau([...keyframes.slice(0, 2), kf('x', VOLUME, 5, 0.9), ...keyframes.slice(2)], VOLUME, 10)).toBeNull();
  });

  it('does not take drawn automation that starts silent for a fade (review)', () => {
    const drawn = [kf('a', VOLUME, 0, 0), kf('b', VOLUME, 2, 0.3), kf('c', VOLUME, 4, 1), kf('d', VOLUME, 8, 0.8), kf('e', VOLUME, 10, 0)];
    setAudioClip(0.5, drawn);
    expect(fadeDurationOfCurve(drawn, 'left', 10)).toBe(0);
    expect(fadeDurationOfCurve(drawn, 'right', 10)).toBe(0);
    expect(fadeEnvelopePlateau(drawn, VOLUME, 10)).toBeNull();
    dragFade('left', 1, VOLUME);
    const values = keyframesOf(VOLUME);
    expect(values).toContainEqual([2, 0.3]);
    expect(values).toContainEqual([8, 0.8]);
  });

  it('keys a value typed on a fade slope at the playhead instead of moving the plateau (review)', () => {
    setAudioClip(0.5);
    dragFade('left', 2, VOLUME);
    dragFade('right', 3, VOLUME);
    useTimelineStore.setState({ playheadPosition: 0 });
    useTimelineStore.getState().setPropertyValue('clip-1', VOLUME, 0.25);
    expect(keyframesOf(VOLUME)).toEqual([[0, 0.25], [2, 0.5], [7, 0.5], [10, 0]]);
  });
});
