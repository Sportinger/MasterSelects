import { describe, expect, it, vi } from 'vitest';

// "Generation incomplete:" reached the error ledger with nothing after the colon: the frame counts were in a
// details object the report did not show, and its file name became the error name. The message now carries
// the counts, and the report no file name.
vi.mock('../../src/services/project/ProjectFileService', () => ({
  projectFileService: {
    isProjectOpen: () => true,
    getProxyFrameIndices: async () => new Set<number>(),
    createProxyFrameWriter: async () => ({ saveFrame: async () => true, close: async () => {} }),
    deleteEntry: async () => {},
  },
}));
vi.mock('../../src/services/proxyGenerator', () => ({
  // The decoder stopped after 120 of 300 frames (10 s at 30 fps).
  getProxyGenerator: () => ({
    generate: async () => ({ fps: 30, frameIndices: new Set(Array.from({ length: 120 }, (_, index) => index)) }),
  }),
}));

import { Logger } from '../../src/services/logger';
import type { MediaFile, MediaState } from '../../src/stores/mediaStore';
import { createProxySlice, type ProxyActions } from '../../src/stores/mediaStore/slices/proxySlice';

describe('an incomplete proxy', () => {
  it('says how many frames it has and expected, without the file name in the message', async () => {
    const media = {
      id: 'clip-1', name: 'Holiday 2026.mp4', type: 'video', parentId: null, createdAt: 1, url: 'blob:x',
      file: new File(['x'], 'Holiday 2026.mp4', { type: 'video/mp4' }), duration: 10, fps: 30, proxyStatus: 'none',
      sceneCutAnalysis: undefined,
    } as unknown as MediaFile;
    let state = { files: [media], currentlyGeneratingProxyId: null } as unknown as MediaState;
    const set = (partial: Partial<MediaState> | ((current: MediaState) => Partial<MediaState>)) => {
      state = { ...state, ...(typeof partial === 'function' ? partial(state) : partial) };
    };
    const actions: ProxyActions = createProxySlice(set, () => ({ ...state, ...actions }));
    await actions.generateProxy(media.id);
    expect(state.files[0]!.proxyStatus).toBe('error');
    const entry = Logger.getBuffer('ERROR').findLast(item => item.message.startsWith('Generation incomplete'));
    expect(entry?.message).toBe('Generation incomplete: 120 of 300 frames (120 written, 30 fps, duration 10 s)');
    expect(entry?.message).not.toContain('Holiday');
    expect((entry?.data as { name?: unknown }).name).toBeUndefined();
  });
});
