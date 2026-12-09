// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { normalizeFollowingAudioSpeedState } from '../../src/stores/timeline/helpers/linkedClipSpeed';
import type { TimelineClip } from '../../src/types/timeline';

const video = { id: 'v', trackId: 'v1', linkedClipId: 'a', startTime: 0, duration: 5, inPoint: 0, outPoint: 5, speed: 1, source: { type: 'video' } } as unknown as TimelineClip;
const sound = (extra: Partial<TimelineClip>) => ({ id: 'a', trackId: 'a1', linkedClipId: 'v', startTime: 0, duration: 4, inPoint: 0, outPoint: 5, speed: 1,
  source: { type: 'audio' }, ...extra }) as unknown as TimelineClip;
const removedSilence = { editStack: [{ id: 'op', type: 'delete-silence', enabled: true, params: { compactTimeline: true }, timeRange: { start: 1, end: 2 }, createdAt: 0 }] };

describe('loading linked sound that follows its video', () => {
  it('keeps the shorter duration of sound whose silence was removed', () => {
    const result = normalizeFollowingAudioSpeedState([video, sound({ audioState: removedSilence } as never)], new Map());
    expect(result.changedAudioClipIds).toEqual([]);
    expect(result.clips.find(clip => clip.id === 'a')!.duration).toBe(4);
  });
  it('keeps the duration of baked sound', () => {
    const result = normalizeFollowingAudioSpeedState([video, sound({ audioState: { bakeHistory: [{ id: 'b' }] } } as never)], new Map());
    expect(result.clips.find(clip => clip.id === 'a')!.duration).toBe(4);
  });
  it('still repairs plain sound and a speed mismatch', () => {
    expect(normalizeFollowingAudioSpeedState([video, sound({})], new Map()).clips.find(clip => clip.id === 'a')!.duration).toBe(5);
    const fast = normalizeFollowingAudioSpeedState([{ ...video, speed: 2 } as TimelineClip, sound({ audioState: removedSilence } as never)], new Map());
    expect(fast.clips.find(clip => clip.id === 'a')).toMatchObject({ speed: 2, duration: 5 });
  });
});
