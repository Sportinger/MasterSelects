// The real path of a folder project picked in the browser, from the MasterSelects helper on this computer. The browser
// never tells a picked folder's path; the helper can find a file by name in its allowed folders (`locate`). So the
// writing tab puts a small marker file with a unique name into the project folder, asks the helper where it is, and
// removes the marker at once. The path is kept as text in this browser (localStorage), never in project data, which
// is shared. Without the helper nothing is written and nothing is learned.

import { Logger } from '../logger';
import { NativeHelperClient } from '../nativeHelper/NativeHelperClient';
import type { RepositorySession } from './repository/RepositorySession';

const log = Logger.create('ProjectPathFromHelper');

const MARKER_PREFIX = '.ms-locate-';
const STORE_PREFIX = 'ms.projectPath:';

interface HelperForPath {
  isConnected(): boolean;
  locateFile(filename: string): Promise<string | null>;
}

type MarkerFolder = FileSystemDirectoryHandle & {
  entries?: () => AsyncIterableIterator<[string, FileSystemHandle]>;
  getFileHandle(name: string, options?: { create?: boolean }): Promise<FileSystemFileHandle>;
  removeEntry(name: string): Promise<void>;
};

const storeKey = (session: RepositorySession) => `${STORE_PREFIX}${session.descriptor.repositoryId}:${session.opening.locationId}`;

/** The path learned earlier for this project on this device, or null. */
export function readKnownProjectPath(session: RepositorySession): string | null {
  try {
    return localStorage.getItem(storeKey(session));
  } catch {
    return null;
  }
}

function rememberPath(session: RepositorySession, path: string | null): void {
  try {
    if (path) localStorage.setItem(storeKey(session), path);
    else localStorage.removeItem(storeKey(session));
  } catch {
    /* Shown for this page only. */
  }
}

/** The folder part of a path the helper reported, in its own separators. */
export function folderOfPath(path: string): { folder: string; name: string } {
  const cut = Math.max(path.lastIndexOf('/'), path.lastIndexOf('\\'));
  const folder = path.slice(0, cut);
  const end = Math.max(folder.lastIndexOf('/'), folder.lastIndexOf('\\'));
  return { folder, name: folder.slice(end + 1) };
}

/** Removes marker files a search left behind (a reload or crash in the middle of one). Only for the writing tab. */
export async function cleanLocateMarkers(folder: FileSystemDirectoryHandle): Promise<number> {
  const handle = folder as MarkerFolder;
  if (typeof handle.entries !== 'function') return 0;
  let removed = 0;
  try {
    for await (const [name, entry] of handle.entries()) {
      if (entry.kind !== 'file' || !name.startsWith(MARKER_PREFIX)) continue;
      await handle.removeEntry(name);
      removed += 1;
    }
  } catch (error) {
    log.warn('Could not remove a leftover marker file from the project folder', error);
  }
  if (removed) log.info('Removed leftover marker files from the project folder', { removed });
  return removed;
}

/** Calls back when the helper connects (it often does after the project opened). */
export function onHelperConnected(listener: () => void): () => void {
  return NativeHelperClient.onStatusChange((status) => {
    if (status === 'connected') listener();
  });
}

/** One search per opening; the path in the middle and the Saved window share its answer. */
const learning = new WeakMap<RepositorySession, Promise<string | null>>();

/**
 * Learns the real path of the open folder project through the helper, once per opening. Only the tab that writes
 * the project touches its folder; other tabs read what was learned before. Returns the path or null.
 */
export function learnProjectPath(session: RepositorySession, helper: HelperForPath = NativeHelperClient): Promise<string | null> {
  let answer = learning.get(session);
  if (answer) return answer;
  // Without the helper there is nothing to search yet; a later call (helper connected) tries again.
  if (!helper.isConnected()) return Promise.resolve(cleanOnce(session).then(() => readKnownProjectPath(session)));
  answer = searchProjectPath(session, helper);
  learning.set(session, answer);
  return answer;
}

/** Leftover markers go once per opening, and only from the tab that writes the project. */
const cleaned = new WeakMap<RepositorySession, Promise<unknown>>();
function cleanOnce(session: RepositorySession): Promise<unknown> {
  if (session.location.kind !== 'fsa' || !session.opening.writable) return Promise.resolve();
  let done = cleaned.get(session);
  if (!done) {
    done = cleanLocateMarkers(session.location.handle);
    cleaned.set(session, done);
  }
  return done;
}

async function searchProjectPath(session: RepositorySession, helper: HelperForPath): Promise<string | null> {
  if (session.location.kind !== 'fsa') return null;
  const known = readKnownProjectPath(session);
  // Another tab writes this project: never write into its folder, show what was learned before.
  if (!session.opening.writable) return known;
  const folder = session.location.handle as MarkerFolder;
  await cleanOnce(session);

  const marker = `${MARKER_PREFIX}${crypto.randomUUID()}`;
  let written = false;
  try {
    const file = await folder.getFileHandle(marker, { create: true });
    written = true;
    const writable = await file.createWritable();
    await writable.write('MasterSelects looks for this project folder. This file is removed right away.');
    await writable.close();
    const found = await helper.locateFile(marker);
    const place = found ? folderOfPath(found) : null;
    // Only a folder with the project's own name counts: never a guess.
    if (!place || place.name !== folder.name) {
      log.info('The helper did not find the project folder (it searches its own folders, four levels deep)', { found: Boolean(found) });
      // A path learned earlier no longer holds the marker: the folder moved, so it is not shown any more.
      rememberPath(session, null);
      return null;
    }
    rememberPath(session, place.folder);
    log.info('Learned the real path of the project folder from the helper');
    return place.folder;
  } catch (error) {
    log.warn('Could not learn the project folder path from the helper', error);
    return known;
  } finally {
    if (written) await folder.removeEntry(marker).catch((error: unknown) => log.warn('Marker file stays in the project folder', error));
  }
}
