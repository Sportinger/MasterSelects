// Some browsers open the origin private file system and fail only when something is created in it
// (seen in an in-app browser on a phone, joining a shared project). Creating a project then moves
// this tab to the temporary store, unless that would hide a project or pull the store from under an open one.

import { Logger } from '../../logger';
import { getActiveRepositorySession } from '../repository/lifecycle/editorRepositoryLifecycle';
import { isBrowserStorageUnavailableError } from './browserStorageFailure';
import { getBrowserStorageKind, getBrowserStorageRoot, openPersistentBrowserRoot, switchBrowserStorageToFallback } from './browserStorageRoot';
import { RepositoryError } from '../repository/contracts';
import { getProjectWriteSupportError, listProjectFolderNames } from './projectRootAccess';

const log = Logger.create('BrowserStorageRescue');

const describe = (error: unknown): string => {
  const { name, message } = (error ?? {}) as { name?: string; message?: string };
  return `${name ?? typeof error}: ${message ?? String(error)}`;
};

async function holdsProjects(): Promise<boolean> {
  if (getActiveRepositorySession()?.location.kind === 'opfs') return true;
  try { return (await listProjectFolderNames(await openPersistentBrowserRoot())).length > 0; }
  // Not even readable: nothing in it can be opened in this tab either.
  catch (error) { return !isBrowserStorageUnavailableError(error); }
}

/** Runs `create`, which creates something in browser storage, and repeats it in the temporary store where the browser's own storage fails. */
export async function withBrowserStorageRescue<T>(step: string, create: () => Promise<T>): Promise<T> {
  try { return await create(); }
  catch (error) {
    if (!isBrowserStorageUnavailableError(error)) throw error;
    // An error, not a warning: only errors are reported, and the step tells which call this browser refuses.
    log.error(`Browser storage failed (${step}, store ${getBrowserStorageKind() ?? 'none'}): ${describe(error)}`);
    if (getBrowserStorageKind() !== 'opfs' || await holdsProjects()) throw error;
    try { await switchBrowserStorageToFallback(); }
    catch (fallbackError) { log.error(`The temporary project store failed too (${step}): ${describe(fallbackError)}`); throw error; }
    return create();
  }
}

/** Opening the storage proves little: writes, reads and removes a small file. */
export function proveBrowserStorage(): Promise<void> {
  return withBrowserStorageRescue('check', async () => {
    const root = await getBrowserStorageRoot(), name = `storage-check-${crypto.randomUUID()}`, unsupported = getProjectWriteSupportError();
    if (unsupported) throw new RepositoryError('unsupported', unsupported);
    try {
      const file = await (await root.getDirectoryHandle(name, { create: true })).getFileHandle('check', { create: true });
      const stream = await file.createWritable(); await stream.write('ok'); await stream.close();
      await file.getFile();
    } finally { await root.removeEntry(name, { recursive: true }).catch(() => {}); }
  });
}
