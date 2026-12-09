import { beforeEach, describe, expect, it } from 'vitest';

import { useTimelineStore } from '../../src/stores/timeline';
import type { TimelineClip } from '../../src/types/timeline';
import { createMockClip, createMockTrack } from '../helpers/mockData';

const tracks = [
  createMockTrack({ id: 'v1', name: 'Video 1', type: 'video' }),
  createMockTrack({ id: 'a1', name: 'Audio 1', type: 'audio' }),
];
const at = (id: string, trackId: string, startTime: number, duration: number, extra: Partial<TimelineClip> = {}) =>
  createMockClip({ id, name: id, trackId, startTime, duration, inPoint: 0, outPoint: duration, ...extra });
const state = () => useTimelineStore.getState();
const load = (clips: TimelineClip[]) => useTimelineStore.setState({
  clips, tracks, selectedClipIds: new Set(), clipKeyframes: new Map(), expandedTracks: new Set(), isExporting: false,
});
const layout = () => state().clips.map(clip => [clip.id, clip.trackId, clip.startTime]);

describe('ripple delete with a gap in the selection', () => {
  beforeEach(() => load([]));

  it('moves a kept clip between deleted ones only by the time deleted before it', () => {
    load([at('a', 'v1', 0, 2), at('b', 'v1', 2, 2), at('c', 'v1', 4, 2), at('d', 'v1', 6, 2)]);
    const result = state().applyTimelineEditOperation(
      { id: 'ripple', type: 'ripple-delete-selection', clipIds: ['a', 'c'], includeLinked: false }, { source: 'ui' },
    );
    expect(result.success).toBe(true);
    expect(layout()).toEqual([['b', 'v1', 0], ['d', 'v1', 2]]);
  });

  it('closes each deleted span of linked picture and sound on its own track', () => {
    load([
      at('a', 'v1', 0, 2, { linkedClipId: 'a-s' }), at('a-s', 'a1', 0, 2, { linkedClipId: 'a' }),
      at('b', 'v1', 2, 3, { linkedClipId: 'b-s' }), at('b-s', 'a1', 2, 3, { linkedClipId: 'b' }),
      at('c', 'v1', 5, 1, { linkedClipId: 'c-s' }), at('c-s', 'a1', 5, 1, { linkedClipId: 'c' }),
      at('d', 'v1', 6, 2, { linkedClipId: 'd-s' }), at('d-s', 'a1', 6, 2, { linkedClipId: 'd' }),
    ]);
    const result = state().applyTimelineEditOperation(
      { id: 'ripple', type: 'ripple-delete-selection', clipIds: ['a', 'c'], includeLinked: true }, { source: 'ui' },
    );
    expect(result.success).toBe(true);
    expect(layout()).toEqual([['b', 'v1', 0], ['b-s', 'a1', 0], ['d', 'v1', 3], ['d-s', 'a1', 3]]);
  });
});
