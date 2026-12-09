import { describe, expect, it } from 'vitest';

import { addNewClips, rerouteClipsWithoutRoom, type TrackRoomState } from '../../src/stores/timeline/helpers/newClipPlacement';
import type { TimelineClip, TimelineTrack } from '../../src/types/timeline';
import { createMockClip, createMockTrack } from '../helpers/mockData';

const tracks: TimelineTrack[] = [
  createMockTrack({ id: 'v2', name: 'Video 2', type: 'video' }),
  createMockTrack({ id: 'v1', name: 'Video 1', type: 'video' }),
  createMockTrack({ id: 'a1', name: 'Audio 1', type: 'audio' }),
  createMockTrack({ id: 'a2', name: 'Audio 2', type: 'audio' }),
  createMockTrack({ id: 'm1', name: 'MIDI 1', type: 'midi' }),
];

const at = (id: string, trackId: string, startTime: number, duration: number, extra: Partial<TimelineClip> = {}) =>
  createMockClip({ id, name: id, trackId, startTime, duration, inPoint: 0, outPoint: duration, ...extra });
const room = (clips: TimelineClip[]): TrackRoomState => ({ clips, tracks, expandedTracks: new Set() });
const trackOf = (state: TrackRoomState, id: string) => state.clips.find(clip => clip.id === id)!.trackId;
const indexOf = (state: TrackRoomState, trackId: string) => state.tracks.findIndex(track => track.id === trackId);

describe('addNewClips', () => {
  it('keeps a clip on its track when there is room', () => {
    const result = addNewClips(room([at('old', 'v1', 0, 5)]), [at('new', 'v1', 5, 3)]);
    expect(trackOf(result, 'new')).toBe('v1');
    expect(result.tracks).toBe(tracks);
  });

  it('puts a picture on the next free track above and a sound on the first free sound track', () => {
    const result = addNewClips(room([at('old', 'v1', 0, 5), at('oldSound', 'a1', 0, 5)]), [
      at('new', 'v1', 2, 3), at('newSound', 'a1', 2, 3),
    ]);
    expect(trackOf(result, 'new')).toBe('v2');
    expect(trackOf(result, 'newSound')).toBe('a2');
    expect(result.clips.find(clip => clip.id === 'new')?.startTime).toBe(2);
    expect(result.clips.find(clip => clip.id === 'old')).toMatchObject({ trackId: 'v1', startTime: 0, duration: 5 });
  });

  it('creates a new track when no track of the type has room', () => {
    const result = addNewClips(room([at('low', 'v1', 0, 5), at('high', 'v2', 0, 5)]), [at('new', 'v1', 1, 1)]);
    const target = result.tracks.find(track => track.id === trackOf(result, 'new'))!;
    expect(target.type).toBe('video');
    expect(tracks.map(track => track.id)).not.toContain(target.id);
    expect(indexOf(result, target.id)).toBeLessThan(indexOf(result, 'v2'));
    expect(result.expandedTracks.has(target.id)).toBe(true);
  });

  it('splits clips of one addition that cover each other into lanes', () => {
    const result = addNewClips(room([]), [at('first', 'v1', 0, 4), at('second', 'v1', 2, 4)]);
    expect(trackOf(result, 'first')).toBe('v1');
    expect(trackOf(result, 'second')).toBe('v2');
  });

  it('keeps pictures added together in their order when the lower one has to move up', () => {
    const result = addNewClips(room([at('old', 'v1', 0, 5)]), [at('lower', 'v1', 1, 2), at('upper', 'v2', 1, 2)]);
    expect(trackOf(result, 'lower')).toBe('v2');
    expect(indexOf(result, trackOf(result, 'upper'))).toBeLessThan(indexOf(result, 'v2'));
  });

  it('never moves clips on stacking tracks', () => {
    const result = addNewClips(room([at('note', 'm1', 0, 5)]), [at('chord', 'm1', 1, 2)]);
    expect(trackOf(result, 'chord')).toBe('m1');
  });
});

describe('rerouteClipsWithoutRoom', () => {
  it('moves only listed clips that newly cover another clip', () => {
    const before = [at('kept', 'a1', 0, 5), at('moved', 'a1', 6, 2), at('other', 'a1', 9, 1)];
    const after = before.map(clip => clip.id === 'moved' ? { ...clip, startTime: 3 } : clip);
    const result = rerouteClipsWithoutRoom(before, room(after), ['moved', 'other']);
    expect(trackOf(result, 'moved')).toBe('a2');
    expect(result.clips.find(clip => clip.id === 'moved')?.startTime).toBe(3);
    expect(trackOf(result, 'kept')).toBe('a1');
    expect(trackOf(result, 'other')).toBe('a1');
  });
});
