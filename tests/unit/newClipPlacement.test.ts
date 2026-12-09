import { beforeEach, describe, expect, it } from 'vitest';

import { useTimelineStore } from '../../src/stores/timeline';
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

describe('store paths without room', () => {
  const state = () => useTimelineStore.getState();
  const clip = (id: string) => state().clips.find(candidate => candidate.id === id)!;
  const load = (clips: TimelineClip[]) => useTimelineStore.setState({
    clips, tracks, selectedClipIds: new Set(), clipKeyframes: new Map(), expandedTracks: new Set(), isExporting: false,
  });

  beforeEach(() => load([]));

  it('sync puts an aligned clip that would cover a neighbour on a free track at its synced time', () => {
    load([at('master', 'a1', 0, 5), at('take', 'a1', 6, 4)]);
    state().createLinkedGroup(['master', 'take'], new Map([['master', 0], ['take', -2000]]));
    expect(clip('take')).toMatchObject({ trackId: 'a2', startTime: 2 });
    expect(clip('master')).toMatchObject({ trackId: 'a1', startTime: 0 });
    expect(clip('take').linkedGroupId).toBe(clip('master').linkedGroupId);
  });

  it('gap delete sends linked sound that would cover another sound to a free track', () => {
    load([
      at('picture', 'v1', 4, 2, { linkedClipId: 'sound' }),
      at('sound', 'a1', 4, 2, { linkedClipId: 'picture' }),
      at('music', 'a1', 0, 3),
    ]);
    const result = state().applyTimelineEditOperation(
      { id: 'gap', type: 'delete-gap-at-time', time: 1, trackIds: ['v1'] }, { source: 'ui' },
    );
    expect(result, JSON.stringify(result)).toMatchObject({ success: true });
    expect(clip('picture')).toMatchObject({ trackId: 'v1', startTime: 0 });
    expect(clip('sound').startTime).toBe(0);
    expect(clip('sound').trackId).not.toBe('a1');
    expect(clip('music')).toMatchObject({ trackId: 'a1', startTime: 0, duration: 3 });
  });
});
