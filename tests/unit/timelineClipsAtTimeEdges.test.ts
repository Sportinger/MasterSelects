import { describe, expect, it } from 'vitest';
import { useTimelineStore } from '../../src/stores/timeline';
import { createMockClip } from '../helpers/mockData';

describe('clips at a time', () => {
  // 2026-11-18: a split left the clip ending at 5153.280000000001, which kept the left clip of a split active on the right
  // clip's first frame, so both asked one decoder for the same frame and an export failed.
  it('treats a split as one clip ending where the next begins, despite floating-point sums', () => {
    useTimelineStore.setState({
      clips: [
        createMockClip({ id: 'left', trackId: 'v1', startTime: 5128.4, duration: 24.880000000001 }),
        createMockClip({ id: 'right', trackId: 'v1', startTime: 5153.28, duration: 10.8 }),
      ],
    });
    const { getClipsAtTime } = useTimelineStore.getState();
    expect(5128.4 + 24.880000000001).toBeGreaterThan(5153.28);
    expect(getClipsAtTime(5153.28).map(clip => clip.id)).toEqual(['right']);
    expect(getClipsAtTime(5153.24).map(clip => clip.id)).toEqual(['left']);
    expect(getClipsAtTime(5128.4).map(clip => clip.id)).toEqual(['left']);
  });
});
