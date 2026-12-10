import { useSyncExternalStore } from 'react';
import { chooseProjectParent, removeProjectParent } from '../../../services/project/core/projectParents';
import { enteredPathKeyOf, type EnteredPathKey } from '../../../services/project/enteredProjectPath';
import { getActiveRepositorySession } from '../../../services/project/repository/lifecycle/activeRepositorySession';

/** The last sentence about choosing a parent folder, shown in the "Where this project is saved" window. */
let notice: { text: string; error: boolean } | null = null;
const listeners = new Set<() => void>();

function publish(next: typeof notice): void {
  notice = next;
  for (const listener of listeners) listener();
}
function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}
const read = () => notice;

export function useParentFolderNotice(): { text: string; error: boolean } | null {
  return useSyncExternalStore(subscribe, read, read);
}
export function clearParentFolderNotice(): void {
  if (notice) publish(null);
}

/**
 * "Choose parent folder" for the open project. Starts the picker at once (it needs the click), keeps the folder only
 * when it contains the project, and leaves one honest sentence either way. Returns whether a folder was kept.
 */
export async function chooseParentForOpenProject(): Promise<boolean> {
  const location = getActiveRepositorySession()?.location;
  if (location?.kind !== 'fsa') return false;
  const result = await chooseProjectParent(location.handle);
  if (result.ok) {
    const levels = [result.match.handle.name, ...result.match.inside].length;
    publish({ text: `Folder names now start at “${result.match.handle.name}” (${levels} levels).`, error: false });
    return true;
  }
  publish(result.message ? { text: result.message, error: true } : null);
  return false;
}

export async function forgetParentFolder(key: string): Promise<void> {
  await removeProjectParent(key);
  publish({ text: 'Parent folder forgotten. Nothing on disk changed.', error: false });
}

/** Says one sentence in the window (after Copy path, Save, Remove). */
export function sayInPlaceWindow(text: string, error = false): void {
  publish({ text, error });
}

/** Whether the "Add the path" field is open; the folder-plus sign in the middle opens it together with the window. */
let pathEntryOpen = false;
const entryListeners = new Set<() => void>();
export function setPathEntryOpen(open: boolean): void {
  if (pathEntryOpen === open) return;
  pathEntryOpen = open;
  for (const listener of entryListeners) listener();
}
function subscribeEntry(listener: () => void): () => void {
  entryListeners.add(listener);
  return () => entryListeners.delete(listener);
}
const readEntry = () => pathEntryOpen;
export function usePathEntryOpen(): boolean {
  return useSyncExternalStore(subscribeEntry, readEntry, readEntry);
}

/** The name of the open project's folder, as the browser tells it. */
export function openProjectFolderName(): string {
  const location = getActiveRepositorySession()?.location;
  return location?.kind === 'fsa' ? location.handle.name : '';
}

/** The open project's key for its entered path, or null when it is not a picked folder. */
export function openProjectPathKey(): EnteredPathKey | null {
  const session = getActiveRepositorySession();
  return session?.location.kind === 'fsa' ? enteredPathKeyOf(session) : null;
}

export function resetParentFolderNoticeForTests(): void {
  notice = null;
  listeners.clear();
  pathEntryOpen = false;
  entryListeners.clear();
}
