import { beforeEach, describe, expect, it, vi } from 'vitest';

// Save As and Backup while the editor still changes a panel or selection: the changed view is known to the session
// up to a second before it is on disk. A view stored for the first time then had no slot, and the copy failed with
// "No confirmed workspace slot for media/expandedFolderIds" (Save As during the guided tour, every time).

const state = vi.hoisted(() => ({ session: null as unknown, backends: new Map<string, unknown>(), beforeTarget: async () => {}, written: [] as Array<{ value: { name: string } }> }));
vi.mock('../../src/services/project/repository/lifecycle/editorRepositoryLifecycle', () => ({
  getActiveRepositorySession: () => state.session,
  repositoryWorkspaceId: 'workspace',
  flushEditorRepository: async () => { await state.beforeTarget(); return true; },
  readEditorRepositoryProject: vi.fn(),
  // What RepositoryLifecycle does around a duplicate: prepare, save the previous project, then fill the target.
  openEditorRepository: async (prepare: () => Promise<{ prepareTarget?: () => Promise<void>; beforeActivation?: (session: unknown) => Promise<void> }>) => {
    const prepared = await prepare();
    await state.beforeTarget();
    await prepared.prepareTarget?.();
    await prepared.beforeActivation?.(state.session);
    // From here on editor code such as the guided tour may hold an open edit on the project root.
    state.session = { ...state.session as object, coordinator: { getProjection: () => { throw new Error('belongs to another transaction'); } } };
    return state.session;
  },
}));
vi.mock('../../src/services/project/repository/lifecycle/repositoryLocations', () => ({
  prepareNewRepository: async () => ({ options: { descriptor: { repositoryId: 'copy', lineageId: 'new' } } }),
  backendForLocation: async (location: { path?: string }) => state.backends.get(location.path ?? 'copy'),
  opfsLocationExists: async () => true,
}));
vi.mock('../../src/services/project/core/projectRootAccess', () => ({ acquireProjectRoot: async () => ({ name: 'backup' }) }));
vi.mock('../../src/services/project/repository/archive/runtimeSources', () => ({ captureRuntimeArchiveSources: () => async function* () {} }));

import type { EntityDTO, RepositoryBackend, RepositoryDescriptor, RepositoryOwner } from '../../src/services/project/repository/contracts';
import { RepositoryError } from '../../src/services/project/repository/contracts';
import { canonicalBytes } from '../../src/services/project/repository/segments/canonical';
import { RecordTransplant } from '../../src/services/project/repository/archive/recordTransplant';
import { WorkspaceViewStore } from '../../src/services/project/repository/workspace/WorkspaceViewStore';
import { PROJECT_ENTITY_KEY } from '../../src/services/project/repository/domains/projectDomains';
import { createIndependentProjectBackup, createRepositoryAt } from '../../src/services/project/repository/lifecycle/repositoryProjectOperations';

const owner: RepositoryOwner = { writerEpoch: 'test-owner', assertOwned() {}, async release() {} };
const descriptor: RepositoryDescriptor = { format: 'masterselects-repository', formatVersion: 1, repositoryId: 'source-repository', lineageId: 'shared-lineage', requiredReaderCapabilities: [], requiredWriterCapabilities: [] };
function memory(locationId: string) {
  const files = new Map<string, Uint8Array>(); const writes: string[] = [];
  const collect = async (chunks: AsyncIterable<Uint8Array>) => {
    const parts: Uint8Array[] = []; let size = 0; for await (const part of chunks) { parts.push(part); size += part.length; }
    const result = new Uint8Array(size); let offset = 0; for (const part of parts) { result.set(part, offset); offset += part.length; } return result;
  };
  const backend: RepositoryBackend = { locationId, capabilities: { rangeReads: true, immutableWrites: true, replaceViewSlots: true, ownership: true, durability: 'stream-close' },
    async acquireOwner() { return owner; },
    async list(prefix, cursor, limit = 128) { const names = [...files.keys()].filter(path => path.startsWith(prefix) && (!cursor || path > cursor)).toSorted(); const paths = names.slice(0, limit); return { paths, nextCursor: names.length > limit ? paths.at(-1)! : null }; },
    async read(path, offset = 0, length) { const bytes = files.get(path); if (!bytes) throw new RepositoryError('io', 'Missing test file'); return bytes.slice(offset, length === undefined ? undefined : offset + length); },
    async stat(path) { return files.has(path) ? { length: files.get(path)!.length } : null; },
    async writeNew(path, chunks, signal) { signal?.throwIfAborted(); if (files.has(path)) throw new RepositoryError('conflict', 'Existing immutable file'); files.set(path, await collect(chunks)); writes.push(path); },
    async replaceViewSlot(path, chunks) { files.set(path, await collect(chunks)); writes.push(path); },
    async removeUnpublished(path) { files.delete(path); },
  };
  return { backend, files, writes };
}

const LATE_VIEW = 'media/expandedFolderIds';
let copy: ReturnType<typeof memory>;

beforeEach(async () => {
  state.written = [];
  const source = memory('source'); copy = memory('copy');
  source.files.set('project.msrepo.json', canonicalBytes(descriptor));
  state.backends = new Map([['source', source.backend], ['copy', copy.backend]]);
  const transplant = new RecordTransplant(source.backend, source.backend, descriptor, owner);
  const entity: EntityDTO = { type: 'fixture', schemaVersion: 1, value: { name: 'Film' }, references: [], blobs: [] };
  const reference = await transplant.add({ kind: 'object', schemaVersion: 1, payload: entity as never, references: [], blobs: [] });
  const revision = await transplant.add({ kind: 'revision', schemaVersion: 1, payload: { revisionId: 'initial', transactionId: 'initial-tx', parent: null, parentRevisionId: null, label: 'Initial', source: 'user', createdAt: 1, changes: [{ entityKey: PROJECT_ENTITY_KEY, before: null, after: reference }] } as never, references: [reference], blobs: [] });
  await transplant.finish({ content: revision });

  const store = new WorkspaceViewStore(source.backend, owner, descriptor.repositoryId, 'workspace');
  const views: Record<string, number> = {};
  const write = (key: string, value: string[]) => { views[key] = store.update(key, value); };
  write('media/selectedIds', ['clip']);
  await store.flush();
  // The change arrives after the lifecycle's own save and before the copy starts.
  state.beforeTarget = async () => { write(LATE_VIEW, ['folder']); };
  state.session = { opening: { writable: true }, location: { kind: 'opfs', path: 'source' }, descriptor, coordinator: {
    receipt: () => ({ views: { ...views } }),
    flush: async (receipt?: { views: Record<string, number> }) => store.flush(receipt?.views),
    getProjection: () => ({ entities: new Map([[PROJECT_ENTITY_KEY, entity]]) }),
    begin: () => 'token', write: (_token: string, _key: string, root: { value: { name: string } }) => { state.written.push(root); }, commit: () => ({ receipt: undefined }), cancel: () => undefined,
  } };
});

const storedView = (path: string | undefined) => JSON.parse(new TextDecoder().decode(copy.files.get(path ?? ''))) as { value: unknown };
const viewPath = () => [...copy.files.keys()].find(path => path.startsWith(`.masterselects/views/workspace/${encodeURIComponent(LATE_VIEW)}/`));

describe('copying the open project while a view is still being written', () => {
  it('Save As creates the project and takes the latest view along', async () => {
    await createRepositoryAt({ kind: 'opfs', path: 'copy' }, 'Copy', true);
    expect(storedView(viewPath()).value).toEqual(['folder']);
  });

  it('Save As names the copy before the editor can edit it', async () => {
    await createRepositoryAt({ kind: 'opfs', path: 'copy' }, ' Copy ', true);
    expect(state.written.map(root => root.value.name)).toEqual(['Copy']);
  });

  it('Save As works from a read-only tab whose changed views are not on disk', async () => {
    const session = state.session as { coordinator: { receipt(): unknown; flush(): Promise<void> } };
    state.beforeTarget = async () => {};
    session.coordinator.receipt = () => ({ views: { 'media/selectedIds': 1, [LATE_VIEW]: 2 } });
    session.coordinator.flush = async () => {};
    Object.assign(session, { opening: { writable: false }, client: { request: async () => ['media/selectedIds'] } });
    await createRepositoryAt({ kind: 'opfs', path: 'copy' }, 'Copy', true);
    expect(viewPath()).toBeUndefined();
    expect([...copy.files.keys()].some(path => path.includes(encodeURIComponent('media/selectedIds')))).toBe(true);
  });

  it('Backup takes the latest view along', async () => {
    expect(await createIndependentProjectBackup()).toBe(true);
    expect(storedView(viewPath()).value).toEqual(['folder']);
  });
});
