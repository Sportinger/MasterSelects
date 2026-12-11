import type { AccountProjectsAnswer } from '../../collab/accountProjects';
import { projectDB } from '../projectDB';
import { getMediaSourceRootHandle } from '../project/mediaSourceRoots';
import type { RecentProjectEntry } from '../project/recentProjects';

/** The shared projects of the signed-in account (functions/api/collab/projects.ts); empty without an account or sharing. */
export async function fetchAccountProjects(signal?: AbortSignal): Promise<AccountProjectsAnswer> {
  const response = await fetch('/api/collab/projects', { credentials: 'same-origin', cache: 'no-store', signal }).catch(() => null);
  if (!response?.ok) return { available: false, projects: [] };
  const body = await response.json().catch(() => null) as AccountProjectsAnswer | null;
  return body && Array.isArray(body.projects) ? body : { available: false, projects: [] };
}

type PermissionHandle = FileSystemHandle & { queryPermission?: (descriptor?: { mode?: 'read' | 'readwrite' }) => Promise<PermissionState> };
async function permissionOf(handle: FileSystemHandle | null, mode: 'read' | 'readwrite'): Promise<PermissionState> {
  const query = (handle as PermissionHandle | null)?.queryPermission;
  if (!handle || typeof query !== 'function') return handle ? 'granted' : 'prompt';
  return query.call(handle, { mode }).catch(() => 'prompt' as const);
}

/**
 * Whether a folder project and its linked media folders still have access, without asking for it: a browser restart
 * takes it, and the click that opens the project gives it back (docs/Features/Project-Overview.md).
 */
export async function readFolderAccess(entries: readonly RecentProjectEntry[]): Promise<Map<string, 'granted' | 'prompt'>> {
  const access = new Map<string, 'granted' | 'prompt'>();
  await Promise.all(entries.filter(entry => entry.backend === 'fsa' && entry.handleKey).map(async entry => {
    const project = await projectDB.getStoredHandle(entry.handleKey!).catch(() => null);
    const states = await Promise.all([
      permissionOf(project, 'readwrite'),
      ...(entry.mediaSourceRootIds ?? []).map(async id => permissionOf(await getMediaSourceRootHandle(id).catch(() => null), 'read')),
    ]);
    access.set(entry.id, states.every(state => state === 'granted') ? 'granted' : 'prompt');
  }));
  return access;
}
