// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ThumbnailPersistentTier } from '../../src/services/thumbnailCache/persistentTier';
import { decodeFrames, encodeFrames, readProjectFrames } from '../../src/services/thumbnailCache/projectFrames';
import type { StoredSourceThumbnailFrame as Frame } from '../../src/services/thumbnailCache/types';

const db = vi.hoisted(() => ({
  getSourceThumbnails: vi.fn(),
  getSourceThumbnailsByHash: vi.fn(),
  saveSourceThumbnailsBatch: vi.fn(),
  deleteSourceThumbnails: vi.fn(),
}));
const active = vi.hoisted(() => vi.fn());
vi.mock('../../src/services/projectDB', () => ({ projectDB: db }));
vi.mock('../../src/services/project/repository/lifecycle/activeRepositorySession', () => ({
  getActiveRepositorySession: active,
}));

const hash = 'a'.repeat(64);
const id = 'video/one';
function frame(secondIndex: number): Frame {
  return {
    id: id + '_' + String(secondIndex).padStart(6, '0'),
    mediaFileId: id, fileHash: hash, secondIndex, generationVersion: 2,
    blob: new Blob(['jpeg' + secondIndex], { type: 'image/jpeg' }),
  };
}

function folder(writable = true) {
  const files = new Map<string, Blob>();
  const root = {
    async getDirectoryHandle() { return root; },
    async getFileHandle(name: string, opts?: { create?: boolean }) {
      if (!files.has(name) && !opts?.create) throw new DOMException('missing', 'NotFoundError');
      return {
        getFile: async () => files.get(name),
        createWritable: async () => {
          let pending: Blob;
          return {
            async write(blob: Blob) { pending = blob; },
            async close() { files.set(name, pending); },
          };
        },
      };
    },
    async removeEntry(name: string) { files.delete(name); },
  } as unknown as FileSystemDirectoryHandle;
  active.mockReturnValue({ location: { kind: 'fsa', handle: root }, opening: { writable } });
  return { root, files };
}

const log = { debug: vi.fn(), warn: vi.fn() };
const tier = () => new ThumbnailPersistentTier(log);

beforeEach(() => {
  vi.resetAllMocks();
  db.getSourceThumbnails.mockResolvedValue([]);
  db.getSourceThumbnailsByHash.mockResolvedValue([]);
});

describe('timeline thumbnails in a folder project', () => {
  it('restores a sparse source in a fresh browser without losing the source seconds', async () => {
    const { files } = folder();
    await tier().writer(id, hash)!([frame(489), frame(0), frame(1899)]);
    expect(files.size).toBe(1);
    expect([...files.keys()][0]).toMatch(/^[a-f0-9]{64}\.mst$/);
    const restored = await tier().loadFrames(id, 'legacy-' + hash + '-616263');
    expect(restored?.map(f => f.secondIndex)).toEqual([0, 489, 1899]);
    expect(await restored?.[1].blob.text()).toBe('jpeg489');
    expect(db.saveSourceThumbnailsBatch).toHaveBeenCalledOnce();
    expect(db.saveSourceThumbnailsBatch.mock.calls[0][0][1].id).toBe('video/one_000489');
  });

  it('backfills an older browser cache and unions missing seconds in both directions', async () => {
    const { root } = folder();
    db.getSourceThumbnails.mockResolvedValue([frame(0), frame(5)]);
    await tier().loadFrames(id, hash);
    db.getSourceThumbnails.mockResolvedValue([frame(5), frame(10)]);
    const restored = await tier().loadFrames(id, hash);
    expect(restored?.map(f => f.secondIndex)).toEqual([0, 5, 10]);
    expect(db.saveSourceThumbnailsBatch.mock.calls[0][0].map((f: Frame) => f.secondIndex)).toEqual([0]);
    expect(await readProjectFrames(root, id, hash)).toHaveLength(3);
  });

  it('keeps the original project for queued writes and respects read-only sessions', async () => {
    const first = folder();
    const write = tier().writer(id, hash)!;
    const second = folder(false);
    await write([frame(1)]);
    expect(first.files.size).toBe(1);
    expect(second.files.size).toBe(0);
    expect(tier().writer(id, hash)).toBeUndefined();
    active.mockReturnValue({ location: { kind: 'fsa', handle: first.root }, opening: { writable: false } });
    db.saveSourceThumbnailsBatch.mockRejectedValue(new Error('quota'));
    expect(await tier().loadFrames(id, hash)).toHaveLength(1);
    await tier().deleteSource(id);
    expect(first.files.size).toBe(1);
  });

  it('rejects changed source identities, incompatible versions and damaged files', async () => {
    const { files } = folder();
    const data = await encodeFrames(id, hash, [frame(2)]);
    expect(await decodeFrames(data, 'other', hash)).toEqual([]);
    expect(await decodeFrames(data, id, 'another')).toEqual([]);
    await expect(encodeFrames(id, hash, [{ ...frame(0), generationVersion: 1 }])).rejects.toThrow();
    await tier().writer(id, hash)!([frame(2)]);
    const name = [...files.keys()][0];
    files.set(name, data.slice(0, -1));
    expect(await tier().loadFrames(id, hash)).toBeNull();
    expect(log.warn).toHaveBeenCalled();
    await tier().deleteSource(id);
    expect(files.size).toBe(0);
  });

  it('keeps browser-only sessions working and ignores stale IndexedDB entries', async () => {
    active.mockReturnValue({ location: { kind: 'opfs' } });
    db.getSourceThumbnails.mockResolvedValue([frame(0), { ...frame(1), fileHash: 'old' }]);
    expect(await tier().loadFrames(id, hash)).toEqual([frame(0)]);
    expect(tier().writer(id, hash)).toBeUndefined();
  });
});
