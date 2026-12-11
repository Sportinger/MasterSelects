// Parent folders the person chose once, so the toolbar can name the folders above a project and one browser
// prompt can re-allow every project inside. The browser never gives a full path: only the names from a chosen
// folder down to the project folder, which FileSystemDirectoryHandle.resolve() confirms. The handles live in the
// browser database (projectDB), never in project data.

import { Logger } from '../../logger';
import { projectDB } from '../../projectDB';
import { resolveProjectRootMode } from './projectRootAccess';
import { t } from '../../../i18n';

const log = Logger.create('ProjectParents');

/** Chosen with "Choose parent folder". The remembered projects folder ('projectsFolder') counts as one too. */
const PARENT_PREFIX = 'projectParent:';
const PROJECTS_FOLDER_KEY = 'projectsFolder';
const PICKER_ID = 'ms-project-parent';

type AccessMode = 'read' | 'readwrite';
type ParentHandle = FileSystemDirectoryHandle & {
  resolve?: (possibleDescendant: FileSystemHandle) => Promise<string[] | null>;
  isSameEntry?: (other: FileSystemHandle) => Promise<boolean>;
  queryPermission?: (descriptor?: { mode?: AccessMode }) => Promise<PermissionState>;
  requestPermission?: (descriptor?: { mode?: AccessMode }) => Promise<PermissionState>;
};
type DirectoryPicker = (options?: { id?: string; mode?: AccessMode; startIn?: FileSystemHandle }) => Promise<FileSystemDirectoryHandle>;

export interface ProjectParent {
  /** Key in the browser database; removing the parent deletes it. */
  key: string;
  handle: FileSystemDirectoryHandle;
}

export interface ProjectParentMatch extends ProjectParent {
  /** Folder names from below the parent down to the project folder, the project folder last. */
  inside: string[];
}

export type ChooseParentResult =
  | { ok: true; match: ProjectParentMatch }
  | { ok: false; reason: 'cancelled' | 'unsupported' | 'not-containing' | 'failed'; message: string | null };

const listeners = new Set<() => void>();
let version = 0;

/** Something changed in the list; the toolbar reads the place again. */
export function subscribeProjectParents(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}
export const projectParentsVersion = (): number => version;
function changed(): void {
  version += 1;
  for (const listener of listeners) listener();
}

/** Every remembered parent folder, the projects folder included. Only for picked folders (not browser storage). */
export async function listProjectParents(): Promise<ProjectParent[]> {
  if (resolveProjectRootMode() !== 'fsa') return [];
  try {
    const keys = (await projectDB.listHandleKeys()).filter(key => key === PROJECTS_FOLDER_KEY || key.startsWith(PARENT_PREFIX));
    const parents: ProjectParent[] = [];
    for (const key of keys) {
      const handle = await projectDB.getStoredHandle(key);
      if (handle?.kind === 'directory') parents.push({ key, handle: handle as FileSystemDirectoryHandle });
    }
    return parents;
  } catch (error) {
    log.warn('Could not read the remembered parent folders', error);
    return [];
  }
}

async function inside(parent: ParentHandle, project: FileSystemHandle): Promise<string[] | null> {
  if (typeof parent.resolve !== 'function') return null;
  try {
    return await parent.resolve(project);
  } catch {
    return null;
  }
}

/** The parent that names the most folders above the project (the longest match), or null. */
export async function findProjectParent(project: FileSystemDirectoryHandle): Promise<ProjectParentMatch | null> {
  let best: ProjectParentMatch | null = null;
  for (const parent of await listProjectParents()) {
    const path = await inside(parent.handle as ParentHandle, project);
    // On a tie the kept parent wins over the projects folder, so "Forget parent folder" removes what is shown.
    if (!path || path.length === 0) continue;
    const better = !best || path.length > best.inside.length || (path.length === best.inside.length && best.key === PROJECTS_FOLDER_KEY);
    if (better) best = { ...parent, inside: path };
  }
  return best;
}

async function sameEntry(a: FileSystemHandle, b: FileSystemHandle): Promise<boolean> {
  const check = (a as ParentHandle).isSameEntry;
  try {
    return typeof check === 'function' ? await check.call(a, b) : false;
  } catch {
    return false;
  }
}

/**
 * "Choose parent folder": the picker opens at the project folder; the chosen folder is kept only when it really
 * contains the project. Must start in the click handler (the picker needs its user activation).
 */
export async function chooseProjectParent(project: FileSystemDirectoryHandle): Promise<ChooseParentResult> {
  const picker = (globalThis as { showDirectoryPicker?: DirectoryPicker }).showDirectoryPicker;
  if (typeof picker !== 'function') {
    return { ok: false, reason: 'unsupported', message: t('This browser cannot choose folders.') };
  }
  let chosen: FileSystemDirectoryHandle;
  try {
    chosen = await picker({ id: PICKER_ID, mode: 'readwrite', startIn: project });
  } catch (error) {
    if ((error as { name?: string } | null)?.name === 'AbortError') return { ok: false, reason: 'cancelled', message: null };
    log.warn('The parent folder picker failed', error);
    return { ok: false, reason: 'failed', message: t('The folder could not be chosen.') };
  }
  const path = await inside(chosen as ParentHandle, project);
  if (!path || path.length === 0) {
    log.info('Chosen folder does not contain the project; nothing kept', { chosen: chosen.name, project: project.name });
    const message = path ? t('Choose the folder above the project folder, not the project folder itself.') : t('This folder does not contain the project.');
    return { ok: false, reason: 'not-containing', message };
  }
  const existing = await listProjectParents();
  let kept: ProjectParent | undefined;
  for (const parent of existing) if (await sameEntry(parent.handle, chosen)) kept = parent;
  if (!kept) {
    kept = { key: `${PARENT_PREFIX}${crypto.randomUUID()}`, handle: chosen };
    await projectDB.storeHandle(kept.key, chosen);
    log.info('Parent folder remembered', { name: chosen.name, levels: path.length + 1 });
  }
  changed();
  return { ok: true, match: { ...kept, inside: path } };
}

/**
 * Keeps a folder a project was just created, copied or moved into as a parent, without asking: every place used for
 * new projects stays known, also after the projects folder (the start of the next picker) moved elsewhere.
 */
export async function keepProjectParent(folder: FileSystemDirectoryHandle): Promise<void> {
  if (resolveProjectRootMode() !== 'fsa') return;
  try {
    for (const parent of await listProjectParents()) {
      if (parent.key !== PROJECTS_FOLDER_KEY && await sameEntry(parent.handle, folder)) return;
    }
    await projectDB.storeHandle(`${PARENT_PREFIX}${crypto.randomUUID()}`, folder);
    log.info('Place of a new project remembered as parent folder', { name: folder.name });
    changed();
  } catch (error) {
    log.warn('Could not remember the place of a new project', error);
  }
}

/** Forgets a parent folder: the toolbar shows fewer levels again, nothing on disk changes. */
export async function removeProjectParent(key: string): Promise<void> {
  if (key !== PROJECTS_FOLDER_KEY && !key.startsWith(PARENT_PREFIX)) return;
  const removed = (await listProjectParents()).find(parent => parent.key === key);
  // The projects folder can be the same place; it would show the same levels again.
  const folder = (await listProjectParents()).find(parent => parent.key === PROJECTS_FOLDER_KEY);
  if (removed && folder && key !== PROJECTS_FOLDER_KEY && await sameEntry(folder.handle, removed.handle)) {
    await projectDB.deleteHandle(PROJECTS_FOLDER_KEY);
  }
  await projectDB.deleteHandle(key);
  log.info('Parent folder forgotten', { key: key === PROJECTS_FOLDER_KEY ? key : PARENT_PREFIX });
  changed();
}

async function permission(handle: FileSystemHandle, mode: AccessMode, ask: boolean): Promise<boolean> {
  const permissionHandle = handle as ParentHandle;
  const call = ask ? permissionHandle.requestPermission : permissionHandle.queryPermission;
  if (typeof call !== 'function') return false;
  try {
    return await call.call(handle, { mode }) === 'granted';
  } catch (error) {
    if (ask) log.warn('Browser did not show the folder access prompt', { name: handle.name, error });
    return false;
  }
}

async function walk(parent: FileSystemDirectoryHandle, path: string[]): Promise<FileSystemDirectoryHandle | null> {
  let folder = parent;
  try {
    for (const name of path) folder = await folder.getDirectoryHandle(name);
    return folder;
  } catch {
    return null;
  }
}

/** Parents whose prompt was refused in this page: the next click asks for the project folder itself, as before. */
const refusedParents = new Set<string>();

/**
 * Access to a project folder that lost it. With a remembered parent that contains the project, the browser asks
 * once for that parent (which covers every project inside it), and the project folder is fetched again through the
 * resolved names. Without one, or when that fails, it asks for the project folder as before. Returns the handle to
 * use, or null when access was not given. Must start in the click handler.
 */
export async function allowProjectFolder(project: FileSystemDirectoryHandle, mode: AccessMode): Promise<FileSystemDirectoryHandle | null> {
  if (await permission(project, mode, false)) return project;
  const match = await findProjectParent(project);
  if (match && !refusedParents.has(match.key)) {
    if (await permission(match.handle, mode, true)) {
      if (await permission(project, mode, false)) {
        log.info('Project folder allowed through its parent folder', { levels: match.inside.length });
        return project;
      }
      const fresh = await walk(match.handle, match.inside);
      if (fresh && await permission(fresh, mode, false)) {
        log.info('Project folder fetched again through its parent folder', { levels: match.inside.length });
        return fresh;
      }
      log.warn('Parent folder allowed, but the project folder was not reachable through it', { parent: match.handle.name });
    } else {
      refusedParents.add(match.key);
      log.info('Parent folder access refused; asking for the project folder instead', { parent: match.handle.name });
    }
  }
  return await permission(project, mode, true) ? project : null;
}

export function resetProjectParentsForTests(): void {
  refusedParents.clear();
  listeners.clear();
  version = 0;
}
