// @vitest-environment node
import { describe, expect, it, vi } from 'vitest';
import { chainRemovers, fileHandleRemover, folderRemover, helperRemover, projectFolderJournal, projectFolderTarget, requestRemovalAccess } from '../../src/services/project/gather/collect/collectFileAccess';
import type { CollectPlanEntry } from '../../src/services/project/gather/collect/collectPlan';

// Mock File System Access handles: a folder tree in memory with per-handle permissions.
class MockFile {
  kind = 'file' as const; bytes = new Uint8Array(); permission: PermissionState; removed = false; name: string; parent: MockDirectory;
  remove?: () => Promise<void>;
  constructor(name: string, parent: MockDirectory, permission: PermissionState = 'granted', removable = true) {
    this.name = name; this.parent = parent; this.permission = permission;
    if (removable) this.remove = async () => { this.parent.entries.delete(this.name); this.removed = true; };
  }
  async getFile() { return new File([this.bytes.slice()], this.name); }
  async createWritable() {
    const parts: Uint8Array[] = [];
    const store = (bytes: Uint8Array) => { this.bytes = bytes; };
    return { async write(chunk: Uint8Array) { parts.push(chunk.slice()); }, async close() { store(new Uint8Array(await new Blob(parts).arrayBuffer())); }, async abort() {} };
  }
  async queryPermission() { return this.permission; }
  async requestPermission() { return this.permission === 'prompt' ? 'granted' : this.permission; }
}
class MockDirectory {
  kind = 'directory' as const; entries = new Map<string, MockFile | MockDirectory>(); name: string; permission: PermissionState; asked = 0;
  constructor(name: string, permission: PermissionState = 'granted') { this.name = name; this.permission = permission; }
  async getDirectoryHandle(name: string, options?: { create?: boolean }) {
    let entry = this.entries.get(name);
    if (!entry && options?.create) { entry = new MockDirectory(name); this.entries.set(name, entry); }
    if (!(entry instanceof MockDirectory)) throw new DOMException('missing', entry ? 'TypeMismatchError' : 'NotFoundError');
    return entry;
  }
  async getFileHandle(name: string, options?: { create?: boolean }) {
    let entry = this.entries.get(name);
    if (!entry && options?.create) { entry = new MockFile(name, this); this.entries.set(name, entry); }
    if (!(entry instanceof MockFile)) throw new DOMException('missing', entry ? 'TypeMismatchError' : 'NotFoundError');
    return entry;
  }
  async removeEntry(name: string) {
    if (this.permission !== 'granted') throw new DOMException('denied', 'NotAllowedError');
    if (!this.entries.delete(name)) throw new DOMException('missing', 'NotFoundError');
  }
  async queryPermission() { return this.permission; }
  async requestPermission() { this.asked += 1; return this.permission === 'prompt' ? (this.permission = 'granted') : this.permission; }
}
const entry = { entryId: 'e1', mediaIds: ['m1'], names: ['Clip'], sourceKey: '/footage/clip.mov', sourceLabel: '/footage/clip.mov', location: 'outside',
  target: 'Raw/clip.mov', bytes: 3, identity: { hash: 'sha256:x', length: 3 }, action: 'move', renamed: false } as CollectPlanEntry;
const asDir = (directory: MockDirectory) => directory as unknown as FileSystemDirectoryHandle;

describe('collect file access on File System Access handles', () => {
  it('writes into nested project folders, reads back and removes a target', async () => {
    const root = new MockDirectory('Project'); const target = projectFolderTarget(asDir(root));
    await target.writeTarget('Raw/Shoot/Day 1/clip.mov', (async function* () { yield Uint8Array.of(1, 2); yield Uint8Array.of(3); })());
    expect(new Uint8Array(await (await target.readTarget('Raw/Shoot/Day 1/clip.mov'))!.arrayBuffer())).toEqual(Uint8Array.of(1, 2, 3));
    expect(await target.readTarget('Raw/Other/none.mov')).toBeNull();
    await target.removeTarget('Raw/Shoot/Day 1/clip.mov');
    expect(await target.readTarget('Raw/Shoot/Day 1/clip.mov')).toBeNull();
    await expect(target.writeTarget('../outside.mov', (async function* () {})())).rejects.toThrow(/Unsafe/);
  });

  it('keeps the journal as a readable JSON file in the project folder', async () => {
    const root = new MockDirectory('Project'); const store = projectFolderJournal(asDir(root), 'Gather Logs/current-run.json');
    expect(await store.read()).toBeNull();
    await store.write({ format: 'masterselects-collect-journal', formatVersion: 1, runId: 'r', startedAt: '', updatedAt: '', phase: 'copy', options: {} as never, entries: [], skipped: [] });
    expect((await store.read())?.runId).toBe('r');
  });

  it('removes through the source folder only with write permission, and says which folder lacks it', async () => {
    const footage = new MockDirectory('footage', 'prompt'); footage.entries.set('clip.mov', new MockFile('clip.mov', footage));
    const remover = folderRemover(async () => ({ directory: asDir(footage), name: 'clip.mov' }));
    expect(await remover(entry)).toEqual({ removed: false, reason: 'No permission to change the folder "footage".' });
    expect(footage.asked).toBe(0); // a running collect never asks: there is no click to answer
    expect(await requestRemovalAccess([asDir(footage), asDir(footage)])).toEqual([]);
    expect(footage.asked).toBe(1);
    expect(await remover(entry)).toEqual({ removed: true, how: 'folder access' });
    expect(footage.entries.has('clip.mov')).toBe(false);
  });

  it('uses a file handle only where the browser can delete single files', async () => {
    const folder = new MockDirectory('x');
    const plain = new MockFile('clip.mov', folder, 'granted', false);
    expect(await fileHandleRemover(async () => plain as unknown as FileSystemFileHandle)(entry)).toMatchObject({ removed: false, reason: expect.stringContaining('cannot delete a single picked file') });
    const denied = new MockFile('clip.mov', folder, 'denied');
    expect(await fileHandleRemover(async () => denied as unknown as FileSystemFileHandle)(entry)).toEqual({ removed: false, reason: 'No permission to delete the file.' });
    const allowed = new MockFile('clip.mov', folder);
    expect(await fileHandleRemover(async () => allowed as unknown as FileSystemFileHandle)(entry)).toEqual({ removed: true, how: 'file access' });
    expect(allowed.removed).toBe(true);
  });

  it('tries the helper first, falls back, and keeps the first reason when nothing works', async () => {
    const deleteFile = vi.fn(async () => true);
    const remove = chainRemovers(helperRemover(() => null, deleteFile), helperRemover(() => '/footage/clip.mov', deleteFile));
    expect(await remove(entry)).toEqual({ removed: true, how: 'native helper' });
    expect(deleteFile).toHaveBeenCalledWith('/footage/clip.mov');
    const failing = chainRemovers(folderRemover(async () => { throw new Error('folder gone'); }), helperRemover(() => '/x', async () => false));
    expect(await failing(entry)).toEqual({ removed: false, reason: 'folder gone' });
    expect(await chainRemovers(helperRemover(() => null, deleteFile))(entry)).toEqual({ removed: false, reason: 'There is no way to remove it from the browser.' });
  });
});
