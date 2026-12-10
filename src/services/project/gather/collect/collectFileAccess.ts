// File access for collecting into a project folder, on File System Access handles.
// What the browser really allows (Chrome, checked against MDN and the WHATWG/WICG specs, 12/2026):
// - FileSystemHandle.move() outside browser storage is still behind a flag: never used here.
// - removeEntry() on a folder needs readwrite permission on that folder (standard).
// - FileSystemFileHandle.remove() is Chrome-only, non-standard, and needs readwrite on the file itself.
// - requestPermission() needs a user click, so a run that lasts minutes can only use permissions granted
//   before it started: removers here only query, never ask. The dialog asks in its confirm click.
// - The native helper deletes by absolute path without any prompt.

import type { CollectPlanEntry } from './collectPlan';
import type { CollectJournal, CollectJournalStore, SourceRemoval } from './collectRun';

type PermissionHandle = FileSystemHandle & {
  queryPermission?: (descriptor: { mode: 'read' | 'readwrite' }) => Promise<PermissionState>;
  requestPermission?: (descriptor: { mode: 'read' | 'readwrite' }) => Promise<PermissionState>;
};
type RemovableFileHandle = FileSystemFileHandle & { remove?: () => Promise<void> };

function parts(path: string): { folders: string[]; name: string } {
  const segments = path.split('/').filter(Boolean);
  if (!segments.length || segments.some(part => part === '.' || part === '..')) throw new Error(`Unsafe project path: ${path}`);
  return { folders: segments.slice(0, -1), name: segments.at(-1)! };
}
async function folder(root: FileSystemDirectoryHandle, folders: string[], create: boolean): Promise<FileSystemDirectoryHandle | null> {
  let current = root;
  for (const name of folders) {
    try { current = await current.getDirectoryHandle(name, { create }); }
    catch (error) { if (!create && error instanceof DOMException && error.name === 'NotFoundError') return null; throw error; }
  }
  return current;
}

/** Target side: the project folder the person opened with readwrite access. */
export function projectFolderTarget(root: FileSystemDirectoryHandle) {
  return {
    async writeTarget(path: string, chunks: AsyncIterable<Uint8Array>): Promise<void> {
      const { folders, name } = parts(path);
      const directory = (await folder(root, folders, true))!;
      const handle = await directory.getFileHandle(name, { create: true });
      // Chrome writes into a swap file and replaces the target on close: a stopped copy never leaves a partial file.
      const writable = await handle.createWritable({ keepExistingData: false });
      try { for await (const chunk of chunks) await writable.write(chunk.slice()); await writable.close(); }
      catch (error) { await writable.abort().catch(() => {}); throw error; }
    },
    async readTarget(path: string): Promise<File | null> {
      const { folders, name } = parts(path);
      const directory = await folder(root, folders, false);
      if (!directory) return null;
      try { return await (await directory.getFileHandle(name)).getFile(); }
      catch (error) { if (error instanceof DOMException && (error.name === 'NotFoundError' || error.name === 'TypeMismatchError')) return null; throw error; }
    },
    async removeTarget(path: string): Promise<void> {
      const { folders, name } = parts(path);
      const directory = await folder(root, folders, false);
      if (!directory) return;
      try { await directory.removeEntry(name); }
      catch (error) { if (!(error instanceof DOMException && error.name === 'NotFoundError')) throw error; }
    },
  };
}

/** The journal as a JSON file in the project folder; it doubles as the log of the run. */
export function projectFolderJournal(root: FileSystemDirectoryHandle, path: string): CollectJournalStore {
  const target = projectFolderTarget(root);
  return {
    async read() {
      const file = await target.readTarget(path);
      if (!file) return null;
      try { return JSON.parse(await file.text()) as CollectJournal; } catch { return null; }
    },
    async write(journal) {
      const bytes = new TextEncoder().encode(JSON.stringify(journal, null, 2));
      await target.writeTarget(path, (async function* () { yield bytes; })());
    },
  };
}

/** Tries one way to remove a source. null: this way does not apply to the entry. */
export type SourceRemover = (entry: CollectPlanEntry) => Promise<SourceRemoval | null>;

async function hasWriteAccess(handle: PermissionHandle): Promise<boolean> {
  if (typeof handle.queryPermission !== 'function') return true;
  return await handle.queryPermission({ mode: 'readwrite' }) === 'granted';
}

/** Through the native helper, by absolute path. */
export function helperRemover(absolutePathOf: (entry: CollectPlanEntry) => string | null, deleteFile: (path: string) => Promise<boolean>): SourceRemover {
  return async entry => {
    const path = absolutePathOf(entry);
    if (!path) return null;
    return await deleteFile(path) ? { removed: true, how: 'native helper' } : { removed: false, reason: 'The native helper could not delete it.' };
  };
}

/** Through the folder the file was imported from (one permission per folder). */
export function folderRemover(locate: (entry: CollectPlanEntry) => Promise<{ directory: FileSystemDirectoryHandle; name: string } | null>, how = 'folder access'): SourceRemover {
  return async entry => {
    const place = await locate(entry);
    if (!place) return null;
    if (!await hasWriteAccess(place.directory as PermissionHandle)) return { removed: false, reason: `No permission to change the folder "${place.directory.name}".` };
    await place.directory.removeEntry(place.name);
    return { removed: true, how };
  };
}

/** Through the file's own handle (Chrome only); needs readwrite permission on that file. */
export function fileHandleRemover(handleOf: (entry: CollectPlanEntry) => Promise<FileSystemFileHandle | null>): SourceRemover {
  return async entry => {
    const handle = await handleOf(entry) as RemovableFileHandle | null;
    if (!handle) return null;
    if (typeof handle.remove !== 'function') return { removed: false, reason: 'This browser cannot delete a single picked file. Use the native helper or import from a folder.' };
    if (!await hasWriteAccess(handle as PermissionHandle)) return { removed: false, reason: 'No permission to delete the file.' };
    await handle.remove();
    return { removed: true, how: 'file access' };
  };
}

/** The first remover that applies decides; when none applies the source stays. */
export function chainRemovers(...removers: SourceRemover[]): (entry: CollectPlanEntry) => Promise<SourceRemoval> {
  return async entry => {
    const reasons: string[] = [];
    for (const remover of removers) {
      let result: SourceRemoval | null;
      try { result = await remover(entry); }
      catch (error) { result = { removed: false, reason: error instanceof Error ? error.message : String(error) }; }
      if (!result) continue;
      if (result.removed) return result;
      reasons.push(result.reason);
    }
    return { removed: false, reason: reasons[0] ?? 'There is no way to remove it from the browser.' };
  };
}

/** Asks for readwrite access from a click, once per distinct handle; returns the ones that stayed denied. */
export async function requestRemovalAccess(handles: Iterable<FileSystemHandle>): Promise<FileSystemHandle[]> {
  const denied: FileSystemHandle[] = [];
  for (const handle of new Set(handles)) {
    const permission = handle as PermissionHandle;
    if (await hasWriteAccess(permission)) continue;
    if (typeof permission.requestPermission !== 'function' || await permission.requestPermission({ mode: 'readwrite' }) !== 'granted') denied.push(handle);
  }
  return denied;
}
