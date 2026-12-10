import { useSyncExternalStore } from 'react';
import { chooseProjectParent, removeProjectParent } from '../../../services/project/core/projectParents';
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

export function resetParentFolderNoticeForTests(): void {
  notice = null;
  listeners.clear();
}
