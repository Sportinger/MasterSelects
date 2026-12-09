import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

// In a repository session (browser and folder projects) captureSnapshot does nothing: only a
// history batch opens the editor transaction that becomes one Undo step. Paste used
// captureSnapshot, so Ctrl+Z did not take a paste back. The paste, and a track that the
// paste had to create because the target track was occupied, must land in one transaction.
const runtime = vi.hoisted(() => ({
  session: {} as object | null,
  live: new Set<object>(),
  running: null as object | null,
  begin: vi.fn(),
  commit: vi.fn(),
  ownRevisions: [] as string[],
}));

vi.mock('../../src/services/project/repository/transaction/editorMutationRuntime', () => ({
  getEditorRepositorySession: () => runtime.session,
  getEditorTransactionToken: () => runtime.running,
  beginEditorTransaction: () => { const token = {}; runtime.live.add(token); runtime.begin(token); return token; },
  ownsEditorTransaction: (token: object) => runtime.live.has(token),
  commitEditorTransaction: (token: object) => { runtime.commit(token); runtime.live.delete(token); },
  cancelEditorTransaction: (token: object) => { runtime.live.delete(token); },
  runEditorOwnRevision: (_label: string, source: string, action: () => unknown) => { runtime.ownRevisions.push(source); return action(); },
  runEditorTransaction: (token: object, action: () => unknown) => {
    const previous = runtime.running; runtime.running = token;
    try { return action(); } finally { runtime.running = previous; }
  },
}));

type TimelineModule = typeof import('../../src/stores/timeline');
type MediaModule = typeof import('../../src/stores/mediaStore');
let timeline: TimelineModule;
let media: MediaModule;

beforeAll(async () => {
  // The global test setup may already hold the real modules; load fresh ones against the mock.
  vi.resetModules();
  timeline = await import('../../src/stores/timeline');
  media = await import('../../src/stores/mediaStore');
}, 120_000);

beforeEach(() => {
  runtime.session = {}; runtime.live.clear(); runtime.running = null; runtime.begin.mockClear(); runtime.commit.mockClear();
  runtime.ownRevisions = [];
});
afterEach(() => { runtime.session = null; });

describe('paste in a repository session', () => {
  it('writes the paste and the track it creates in one editor transaction', async () => {
    const file = new File(['media'], 'video.mp4', { type: 'video/mp4' });
    vi.mocked(media.useMediaStore.getState).mockReturnValue({
      files: [{ id: 'media-video', name: 'video.mp4', file, duration: 12 }],
    } as unknown as ReturnType<typeof media.useMediaStore.getState>);
    const { useTimelineStore, DEFAULT_TRACKS, DEFAULT_TRANSFORM } = timeline;
    useTimelineStore.setState({
      tracks: DEFAULT_TRACKS,
      clips: [],
      clipKeyframes: new Map(),
      selectedClipIds: new Set(),
      expandedTracks: new Set(),
      targetTrackIdByType: {},
      playheadPosition: 0,
      clipboardData: [{
        id: 'source', trackId: 'video-1', trackType: 'video', name: 'video.mp4', mediaFileId: 'media-video',
        startTime: 0, duration: 5, inPoint: 0, outPoint: 5, sourceType: 'video', naturalDuration: 12,
        transform: structuredClone(DEFAULT_TRANSFORM), effects: [],
      }],
    });
    const writes: Array<{ clips: number; tracks: number; inTransaction: boolean }> = [];
    const stop = useTimelineStore.subscribe((state, previous) => {
      if (state.clips !== previous.clips || state.tracks !== previous.tracks) {
        writes.push({ clips: state.clips.length, tracks: state.tracks.length, inTransaction: runtime.live.size > 0 });
      }
    });

    // One paste per video track fills them all; the next one has to create a track.
    const pastes = DEFAULT_TRACKS.filter(track => track.type === 'video').length + 1;
    for (let index = 0; index < pastes; index += 1) useTimelineStore.getState().pasteClips();
    stop();

    const state = useTimelineStore.getState();
    expect(state.clips).toHaveLength(pastes);
    expect(new Set(state.clips.map(clip => clip.trackId)).size).toBe(pastes);
    expect(state.tracks.length).toBe(DEFAULT_TRACKS.length + 1);
    expect(runtime.begin).toHaveBeenCalledTimes(pastes);
    expect(runtime.commit).toHaveBeenCalledTimes(pastes);
    expect(runtime.live.size, 'no transaction is left open').toBe(0);
    expect(writes.filter(write => !write.inTransaction), 'every paste write runs inside its transaction').toEqual([]);

    // The media reload finishes after the paste: a background revision, not another Undo step.
    await vi.waitFor(() => expect(useTimelineStore.getState().clips.every(clip => clip.isLoading === false)).toBe(true));
    expect(runtime.ownRevisions.length).toBeGreaterThan(0);
    expect(new Set(runtime.ownRevisions)).toEqual(new Set(['background']));
    expect(runtime.begin).toHaveBeenCalledTimes(pastes);
  });
});
