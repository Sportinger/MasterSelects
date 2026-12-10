import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { MediaFile } from '../../src/stores/mediaStore/types';

const state = vi.hoisted(() => ({
  files: [] as Array<Partial<MediaFile>>, identities: new Map<string, { hash: string; length: number }>(), stored: new Set<string>(),
  deferred: new Set<string>(), opened: new Map<string, File>(), standIns: new Set<unknown>(), loadOriginals: vi.fn(),
}));
vi.mock('../../src/stores/mediaStore', () => ({ useMediaStore: { getState: () => ({ files: state.files }) } }));
vi.mock('../../src/services/mediaRuntime/remoteFile', () => ({ isStandIn: (file: unknown) => state.standIns.has(file) }));
vi.mock('../../src/services/project/linkedMediaDemand', () => ({
  isLinkedMediaDeferred: (id: string) => state.deferred.has(id),
  requestLinkedMedia: async (id: string) => {
    const file = state.opened.get(id); if (!file) return false;
    state.files = state.files.map(item => item.id === id ? { ...item, file } : item); state.deferred.delete(id); return true;
  },
}));
vi.mock('../../src/services/project/repository/transaction/editorLinkedMediaConnection', () => ({ embeddedOriginalReference: (_session: unknown, item: { id: string }) => state.identities.get(item.id) ?? null }));
vi.mock('../../src/services/collab/media/sharedMedia', () => ({ loadOriginalsForExport: (...args: unknown[]) => state.loadOriginals(...args) }));
vi.mock('../../src/services/logger', () => ({ Logger: { create: () => ({ info: vi.fn(), warn: vi.fn(), error: vi.fn() }) } }));

import { fetchRemoteOriginals, gatherableMedia, readableOriginal, scanGatherSources } from '../../src/services/project/gather/gatherSources';

const session = { client: { hasStoredBlob: async (identity: { hash: string }) => state.stored.has(identity.hash) } } as never;
const file = (name: string, size: number) => new File([new Uint8Array(size)], name);
const id = (hash: string, length: number) => ({ hash: `sha256:${hash.padEnd(64, '0')}`, length });

beforeEach(() => {
  state.files = []; state.identities.clear(); state.stored.clear(); state.deferred.clear(); state.opened.clear(); state.standIns.clear();
  state.loadOriginals.mockReset();
});

describe('gather source scan', () => {
  it('sorts media into embedded, ready, fetch and missing, with a reason for each problem', async () => {
    const remote = file('remote.mov', 50); state.standIns.add(remote);
    const changed = file('changed.wav', 9);
    state.files = [
      { id: 'stored', name: 'stored.mp4', type: 'video', fileSize: 100 },
      { id: 'loaded', name: 'loaded.mp4', type: 'video', file: file('loaded.mp4', 20) },
      { id: 'deferred', name: 'deferred.mp4', type: 'video' },
      { id: 'remote', name: 'remote.mov', type: 'video', file: remote },
      { id: 'changed', name: 'changed.wav', type: 'audio', file: changed },
      { id: 'offline', name: 'offline.png', type: 'image' },
      { id: 'unverified', name: 'new.mp4', type: 'video', file: file('new.mp4', 3) },
    ];
    state.identities.set('stored', id('a', 100)); state.stored.add(id('a', 100).hash);
    state.identities.set('loaded', id('b', 20));
    state.identities.set('deferred', id('c', 30)); state.deferred.add('deferred'); state.opened.set('deferred', file('deferred.mp4', 30));
    state.identities.set('remote', id('d', 50));
    state.identities.set('changed', id('e', 10));
    state.identities.set('offline', id('f', 7));
    const scan = await scanGatherSources(session);
    const status = Object.fromEntries(scan.items.map(item => [item.id, item.status]));
    expect(status).toEqual({ stored: 'embedded', loaded: 'ready', deferred: 'ready', remote: 'fetch', changed: 'missing', offline: 'missing', unverified: 'missing' });
    expect(scan.counts).toEqual({ embedded: 1, ready: 2, fetch: 1, missing: 3 });
    expect(scan.totalBytes).toBe(100 + 20 + 30 + 50);
    expect(scan.items.find(item => item.id === 'changed')?.reason).toMatch(/different size/);
    expect(scan.items.find(item => item.id === 'unverified')?.reason).toMatch(/content check/);
  });

  it('leaves out live inputs and frame sequences, which have no single original', () => {
    const media = gatherableMedia([{ id: 'live', liveInput: {} }, { id: 'seq', modelSequence: {} }, { id: 'clip' }] as never);
    expect(media.map(item => item.id)).toEqual(['clip']);
  });

  it('fetches only remote originals and names the ones no device or cloud answered', async () => {
    state.loadOriginals.mockImplementation(async (ids: string[]) => { if (ids[0] === 'r2') throw new Error('offline'); });
    const failed = await fetchRemoteOriginals([
      { id: 'r1', name: 'one.mov', status: 'fetch' }, { id: 'r2', name: 'two.mov', status: 'fetch' }, { id: 'x', name: 'local.mov', status: 'ready' },
    ] as never);
    expect(state.loadOriginals).toHaveBeenCalledTimes(2);
    expect(failed).toEqual(['two.mov']);
  });

  it('hands out a file for the archive only while its size still matches the verified identity', () => {
    const current = file('clip.mov', 10); state.files = [{ id: 'clip', file: current }];
    expect(readableOriginal('clip', id('a', 10))).toBe(current);
    expect(readableOriginal('clip', id('a', 11))).toBeNull();
    state.standIns.add(current);
    expect(readableOriginal('clip', id('a', 10))).toBeNull();
  });
});
