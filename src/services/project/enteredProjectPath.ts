import { t } from '../../i18n';
// The path of a picked project folder as the user entered it once (pasted from the file manager). The browser never
// tells a picked folder's path, and MasterSelects cannot check a typed one, so it is named "Path as you entered it".
// It is kept as text in this browser (localStorage, per repository and location), never in project data, which is
// shared with others. Shown first, before a path from the helper, levels from a parent folder, or the folder name.

const STORE_PREFIX = 'ms.projectPathEntered:';

/** Which project the path belongs to: the repository and the place it was opened from. */
export interface EnteredPathKey {
  repositoryId: string;
  locationId: string;
}

let version = 0;
const listeners = new Set<() => void>();
function changed(): void {
  version += 1;
  for (const listener of listeners) listener();
}
export function subscribeEnteredPaths(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}
export const enteredPathsVersion = () => version;

/** The key of an open project, from its repository session. */
export function enteredPathKeyOf(session: { descriptor: { repositoryId: string }; opening: { locationId: string } }): EnteredPathKey {
  return { repositoryId: session.descriptor.repositoryId, locationId: session.opening.locationId };
}

const storeKey = (key: EnteredPathKey) => `${STORE_PREFIX}${key.repositoryId}:${key.locationId}`;

export function readEnteredPath(key: EnteredPathKey): string | null {
  try {
    return localStorage.getItem(storeKey(key));
  } catch {
    return null;
  }
}

export function saveEnteredPath(key: EnteredPathKey, path: string): void {
  try {
    localStorage.setItem(storeKey(key), path);
  } finally {
    changed();
  }
}

export function removeEnteredPath(key: EnteredPathKey): void {
  try {
    localStorage.removeItem(storeKey(key));
  } finally {
    changed();
  }
}

export type EnteredPathCheck =
  | { ok: true; path: string }
  | { ok: false; path: string; reason: 'empty' | 'not-absolute' | 'other-name'; message: string };

/**
 * Cleans a pasted path (quotes, a file:// address, a trailing separator) and checks what can be checked: that it is a
 * full path and that its last folder has the project folder's name. A path with another last name can still be kept
 * ("Use anyway"); an empty or relative one cannot.
 */
export function checkEnteredPath(input: string, folderName: string): EnteredPathCheck {
  let path = input.trim().replace(/^(["'])(.*)\1$/, '$2').trim();
  if (/^file:\/\//i.test(path)) {
    try {
      const url = new URL(path);
      path = decodeURIComponent(url.pathname);
      // file:///C:/Users/... on Windows
      if (/^\/[A-Za-z]:\//.test(path)) path = path.slice(1).replace(/\//g, '\\');
    } catch {
      /* Checked as typed. */
    }
  }
  if (path.length > 1) path = path.replace(/[\\/]+$/, '');
  if (!path) return { ok: false, path, reason: 'empty', message: t('Paste the path of the project folder.') };
  const absolute = path.startsWith('/') || path.startsWith('~') || /^[A-Za-z]:[\\/]/.test(path) || path.startsWith('\\\\');
  if (!absolute) {
    return { ok: false, path, reason: 'not-absolute', message: t('This is not a full path. Copy it from the address bar of your file manager.') };
  }
  const last = path.slice(Math.max(path.lastIndexOf('/'), path.lastIndexOf('\\')) + 1);
  if (last !== folderName) {
    return {
      ok: false, path, reason: 'other-name',
      message: t('This path ends in “{last}”, but the project folder is called “{folderName}”.', { last, folderName }),
    };
  }
  return { ok: true, path };
}

/**
 * A path pasted anywhere in the editor that fits the open project: a full path (or file:// address) whose last folder
 * has the project folder's name. Reads text/uri-list first, then the first line of text/plain. Null otherwise.
 */
export function projectPathFromPaste(data: { getData(type: string): string } | null, folderName: string): string | null {
  if (!data || !folderName) return null;
  const candidates = [
    data.getData('text/uri-list').split(/\r?\n/).find(line => line.trim() && !line.startsWith('#')) ?? '',
    data.getData('text/plain').split(/\r?\n/)[0] ?? '',
  ];
  for (const candidate of candidates) {
    if (!candidate.trim() || candidate.length > 4096) continue;
    const check = checkEnteredPath(candidate, folderName);
    if (check.ok) return check.path;
  }
  return null;
}

export function resetEnteredPathsForTests(): void {
  version = 0;
  listeners.clear();
}
