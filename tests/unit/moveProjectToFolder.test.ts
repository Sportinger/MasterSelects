import { Blob as NodeBlob, File as NodeFile } from 'node:buffer';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import type { FallbackEntry, FallbackEntryStore } from '../../src/services/project/core/fallbackDirectoryHandle';
import { createFallbackDirectoryRoot } from '../../src/services/project/core/fallbackDirectoryHandle';

// The browser copy of a shared project is the only place of unsent edits: it goes last, or not at all.
type Session = { location: Record<string, unknown>; opening: { writable: boolean }; descriptor: object; coordinator: object; storage: object; follower?: object; writerSeat?: { followers: number } };
const state = vi.hoisted(() => ({ session: null as unknown, events: [] as string[], locked: false, registered: 'opfs:here', root: null as unknown, recents: [{ id: 'old', backend: 'opfs', path: 'Film' }] }));
const session = (location: Record<string, unknown>, writable = true): Session => ({ location, opening: { writable }, descriptor: { repositoryId: 'repo', lineageId: 'line' },
  coordinator: { getProjection: () => ({ revisionId: 'rev' }) }, storage: { getRevision: async (id: string) => ({ id }) } });
const current = () => state.session as Session;

vi.mock('../../src/services/project/core/browserStorageRoot', () => ({ getBrowserStorageRoot: async () => state.root, getBrowserStorageRootOf: async () => state.root }));
vi.mock('../../src/services/project/recentProjects', () => ({ getRecentProjects: () => state.recents, removeRecentProject: async (id: string) => { state.events.push(`forget ${id}`); } }));
vi.mock('../../src/services/project/repository/backends/fsaBackend', () => ({ createFsaRepositoryBackend: async () => ({ locationId: 'fsa:there' }) }));
vi.mock('../../src/services/project/repository/backends/opfsBackend', () => ({ createOpfsRepositoryBackend: async () => ({ locationId: 'opfs:here', acquireOwner: async () => state.locked ? null : { assertOwned() {}, release: async () => { state.events.push('unlock'); } } }) }));
vi.mock('../../src/services/project/repository/backends/repositoryLocationIdentity', () => ({ moveRepositoryLocationIdentity: async (_id: string, from: string, to: string) => { if (state.registered !== from) return false; state.registered = to; return true; } }));
vi.mock('../../src/services/project/repository/lifecycle/editorRepositoryLifecycle', () => ({ flushEditorRepository: async () => { state.events.push('save'); return true; }, getActiveRepositorySession: () => state.session, isScratchRepository: () => false }));
vi.mock('../../src/services/project/repository/lifecycle/editorWriterHandover', () => ({ reopenActiveProject: async (handingOver = false) => {
  state.events.push(handingOver ? 'pause' : 'resume'); state.session = { ...current(), opening: { writable: !handingOver } }; return !handingOver;
} }));
import { moveActiveProjectToFolder } from '../../src/services/project/permanentSave/moveProjectToFolder';

function memoryStore(): FallbackEntryStore & { corrupt: boolean } {
  const entries = new Map<string, FallbackEntry>(), chunks = new Map<string, ArrayBuffer[]>();
  return {
    corrupt: false,
    async get(path) { return entries.get(path); },
    async children(parent) { return [...entries.values()].filter(entry => entry.parent === parent); },
    async ensure(entry) { const existing = entries.get(entry.path); if (existing) return existing; entries.set(entry.path, entry); return entry; },
    async remove(path) { for (const key of [...entries.keys()]) if (key === path || key.startsWith(`${path}/`)) entries.delete(key); },
    async putChunk(id, index, bytes) { const list = chunks.get(id) ?? []; list[index] = this.corrupt ? new Uint8Array(bytes.byteLength).fill(7).buffer : bytes; chunks.set(id, list); },
    async readChunks(id) { return chunks.get(id) ?? []; },
    async commit(path, contentId, size, lastModified) { entries.set(path, { ...entries.get(path)!, contentId, size, lastModified }); },
    async discard(id) { chunks.delete(id); },
  };
}
const names = async (folder: FileSystemDirectoryHandle) => { const found: string[] = []; for await (const entry of (folder as unknown as { values(): AsyncIterable<{ name: string }> }).values()) found.push(entry.name); return found.toSorted(); };
let browser: FileSystemDirectoryHandle, disk: FileSystemDirectoryHandle, diskStore: ReturnType<typeof memoryStore>;
const open = vi.fn(async (handle: FileSystemDirectoryHandle) => { state.events.push('open'); state.session = session({ kind: 'fsa', handle }); });

beforeEach(async () => {
  vi.stubGlobal('File', NodeFile); vi.stubGlobal('Blob', NodeBlob); open.mockClear();
  diskStore = memoryStore(); state.root = browser = createFallbackDirectoryRoot(memoryStore()); disk = createFallbackDirectoryRoot(diskStore);
  const writable = await (await (await browser.getDirectoryHandle('Film', { create: true })).getFileHandle('project.msrepo.json', { create: true })).createWritable();
  await writable.write(new TextEncoder().encode('unsent edits')); await writable.close();
  Object.assign(state, { session: session({ kind: 'opfs', path: 'Film' }), events: [], locked: false, registered: 'opfs:here' });
});
afterEach(() => vi.unstubAllGlobals());

it('continues in the folder as the same project and removes the browser copy last', async () => {
  await disk.getDirectoryHandle('Film', { create: true });
  expect(await moveActiveProjectToFolder(disk, open)).toBe('Film (2)');
  expect(state.events).toEqual(['save', 'pause', 'unlock', 'open', 'forget old']);
  expect(state.registered).toBe('fsa:there'); expect(await names(browser)).toEqual([]);
  expect(await names(await disk.getDirectoryHandle('Film (2)'))).toEqual(['project.msrepo.json']);
});
it.each([
  ['a file was not copied correctly', () => { diskStore.corrupt = true; }],
  ['another tab took the project', () => { state.locked = true; }],
  ['the folder does not open', () => { open.mockRejectedValueOnce(new Error('disk gone')); }],
])('goes on in the browser when %s', async (_case, break_) => {
  break_();
  await expect(moveActiveProjectToFolder(disk, open)).rejects.toThrow();
  expect(current()).toMatchObject({ location: { kind: 'opfs', path: 'Film' }, opening: { writable: true } });
  expect(state.registered).toBe('opfs:here'); expect(await names(browser)).toEqual(['Film']); expect(await names(disk)).toEqual([]);
});
it('keeps both places when the open folder cannot be verified', async () => {
  open.mockImplementationOnce(async handle => { state.session = { ...session({ kind: 'fsa', handle }), storage: { getRevision: async () => null } }; });
  await expect(moveActiveProjectToFolder(disk, open)).rejects.toThrow('could not be verified');
  expect(await names(browser)).toEqual(['Film']); expect(await names(disk)).toEqual(['Film']); expect(state.registered).toBe('fsa:there');
});
it('does not start while another tab works on the project', async () => {
  current().writerSeat = { followers: 1 };
  await expect(moveActiveProjectToFolder(disk, open)).rejects.toThrow('open in another tab'); expect(state.events).toEqual([]);
});
