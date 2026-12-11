import { afterEach, describe, expect, it, vi } from 'vitest';
import { File } from 'node:buffer';
import { directoryBackend } from '../../src/services/project/repository/backends/directoryBackend';
import { RepositoryError, toRepositoryError } from '../../src/services/project/repository/contracts';
import { storageDiagnosticContext, storageTarget } from '../../src/services/project/repository/storageDiagnostics';
import { Logger } from '../../src/services/logger';

// Production 3.1.8-3.4.4 (Chrome, Windows/Android/Linux): scratch recovery, project creation and the chat audit
// failed with InvalidStateError ("the state had changed since it was read from disk") or NotFoundError, and the
// report said nothing more. Failures now name the operation, the kind of file and the browser's error name, and a
// read through a folder handle that went stale (folder removed and created again) resolves it once more.

afterEach(() => { vi.unstubAllGlobals(); shortWrites.on = false; });

type Folder = FileSystemDirectoryHandle & { replace(name: string): void; drop(name: string): void };
type Internals = { markGone(): void; cloneDeep(): Folder; adopt(files: Map<string, Uint8Array>, folders: Map<string, Folder>): void };
/** Writes end one byte short while set, like the Safari OPFS write behind "Write did not complete". */
const shortWrites = { on: false };
function memoryFolder(): Folder {
  let gone = false;
  const stale = (name: string) => new DOMException(`stale ${name}`, 'InvalidStateError');
  const folders = new Map<string, Folder>();
  const files = new Map<string, Uint8Array>();
  const fileHandle = (name: string) => ({
    kind: 'file', name,
    async getFile() {
      if (gone) throw stale(name);
      if (!files.has(name)) throw new DOMException('Missing', 'NotFoundError');
      return new File([files.get(name)!], name);
    },
    async createWritable() {
      const parts: number[] = [];
      return { async write(chunk: Uint8Array) { parts.push(...chunk); }, async close() { files.set(name, Uint8Array.from(shortWrites.on ? parts.slice(0, -1) : parts)); }, async abort() {} };
    },
  });
  return {
    kind: 'directory',
    async getDirectoryHandle(name: string, create?: { create?: boolean }) {
      if (gone) throw stale(name);
      let child = folders.get(name);
      if (!child) { if (!create?.create) throw new DOMException('Missing', 'NotFoundError'); child = memoryFolder(); folders.set(name, child); }
      return child;
    },
    async getFileHandle(name: string, create?: { create?: boolean }) {
      if (gone) throw stale(name);
      if (!files.has(name)) { if (!create?.create) throw new DOMException('Missing', 'NotFoundError'); files.set(name, new Uint8Array()); }
      return fileHandle(name);
    },
    async removeEntry(name: string) { files.delete(name); folders.delete(name); },
    async *entries() { for (const [name, handle] of folders) yield [name, handle]; for (const name of files.keys()) yield [name, fileHandle(name)]; },
    /** Another tab or a sync tool removed the folder `name` and created it again with the same content. */
    replace(name: string) {
      const old = folders.get(name) as unknown as Internals;
      folders.set(name, old.cloneDeep()); old.markGone();
    },
    drop(name: string) { (folders.get(name) as unknown as Internals).markGone(); folders.delete(name); },
    // Handles below a removed folder point nowhere either.
    markGone() { gone = true; for (const child of folders.values()) (child as unknown as Internals).markGone(); },
    cloneDeep() {
      const copy = memoryFolder() as unknown as Internals;
      copy.adopt(new Map(files), new Map([...folders].map(([key, child]) => [key, (child as unknown as Internals).cloneDeep()])));
      return copy as unknown as Folder;
    },
    adopt(otherFiles: Map<string, Uint8Array>, otherFolders: Map<string, Folder>) {
      for (const [key, value] of otherFiles) files.set(key, value);
      for (const [key, value] of otherFolders) folders.set(key, value);
    },
  } as unknown as Folder;
}
async function folderBackend() {
  vi.stubGlobal('FileSystemFileHandle', class { createWritable() {} });
  vi.stubGlobal('navigator', { locks: { request: async (_name: string, _options: unknown, callback: (lock: object) => Promise<void>) => callback({}) } });
  const root = memoryFolder();
  const backend = directoryBackend(root, 'diagnostics', true, true);
  await backend.acquireOwner('repository');
  return { root, backend };
}
// Written by another workspace, straight into the folder: never in this backend's content cache.
const VIEW = '.masterselects/views/other/layout/a.json';
async function put(root: FileSystemDirectoryHandle, path: string, bytes: Uint8Array): Promise<void> {
  const parts = path.split('/'); const name = parts.pop()!; let folder = root;
  for (const part of parts) folder = await folder.getDirectoryHandle(part, { create: true });
  const writer = await (await folder.getFileHandle(name, { create: true })).createWritable();
  await writer.write(bytes as never); await writer.close();
}

describe('storage failures say where they happened', () => {
  it('names only the kind of a path, never the path', () => {
    expect(storageTarget('project.msrepo.json')).toBe('descriptor');
    expect(storageTarget('.masterselects/commits/0001.json')).toBe('commit');
    expect(storageTarget('.masterselects/artifacts/abc.blob')).toBe('artifact');
    expect(storageTarget('.masterselects/views/w/k/a.json')).toBe('view');
    expect(storageTarget('Holiday clips/video.mp4')).toBe('project-file');
  });

  it('a raw browser error keeps its name and gains operation and target, also as a RepositoryError and in the log', async () => {
    const { backend } = await folderBackend();
    const failure = await backend.read('.masterselects/commits/0001.json').catch((error: unknown) => error);
    expect(storageDiagnosticContext(failure)).toMatchObject({ operation: 'read', target: 'commit', errorName: 'NotFoundError' });
    const relayed = toRepositoryError(failure);
    expect(storageDiagnosticContext(relayed)).toMatchObject({ operation: 'read', target: 'commit', errorName: 'NotFoundError' });
    const entries: unknown[] = [];
    vi.spyOn(console, 'error').mockImplementation(() => {});
    Logger.create('StorageDiagnosticsTest').error('Scratch recovery could not be opened', relayed);
    entries.push(...Logger.errors().filter(entry => entry.module === 'StorageDiagnosticsTest').map(entry => entry.data));
    expect(entries.at(-1)).toMatchObject({ name: 'RepositoryError', code: 'missing', context: { operation: 'read', target: 'commit', errorName: 'NotFoundError' } });
  });

  it('keeps the innermost description when an outer step adds its own', () => {
    const error = toRepositoryError(Object.assign(new DOMException('changed', 'InvalidStateError')));
    expect(storageDiagnosticContext(error)).toEqual({ errorName: 'InvalidStateError' });
    expect(error).toBeInstanceOf(RepositoryError);
  });
});

describe('stale folder handles', () => {
  it('a read through a folder that was removed and created again resolves it once more and succeeds', async () => {
    const { root, backend } = await folderBackend();
    await put(root, VIEW, new Uint8Array([1, 2, 3]));
    expect(Array.from(await backend.read(VIEW))).toEqual([1, 2, 3]);
    (await root.getDirectoryHandle('.masterselects') as Folder).replace('views');
    expect(Array.from(await backend.read(VIEW))).toEqual([1, 2, 3]);
  });

  it('a folder that is really gone still fails, with operation, target and browser error name', async () => {
    const { root, backend } = await folderBackend();
    await put(root, VIEW, new Uint8Array([1]));
    await backend.read(VIEW);
    (await root.getDirectoryHandle('.masterselects') as Folder).drop('views');
    const failure = await backend.read(VIEW).catch((error: unknown) => error);
    expect(failure).toBeInstanceOf(Error);
    expect(storageDiagnosticContext(failure)).toMatchObject({ operation: 'read', target: 'view' });
  });
});

describe('short artifact writes', () => {
  it('an artifact file that ended short is removed, so the same content can be stored again', async () => {
    const { root, backend } = await folderBackend();
    const path = `.masterselects/artifacts/${'a'.repeat(64)}.blob`;
    shortWrites.on = true;
    const failure = await backend.writeNew(path, (async function* () { yield new Uint8Array([1, 2, 3]); })()).catch((error: unknown) => error);
    expect(failure).toMatchObject({ code: 'corrupt' });
    expect(storageDiagnosticContext(failure)).toMatchObject({ operation: 'write', target: 'artifact' });
    expect(await backend.stat(path)).toBeNull();
    shortWrites.on = false;
    await backend.writeNew(path, (async function* () { yield new Uint8Array([1, 2, 3]); })());
    expect(Array.from(await backend.read(path))).toEqual([1, 2, 3]);
    void root;
  });
});
