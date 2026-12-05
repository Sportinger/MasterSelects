import { describe, expect, it } from 'vitest';
import {
  createTrackGroupInLayout,
  dissolveTrackGroupInLayout,
  moveTrackGroupItemsInLayout,
  normalizeTrackGroupLayout,
  removeTracksFromGroupsInLayout,
  type TrackGroupLayout,
} from '../../src/stores/timeline/trackGroups/trackGroupModel';
import {
  isTrackLockedWithGroups,
  resolveEffectiveTracks,
} from '../../src/stores/timeline/trackGroups/trackGroupEffectiveState';
import {
  buildTrackGroupDisplay,
  buildTrackGroupSummaryBars,
  buildTrackGroupViewTracks,
} from '../../src/components/timeline/utils/trackGroupDisplayRows';
import type { TimelineTrack } from '../../src/types/timeline';
import { createMockClip, createMockTrack } from '../helpers/mockData';

function layoutOf(ids: string[], audioIds: string[] = []): TrackGroupLayout {
  return {
    tracks: [
      ...ids.map(id => createMockTrack({ id, type: 'video' })),
      ...audioIds.map(id => createMockTrack({ id, type: 'audio' })),
    ],
    trackGroups: [],
  };
}

function order(layout: TrackGroupLayout): string[] {
  return layout.tracks.map(track => track.id);
}

function membership(layout: TrackGroupLayout): Record<string, string | undefined> {
  return Object.fromEntries(layout.tracks.map(track => [track.id, track.trackGroupId]));
}

function ok<T extends { ok: boolean }>(result: T): Extract<T, { ok: true }> {
  if (!result.ok) throw new Error(`expected ok: ${JSON.stringify(result)}`);
  return result as Extract<T, { ok: true }>;
}

describe('track group model', () => {
  it('groups scattered tracks into one contiguous block where the first one was', () => {
    const result = ok(createTrackGroupInLayout(layoutOf(['a', 'b', 'c', 'd']), { trackIds: ['b', 'd'] }, { id: 'g1', name: 'Lights' }));
    expect(order(result)).toEqual(['a', 'b', 'd', 'c']);
    expect(membership(result)).toEqual({ a: undefined, b: 'g1', d: 'g1', c: undefined });
    expect(result.trackGroups).toEqual([{ id: 'g1', name: 'Lights' }]);
  });

  it('nests groups and keeps every block contiguous', () => {
    const first = ok(createTrackGroupInLayout(layoutOf(['a', 'b', 'c', 'd', 'e']), { trackIds: ['b', 'c'] }, { id: 'inner' }));
    const outer = ok(createTrackGroupInLayout(first, { groupIds: ['inner'], trackIds: ['e'] }, { id: 'outer' }));
    expect(order(outer)).toEqual(['a', 'b', 'c', 'e', 'd']);
    expect(outer.trackGroups.find(group => group.id === 'inner')?.parentGroupId).toBe('outer');
    expect(membership(outer)).toMatchObject({ b: 'inner', c: 'inner', e: 'outer' });

    // A new group from tracks inside "inner" lands inside "inner" (innermost common group).
    const deeper = ok(createTrackGroupInLayout(outer, { trackIds: ['c'] }, { id: 'deep' }));
    expect(deeper.trackGroups.find(group => group.id === 'deep')?.parentGroupId).toBe('inner');
  });

  it('refuses mixed video/audio groups and groups inside themselves', () => {
    expect(createTrackGroupInLayout(layoutOf(['v'], ['a']), { trackIds: ['v', 'a'] }, { id: 'g' }))
      .toEqual({ ok: false, error: 'Video tracks and audio tracks cannot share a group.' });
    const nested = ok(createTrackGroupInLayout(layoutOf(['a', 'b']), { trackIds: ['a', 'b'] }, { id: 'outer' }));
    const inner = ok(createTrackGroupInLayout(nested, { trackIds: ['b'] }, { id: 'inner' }));
    expect(moveTrackGroupItemsInLayout(inner, { groupIds: ['outer'] }, { parentGroupId: 'inner' }))
      .toEqual({ ok: false, error: 'A group cannot be placed inside itself.' });
  });

  it('dissolves a group into its parent, keeping order and nested groups', () => {
    const inner = ok(createTrackGroupInLayout(layoutOf(['a', 'b', 'c']), { trackIds: ['b'] }, { id: 'inner' }));
    const outer = ok(createTrackGroupInLayout(inner, { trackIds: ['a', 'c'], groupIds: ['inner'] }, { id: 'outer' }));
    const dissolved = ok(dissolveTrackGroupInLayout(outer, 'outer'));
    expect(order(dissolved)).toEqual(order(outer));
    expect(dissolved.trackGroups).toEqual([{ id: 'inner', name: 'Group 1' }]);
    expect(membership(dissolved)).toEqual({ a: undefined, b: 'inner', c: undefined });
  });

  it('moves tracks into and out of groups and whole groups between items', () => {
    const grouped = ok(createTrackGroupInLayout(layoutOf(['a', 'b', 'c', 'd']), { trackIds: ['a', 'b'] }, { id: 'g' }));
    const into = ok(moveTrackGroupItemsInLayout(grouped, { trackIds: ['d'] }, { parentGroupId: 'g' }));
    expect(order(into)).toEqual(['a', 'b', 'd', 'c']);
    expect(into.tracks.find(track => track.id === 'd')?.trackGroupId).toBe('g');

    const out = ok(removeTracksFromGroupsInLayout(into, ['a']));
    expect(order(out)).toEqual(['b', 'd', 'a', 'c']);
    expect(out.tracks.find(track => track.id === 'a')?.trackGroupId).toBeUndefined();

    const movedGroup = ok(moveTrackGroupItemsInLayout(out, { groupIds: ['g'] }, {
      parentGroupId: null,
      anchor: { id: 'c', kind: 'track', placeBelow: true },
    }));
    expect(order(movedGroup)).toEqual(['a', 'c', 'b', 'd']);
  });

  it('repairs dangling references, cycles, empty groups and broken contiguity', () => {
    const tracks: TimelineTrack[] = [
      createMockTrack({ id: 'a', trackGroupId: 'g' }),
      createMockTrack({ id: 'x' }),
      createMockTrack({ id: 'b', trackGroupId: 'g' }),
      createMockTrack({ id: 'c', trackGroupId: 'missing' }),
    ];
    const normalized = normalizeTrackGroupLayout(tracks, [
      { id: 'g', name: 'G' },
      { id: 'loop1', name: 'L1', parentGroupId: 'loop2' },
      { id: 'loop2', name: 'L2', parentGroupId: 'loop1' },
      { id: 'empty', name: 'E' },
    ]);
    expect(order(normalized)).toEqual(['a', 'b', 'x', 'c']);
    expect(normalized.tracks.find(track => track.id === 'c')?.trackGroupId).toBeUndefined();
    expect(normalized.trackGroups.map(group => group.id)).toEqual(['g']);
  });

  it('leaves layouts without groups untouched (same references)', () => {
    const layout = layoutOf(['a', 'b']);
    const normalized = normalizeTrackGroupLayout(layout.tracks, layout.trackGroups);
    expect(normalized.tracks).toBe(layout.tracks);
    expect(normalized.trackGroups).toBe(layout.trackGroups);
    expect(resolveEffectiveTracks(layout.tracks, [])).toBe(layout.tracks);
    expect(buildTrackGroupViewTracks(layout.tracks, [])).toBe(layout.tracks);
  });
});

describe('track group switches', () => {
  it('combine with the tracks\' own switches without overwriting them', () => {
    const grouped = ok(createTrackGroupInLayout(
      { tracks: [createMockTrack({ id: 'a' }), createMockTrack({ id: 'b', visible: false }), createMockTrack({ id: 'c' })], trackGroups: [] },
      { trackIds: ['a', 'b'] },
      { id: 'g' },
    ));
    const groups = grouped.trackGroups.map(group => ({ ...group, visible: false, solo: true, locked: true }));
    const effective = resolveEffectiveTracks(grouped.tracks, groups);
    expect(effective.map(track => [track.id, track.visible, track.solo, track.locked === true])).toEqual([
      ['a', false, true, true],
      ['b', false, true, true],
      ['c', true, false, false],
    ]);
    // The store tracks keep their own state.
    expect(grouped.tracks.map(track => track.visible)).toEqual([true, false, true]);
    expect(isTrackLockedWithGroups(grouped.tracks[0], groups)).toBe(true);
    expect(isTrackLockedWithGroups(grouped.tracks[2], groups)).toBe(false);
    // Showing the group again brings back each track's own visibility.
    const shown = resolveEffectiveTracks(grouped.tracks, groups.map(group => ({ ...group, visible: true })));
    expect(shown.map(track => track.visible)).toEqual([true, false, true]);
  });

  it('mutes audio tracks through their audio state too', () => {
    const tracks = [createMockTrack({ id: 'a', type: 'audio', trackGroupId: 'g', audioState: { muted: false, solo: false } as TimelineTrack['audioState'] })];
    const [effective] = resolveEffectiveTracks(tracks, [{ id: 'g', name: 'G', muted: true }]);
    expect(effective.muted).toBe(true);
    expect(effective.audioState?.muted).toBe(true);
    expect(tracks[0].audioState?.muted).toBe(false);
  });
});

describe('track group display rows', () => {
  it('adds a header row per group, indents members and hides collapsed members', () => {
    const tracks: TimelineTrack[] = [
      createMockTrack({ id: 'a' }),
      createMockTrack({ id: 'b', trackGroupId: 'outer' }),
      createMockTrack({ id: 'c', trackGroupId: 'inner' }),
      createMockTrack({ id: 'd', trackGroupId: 'inner' }),
    ];
    const groups = [{ id: 'outer', name: 'Outer' }, { id: 'inner', name: 'Inner', parentGroupId: 'outer' }];
    const open = buildTrackGroupDisplay(tracks, groups);
    expect(open.rows.map(row => row.id)).toEqual(['a', 'trackgroup:outer', 'b', 'trackgroup:inner', 'c', 'd']);
    expect(open.members.get('c')).toEqual({ depth: 2, groupId: 'inner' });
    expect(open.groupRows.get('trackgroup:outer')).toMatchObject({ depth: 0, childCount: 2, trackIds: ['b', 'c', 'd'] });

    const collapsed = buildTrackGroupDisplay(tracks, [{ ...groups[0], collapsed: true }, groups[1]]);
    expect(collapsed.rows.map(row => row.id)).toEqual(['a', 'trackgroup:outer']);
  });

  it('merges member clips into summary bars', () => {
    const clips = [
      createMockClip({ id: '1', trackId: 'b', startTime: 0, duration: 2 }),
      createMockClip({ id: '2', trackId: 'c', startTime: 1, duration: 3 }),
      createMockClip({ id: '3', trackId: 'c', startTime: 6, duration: 1 }),
      createMockClip({ id: '4', trackId: 'a', startTime: 0, duration: 10 }),
    ];
    expect(buildTrackGroupSummaryBars(clips, ['b', 'c'])).toEqual([
      { start: 0, end: 4, clipCount: 2 },
      { start: 6, end: 7, clipCount: 1 },
    ]);
  });
});
