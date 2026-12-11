import { beforeAll, describe, expect, it, vi } from 'vitest';
import type { RepositoryBackend } from '../../src/services/project/repository/contracts';
import { describeExpectedProjectRejection } from '../../src/services/project/projectBackendAvailability';
import { ORPHANED_PROJECT_HISTORY_MESSAGE } from '../../src/services/project/repository/lifecycle/orphanedProjectHistory';

// Production 3.4.3 (Windows, Chrome): "Project creation failed: Repository head changed before publication", four
// times in a row. A folder that still held a project's saved history (.masterselects/commits/) without its
// project.msrepo.json passed the "already contains a project" check; the first save then found that history as a
// foreign head and refused, at every retry, with only "Please check the selected folder".

const folder = vi.hoisted(() => ({ files: new Map<string, Uint8Array>() }));
vi.mock('../../src/services/project/repository/backends/fsaBackend', () => ({
  createFsaRepositoryBackend: async (): Promise<RepositoryBackend> => {
    const files = new Map(folder.files);
    return {
      locationId: 'fsa:orphaned', capabilities: { rangeReads: true, immutableWrites: false, replaceViewSlots: false, ownership: false, durability: 'stream-close' },
      async acquireOwner() { return null; },
      async list(prefix, _cursor, limit) {
        const paths = [...files.keys()].filter(path => path.startsWith(prefix)).toSorted();
        return { paths: limit ? paths.slice(0, limit) : paths, nextCursor: null };
      },
      async read(path) { const bytes = files.get(path); if (!bytes) throw new DOMException('Missing', 'NotFoundError'); return bytes; },
      async stat(path) { return files.has(path) ? { length: files.get(path)!.length, modifiedTime: 0 } : null; },
      async writeNew() { throw new Error('not written in this test'); },
      async replaceViewSlot() { throw new Error('not written in this test'); },
      async removeUnpublished() {},
    };
  },
}));

let locations: typeof import('../../src/services/project/repository/lifecycle/repositoryLocations');
beforeAll(async () => { locations = await import('../../src/services/project/repository/lifecycle/repositoryLocations'); }, 180_000);

const location = { kind: 'fsa' as const, handle: { kind: 'directory', name: 'Reused' } as unknown as FileSystemDirectoryHandle };
const bytes = new TextEncoder().encode('{}');

describe('new project in a folder with the history of a removed project', () => {
  it('is refused before any write, with a sentence for the person', async () => {
    folder.files = new Map([['.masterselects/commits/00000001.json', bytes], ['.masterselects/segments/a.seg', bytes]]);
    const refused = await locations.prepareNewRepository(location, 'editor').then(() => null, (error: unknown) => error);
    expect(refused).toMatchObject({ name: 'RepositoryError', code: 'conflict', message: ORPHANED_PROJECT_HISTORY_MESSAGE });
    expect(describeExpectedProjectRejection(refused)).toBe(ORPHANED_PROJECT_HISTORY_MESSAGE);
  });

  it('still accepts a folder with only leftover caches and no saved history', async () => {
    folder.files = new Map([['.masterselects/cache/startup/a.json', bytes], ['notes.txt', bytes]]);
    await expect(locations.prepareNewRepository(location, 'editor')).resolves.toMatchObject({ options: { location } });
  });
});
