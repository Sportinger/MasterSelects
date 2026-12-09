import { beforeEach, describe, expect, it, vi } from 'vitest';

import { resolveDragCompanionClipIds } from '../../src/components/timeline/utils/clipDragOperations';
import { collectTrimGestureEdges } from '../../src/components/timeline/utils/clipTrimScope';
import { executeBatchCore } from '../../src/services/aiTools/handlers/batch';
import { subscribeEditRejections } from '../../src/services/editRejection';
import { useTimelineStore } from '../../src/stores/timeline';
import { resolveClipMoveRequest } from '../../src/stores/timeline/editOperations';
import { clampEdgeDeltaToNeighbors, findNewClipOverlaps } from '../../src/stores/timeline/helpers/clipTrackRoom';
import type { TimelineClip } from '../../src/types/timeline';
import { createMockClip, createMockTrack } from '../helpers/mockData';

const tracks = [
  createMockTrack({ id: 'v2', name: 'Video 2', type: 'video' }),
  createMockTrack({ id: 'v1', name: 'Video 1', type: 'video' }),
  createMockTrack({ id: 'a1', name: 'Sound', type: 'audio' }),
  createMockTrack({ id: 'm1', name: 'MIDI 1', type: 'midi' }),
];

function pair(name: string, startTime: number, duration: number, inPoint = 2): TimelineClip[] {
  const shared = { name, startTime, duration, inPoint, outPoint: inPoint + duration };
  return [
    createMockClip({ ...shared, id: name, trackId: 'v1', linkedClipId: `${name}-sound`, source: { type: 'video', naturalDuration: 60 } }),
    createMockClip({ ...shared, id: `${name}-sound`, trackId: 'a1', linkedClipId: name, source: { type: 'audio', naturalDuration: 60 } }),
  ];
}

const harborAndDancer = () => [...pair('harbor', 0, 4.5), ...pair('dancer', 4.5, 5)];
const state = () => useTimelineStore.getState();
const clip = (id: string) => state().clips.find(candidate => candidate.id === id)!;
const load = (clips: TimelineClip[]) => useTimelineStore.setState({
  clips, tracks, selectedClipIds: new Set(), clipKeyframes: new Map(), expandedTracks: new Set(), isExporting: false,
});

function dragTo(clipId: string, startTime: number, options: { alone?: boolean } = {}) {
  const resolution = resolveClipMoveRequest({
    id: 'drag', clips: state().clips, tracks: state().tracks, clipId, requestedStartTime: startTime,
    includeLinked: !options.alone, excludeClipIds: [clipId, clip(clipId).linkedClipId!],
    getPositionWithResistance: (id, time, trackId, duration, excluded, planned) =>
      state().getPositionWithResistance(id, time, trackId, duration, 100, excluded ? [...excluded] : undefined, planned),
  });
  return state().applyTimelineEditOperation(
    { id: 'drag', type: 'move-clips-resolved', resolvedMoves: resolution.resolvedMoves }, { source: 'ui' },
  );
}

describe('clip edges stop at the neighbour', () => {
  beforeEach(() => load(harborAndDancer()));

  it.each([
    ['left', 'dancer', -1], ['right', 'harbor', 1],
  ] as const)('stops the %s edge of adjacent clips', (edge, id, delta) => {
    expect(clampEdgeDeltaToNeighbors([{ clip: clip(id), edge }], state().clips, tracks, delta)).toBe(0);
    expect(clampEdgeDeltaToNeighbors([{ clip: clip(id), edge }], state().clips, tracks, -delta)).toBe(-delta);
  });

  it('closes a gap but not more, and the tightest clip limits all', () => {
    const clips = [...pair('harbor', 0, 4), ...pair('dancer', 5, 4)];
    clips[1] = { ...clips[1], duration: 4.4 };
    const map = new Map(clips.map(candidate => [candidate.id, candidate]));
    const edges = (includeLinked: boolean) => collectTrimGestureEdges(map.get('dancer')!, 'left', map, { includeLinked });
    expect(clampEdgeDeltaToNeighbors(edges(false), clips, tracks, -3)).toBeCloseTo(-1);
    expect(clampEdgeDeltaToNeighbors(edges(true), clips, tracks, -3)).toBeCloseTo(-0.6);
  });

  it('lets a rolled neighbour move along and MIDI clips stack', () => {
    const [harbor, , dancer] = state().clips;
    expect(clampEdgeDeltaToNeighbors([{ clip: harbor, edge: 'right' }, { clip: dancer, edge: 'left' }], state().clips, tracks, 1)).toBe(1);
    const midi = [0, 2].map(startTime => createMockClip({ id: `m${startTime}`, trackId: 'm1', startTime, duration: 2 }));
    expect(clampEdgeDeltaToNeighbors([{ clip: midi[1], edge: 'left' }], midi, tracks, -1)).toBe(-1);
  });

  it('a clip that already overlaps can only be pulled back', () => {
    const [harbor, , dancer] = state().clips;
    const old = [harbor, { ...dancer, startTime: 3.5, duration: 6 }];
    expect(clampEdgeDeltaToNeighbors([{ clip: old[1], edge: 'left' }], old, tracks, -1)).toBe(0);
    expect(clampEdgeDeltaToNeighbors([{ clip: old[0], edge: 'right' }], old, tracks, 1)).toBe(0);
    expect(clampEdgeDeltaToNeighbors([{ clip: old[1], edge: 'left' }], old, tracks, 0.5)).toBe(0.5);
    expect(findNewClipOverlaps(old, [harbor, { ...old[1], startTime: 4, duration: 5.5 }], tracks, 30)).toEqual([]);
    expect(findNewClipOverlaps(old, [harbor, { ...old[1], startTime: 3, duration: 6.5 }], tracks, 30)).toHaveLength(1);
  });
});

describe('the timeline store refuses new overlaps', () => {
  beforeEach(() => load(harborAndDancer()));

  it('refuses a trim over the neighbour and says why', () => {
    const before = state().clips;
    const notice = vi.fn();
    const stop = subscribeEditRejections(notice);
    const result = state().applyTimelineEditOperation({
      id: 'trim', type: 'trim-clip', clipId: 'dancer', inPoint: 1, outPoint: 7, startTime: 3.5,
    }, { source: 'ui' });
    stop();
    expect(result).toMatchObject({ success: false, warnings: [{ code: 'clip-overlap' }] });
    expect(result.warnings[0].message).toBe('"dancer" would overlap "harbor" on Video 1 (3.5 s to 4.5 s).');
    expect(notice).toHaveBeenCalledWith(expect.objectContaining({ message: result.warnings[0].message }));
    expect(state().clips).toBe(before);
  });

  it('ripple and rolling edits still work', () => {
    expect(state().applyTimelineEditOperation({ id: 'roll', type: 'rolling-edit', clipId: 'dancer', edge: 'start', time: 3.5 }, { source: 'ui' }).success).toBe(true);
    expect(clip('harbor-sound').duration).toBeCloseTo(3.5);
    expect(clip('dancer-sound').startTime).toBeCloseTo(3.5);
    expect(state().applyTimelineEditOperation({ id: 'ripple', type: 'ripple-trim-edge-to-time', clipIds: ['harbor'], edge: 'end', time: 2 }, { source: 'ui' }).success).toBe(true);
    expect(clip('dancer').startTime).toBeCloseTo(2);
    expect(clip('dancer-sound').startTime).toBeCloseTo(2);
  });

  it('refuses a plain move onto another clip', () => {
    const result = state().applyTimelineEditOperation({
      id: 'move', type: 'move-clips', moves: [{ clipId: 'dancer', startTime: 3 }],
    }, { source: 'ai-tool' });
    expect(result.warnings[0].code).toBe('clip-overlap');
    expect(clip('dancer').startTime).toBe(4.5);
  });

  it('sound follows its picture to another track without landing on other sound', () => {
    const result = state().applyTimelineEditOperation({
      id: 'pip', type: 'move-clips', moves: [{ clipId: 'dancer', startTime: 1, trackId: 'v2' }],
    }, { source: 'ui' });
    expect(result.success).toBe(true);
    expect(clip('dancer')).toMatchObject({ trackId: 'v2', startTime: 1 });
    const sound = clip('dancer-sound');
    expect(sound.startTime).toBe(1);
    expect(sound.trackId).not.toBe('a1');
    expect(state().tracks.find(track => track.id === sound.trackId)?.type).toBe('audio');
  });
});

describe('dragging a clip over another one', () => {
  beforeEach(() => load(harborAndDancer()));

  it.each(['dancer', 'dancer-sound'])('keeps the sound on its track when %s is dragged', (id) => {
    expect(dragTo(id, 3).success).toBe(true);
    expect(clip('harbor').duration).toBeCloseTo(3);
    expect(clip('harbor-sound').duration).toBeCloseTo(3);
    expect(clip('dancer').startTime).toBeCloseTo(3);
    expect(clip('dancer-sound')).toMatchObject({ trackId: 'a1' });
    expect(clip('dancer-sound').startTime).toBeCloseTo(3);
    expect(state().tracks).toHaveLength(tracks.length);
  });

  it('still avoids sound that stays, such as music', () => {
    load([...pair('harbor', 0, 4.5).slice(0, 1), ...pair('dancer', 4.5, 5),
      createMockClip({ id: 'music', name: 'music', trackId: 'a1', startTime: 0, duration: 4.5, source: { type: 'audio' } })]);
    expect(dragTo('dancer', 3).success).toBe(true);
    expect(clip('music').duration).toBe(4.5);
    expect(clip('dancer-sound').trackId).not.toBe('a1');
  });

  it('Alt leaves a selected partner behind and moves one side of selected pairs', () => {
    const clips = new Map(harborAndDancer().map(candidate => [candidate.id, candidate]));
    expect(resolveDragCompanionClipIds('dancer', ['dancer-sound'], clips, true)).toBeUndefined();
    expect(resolveDragCompanionClipIds('dancer', ['dancer-sound'], clips, false)).toEqual(['dancer-sound']);
    expect(resolveDragCompanionClipIds('dancer-sound', ['dancer', 'harbor', 'harbor-sound'], clips, true)).toEqual(['harbor-sound']);
  });
});

describe('agent batches', () => {
  it('shifts adjacent clips one by one in either order', async () => {
    load(harborAndDancer());
    const result = await executeBatchCore({ staggerDelayMs: 0, actions: [
      { tool: 'moveClip', args: { clipId: 'harbor', newStartTime: 2 } },
      { tool: 'moveClip', args: { clipId: 'dancer', newStartTime: 6.5 } },
    ] });
    expect(result).toMatchObject({ success: true, data: { succeeded: 2, failed: 0 } });
    expect([clip('harbor').startTime, clip('dancer').startTime, clip('harbor-sound').startTime]).toEqual([2, 6.5, 2]);
  });

  it('reports a move that never gets room', async () => {
    load(harborAndDancer());
    const result = await executeBatchCore({ staggerDelayMs: 0, actions: [{ tool: 'moveClip', args: { clipId: 'dancer', newStartTime: 2 } }] });
    expect(result.success).toBe(false);
    expect((result.data as { results: Array<{ error: string }> }).results[0].error).toContain('would overlap "harbor" on Video 1');
  });
});
