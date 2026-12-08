import { getBrowserStorageRootOf, type BrowserStorageKind } from '../../core/browserStorageRoot';
import type { RepositoryDescriptor } from '../contracts';
import { parseJson } from '../segments/canonical';
import { readFsaLocationHandle } from './browserOwner';

/**
 * What is at the place a project was last written in. Only `gone` lets another folder become that place:
 * - `gone`: the folder does not exist, or it holds no project or a different one.
 * - `present`: the same project is still there, so the other folder is a copy of it.
 * - `no-access`: the person did not allow looking into the folder.
 * - `unknown`: it cannot be checked (Native Helper folder, forgotten handle, damaged files, read error).
 */
export type RegisteredLocationState = { state: 'gone' | 'present' | 'no-access' | 'unknown'; folder: string | null };

type PermissionHandle = FileSystemDirectoryHandle & {
  queryPermission?(options: { mode: 'read' }): Promise<PermissionState>;
  requestPermission?(options: { mode: 'read' }): Promise<PermissionState>;
  keys(): AsyncIterable<string>;
};

const isMissing = (error: unknown) => error instanceof DOMException && error.name === 'NotFoundError';

async function inspectFolder(folder: FileSystemDirectoryHandle, repositoryId: string): Promise<'gone' | 'present' | 'unknown'> {
  const names = new Set<string>();
  // Listing tells a missing folder from a missing file; looking up one file in it does not.
  try { for await (const name of (folder as PermissionHandle).keys()) names.add(name); }
  catch (error) { return isMissing(error) ? 'gone' : 'unknown'; }
  if (names.has('project.msrepo.json')) {
    try {
      const file = await (await folder.getFileHandle('project.msrepo.json')).getFile();
      const found = parseJson<RepositoryDescriptor>(new Uint8Array(await file.arrayBuffer())).repositoryId;
      if (!found) return 'unknown';
      return found === repositoryId ? 'present' : 'gone';
    } catch { return 'unknown'; }
  }
  // A lost description alone does not mean the project is gone: its history is still in the folder.
  return names.has('.masterselects') ? 'unknown' : 'gone';
}

/** Never creates anything at the location. Asks for read access to a disk folder, so call it from a click. */
export async function inspectRegisteredLocation(locationId: string, repositoryId: string): Promise<RegisteredLocationState> {
  const browser = /^(opfs|indexeddb):/.exec(locationId);
  if (browser) {
    const prefix = `${browser[0]}${location.origin}:`;
    if (!locationId.startsWith(prefix)) return { state: 'unknown', folder: null };
    const parts = locationId.slice(prefix.length).split('/');
    const folder = parts.at(-1) ?? null;
    try {
      let directory = await getBrowserStorageRootOf(browser[1] as BrowserStorageKind);
      for (const part of parts) {
        try { directory = await directory.getDirectoryHandle(part); }
        catch (error) { return { state: isMissing(error) ? 'gone' : 'unknown', folder }; }
      }
      return { state: await inspectFolder(directory, repositoryId), folder };
    } catch { return { state: 'unknown', folder }; }
  }
  if (!locationId.startsWith('fsa:')) return { state: 'unknown', folder: locationId.startsWith('native:') ? locationId.slice('native:'.length) : null };
  const handle = await readFsaLocationHandle(locationId.slice('fsa:'.length)).catch(() => null) as PermissionHandle | null;
  if (!handle) return { state: 'unknown', folder: null };
  try {
    const allowed = await handle.queryPermission?.({ mode: 'read' }) ?? 'granted';
    if (allowed !== 'granted' && await handle.requestPermission?.({ mode: 'read' }) !== 'granted') return { state: 'no-access', folder: handle.name };
  } catch (error) { return { state: isMissing(error) ? 'gone' : 'no-access', folder: handle.name }; }
  return { state: await inspectFolder(handle, repositoryId), folder: handle.name };
}
