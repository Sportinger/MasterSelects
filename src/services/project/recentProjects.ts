import { Logger } from '../logger';
import { projectDB } from '../projectDB';
import type { ProjectFile } from './types';
import { resolveProjectRootMode } from './core/projectRootAccess';
import { getBrowserStorageKind, type BrowserStorageKind } from './core/browserStorageRoot';
import { projectPickerId } from './pickerMemory';

const log = Logger.create('RecentProjects');

const RECENT_PROJECTS_KEY = 'ms-recent-projects';
const RECENT_PROJECT_HANDLE_PREFIX = 'recentProject:';
/** The project overview shows five and the rest behind "Show more". */
const MAX_RECENT_PROJECTS = 30;
const storeField = (store: BrowserStorageKind | undefined) => store ? { store } : {};

export const RECENT_PROJECTS_CHANGED_EVENT = 'masterselects-recent-projects-changed';
/** Asks the editor's toolbar to open a recent project (detail: its id), from places outside the toolbar such as the account dialog. */
export const OPEN_RECENT_PROJECT_EVENT = 'masterselects-open-recent-project';
export function requestOpenRecentProject(id: string): void {
  if (typeof window !== 'undefined') window.dispatchEvent(new CustomEvent<string>(OPEN_RECENT_PROJECT_EVENT, { detail: id }));
}

export type RecentProjectBackend = 'fsa' | 'opfs' | 'native';

export interface RecentProjectEntry {
  id: string;
  name: string;
  backend: RecentProjectBackend;
  lastOpenedAt: number;
  updatedAt?: string;
  handleKey?: string;
  path?: string;
  /** Media folders of an FSA project, re-allowed by the click that opens it. */
  mediaSourceRootIds?: string[];
  /** Media linked as single files (no project copy), re-allowed by the same click. */
  mediaFileIds?: string[];
  /** Browser projects: the store it was opened from; `indexeddb` is the temporary fallback. */
  store?: BrowserStorageKind;
  /** The repository of the project (FSA: proves a re-picked folder is this project; all: matches its room in the overview). */
  repositoryId?: string;
  /** FSA projects: the folder's name when it was last opened (entries from before repositoryId). */
  folderName?: string;
  /** FSA projects: picker id Chrome remembers this project's folder under (see pickerMemory). */
  folderPickerId?: string;
}

/** Identity an FSA entry learns when its project opens or is created. */
export interface RecentFsaProjectIdentity {
  repositoryId?: string;
  /** Id the folder (or its parent, for a new project) was just picked with. */
  folderPickerId?: string;
}

/** One click may prompt for a few files; Chrome's restore prompt usually grants them all at once. */
const MAX_REMEMBERED_MEDIA_FILES = 200;

function getStorage(): Storage | null {
  if (typeof window === 'undefined') {
    return null;
  }

  try {
    return window.localStorage;
  } catch {
    return null;
  }
}

function normalizeNativePath(path: string): string {
  return path.trim().replace(/\\/g, '/').replace(/\/+$/, '');
}

function getNameFromPath(path: string): string {
  const parts = normalizeNativePath(path).split('/').filter(Boolean);
  return parts.at(-1) ?? 'Project';
}

function createRecentId(): string {
  return `recent-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

function isRecentProjectEntry(value: unknown): value is RecentProjectEntry {
  if (!value || typeof value !== 'object') {
    return false;
  }

  const entry = value as Partial<RecentProjectEntry>;
  if (typeof entry.id !== 'string' || typeof entry.name !== 'string') {
    return false;
  }

  if (entry.backend !== 'fsa' && entry.backend !== 'opfs' && entry.backend !== 'native') {
    return false;
  }

  if (typeof entry.lastOpenedAt !== 'number' || !Number.isFinite(entry.lastOpenedAt)) {
    return false;
  }

  if (entry.backend === 'fsa') {
    return typeof entry.handleKey === 'string';
  }

  if (entry.backend === 'opfs') {
    return typeof entry.path === 'string' && entry.path.length > 0;
  }

  return typeof entry.path === 'string' && entry.path.length > 0;
}

function dispatchRecentProjectsChanged(): void {
  if (typeof window === 'undefined') {
    return;
  }

  window.dispatchEvent(new CustomEvent(RECENT_PROJECTS_CHANGED_EVENT));
}

function readRecentProjects(): RecentProjectEntry[] {
  const storage = getStorage();
  if (!storage) {
    return [];
  }

  try {
    const raw = storage.getItem(RECENT_PROJECTS_KEY);
    if (!raw) {
      return [];
    }

    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) {
      return [];
    }

    return parsed
      .filter(isRecentProjectEntry)
      .toSorted((left, right) => right.lastOpenedAt - left.lastOpenedAt)
      .slice(0, MAX_RECENT_PROJECTS);
  } catch (error) {
    log.warn('Failed to read recent projects', error);
    return [];
  }
}

function writeRecentProjects(entries: RecentProjectEntry[]): void {
  const storage = getStorage();
  if (!storage) {
    return;
  }

  const normalized = entries
    .toSorted((left, right) => right.lastOpenedAt - left.lastOpenedAt)
    .slice(0, MAX_RECENT_PROJECTS);

  try {
    storage.setItem(RECENT_PROJECTS_KEY, JSON.stringify(normalized));
    dispatchRecentProjectsChanged();
  } catch (error) {
    log.warn('Failed to write recent projects', error);
  }
}

async function deleteFsaHandle(handleKey: string | undefined): Promise<void> {
  if (!handleKey) {
    return;
  }

  try {
    await projectDB.deleteHandle(handleKey);
  } catch (error) {
    log.debug('Failed to delete recent project handle', { handleKey, error });
  }
}

async function isSameDirectoryHandle(
  left: FileSystemDirectoryHandle,
  right: FileSystemHandle | null,
): Promise<boolean> {
  if (!right || right.kind !== 'directory') {
    return false;
  }

  try {
    return await left.isSameEntry(right);
  } catch {
    return false;
  }
}

async function findFsaEntry(
  entries: RecentProjectEntry[],
  handle: FileSystemDirectoryHandle,
): Promise<RecentProjectEntry | null> {
  for (const entry of entries) {
    if (entry.backend !== 'fsa' || !entry.handleKey) {
      continue;
    }

    const storedHandle = await projectDB.getStoredHandle(entry.handleKey);
    if (await isSameDirectoryHandle(handle, storedHandle)) {
      return entry;
    }
  }

  return null;
}

function mediaSourceRootIdsOf(value: unknown): string[] | undefined {
  return Array.isArray(value) ? value.filter((id): id is string => typeof id === 'string' && id.length > 0) : undefined;
}

/** Linked media outside the project folder: their saved file access lapses with the browser session. */
function linkedMediaFileIdsOf(projectData: ProjectFile | null): string[] | undefined {
  if (!Array.isArray(projectData?.media)) return undefined;
  return projectData.media.filter(media => media && typeof media.id === 'string' && !media.projectPath)
    .map(media => media.id).slice(0, MAX_REMEMBERED_MEDIA_FILES);
}

function upsertEntry(entries: RecentProjectEntry[], nextEntry: RecentProjectEntry): RecentProjectEntry[] {
  return [
    nextEntry,
    ...entries.filter((entry) => entry.id !== nextEntry.id),
  ];
}

function pruneRemovedEntries(before: RecentProjectEntry[], after: RecentProjectEntry[]): RecentProjectEntry[] {
  const keptIds = new Set(after.map((entry) => entry.id));
  return before.filter((entry) => !keptIds.has(entry.id));
}

async function persistEntries(entries: RecentProjectEntry[]): Promise<void> {
  const sorted = entries.toSorted((left, right) => right.lastOpenedAt - left.lastOpenedAt);
  const kept = sorted.slice(0, MAX_RECENT_PROJECTS);
  const removed = pruneRemovedEntries(sorted, kept);

  await Promise.all(removed.map((entry) => entry.backend === 'fsa'
    ? deleteFsaHandle(entry.handleKey)
    : Promise.resolve()));

  writeRecentProjects(kept);
}

export function getRecentProjects(): RecentProjectEntry[] {
  return readRecentProjects();
}

export function getRecentProject(id: string): RecentProjectEntry | null {
  return getRecentProjects().find((entry) => entry.id === id) ?? null;
}

export async function addRecentFsaProject(
  handle: FileSystemDirectoryHandle,
  projectData: ProjectFile | null,
  identity: RecentFsaProjectIdentity = {},
): Promise<void> {
  if (resolveProjectRootMode() === 'opfs') {
    const entries = getRecentProjects();
    const projectName = handle.name || projectData?.name || 'Project';
    const existing = entries.find((entry) => entry.backend === 'opfs' && entry.path === projectName);
    const nextEntry: RecentProjectEntry = {
      id: existing?.id ?? createRecentId(),
      name: projectData?.name || projectName,
      backend: 'opfs',
      path: projectName,
      updatedAt: projectData?.updatedAt,
      lastOpenedAt: Date.now(),
      ...storeField(getBrowserStorageKind() ?? undefined),
    };
    await persistEntries(upsertEntry(entries, nextEntry));
    return;
  }

  const entries = getRecentProjects();
  const existing = await findFsaEntry(entries, handle);
  const id = existing?.id ?? createRecentId();
  const handleKey = existing?.handleKey ?? `${RECENT_PROJECT_HANDLE_PREFIX}${id}`;

  try {
    await projectDB.storeHandle(handleKey, handle);
  } catch (error) {
    log.warn('Failed to store recent project handle', error);
    return;
  }

  const nextEntry: RecentProjectEntry = {
    id,
    name: projectData?.name || handle.name || 'Project',
    backend: 'fsa',
    handleKey,
    updatedAt: projectData?.updatedAt,
    lastOpenedAt: Date.now(),
    mediaSourceRootIds: mediaSourceRootIdsOf(projectData?.mediaSourceRoots?.map((root) => root.id))
      ?? mediaSourceRootIdsOf(existing?.mediaSourceRootIds),
    mediaFileIds: linkedMediaFileIdsOf(projectData) ?? mediaSourceRootIdsOf(existing?.mediaFileIds),
    repositoryId: identity.repositoryId ?? existing?.repositoryId,
    folderName: handle.name || existing?.folderName,
    // Chrome already remembers the folder under the id the entry has; a new one starts empty.
    folderPickerId: existing?.folderPickerId ?? identity.folderPickerId,
  };

  await persistEntries(upsertEntry(entries, nextEntry));
}

/**
 * The picker id of a recent folder project. Entries from before picker ids, or opened through Open
 * existing, derive a stable one; recovering such a project once teaches Chrome its folder.
 */
export function recentProjectFolderPickerId(entry: RecentProjectEntry): string {
  return entry.folderPickerId ?? projectPickerId('project', entry.repositoryId ?? entry.id);
}

/**
 * A recent folder project whose stored handle was lost gets the re-picked folder under its own
 * handle key, so the entry, its media folders and its picker id stay as they were.
 */
export async function restoreRecentFsaProjectHandle(
  id: string,
  handle: FileSystemDirectoryHandle,
  folderPickerId: string,
): Promise<boolean> {
  const entries = getRecentProjects();
  const entry = entries.find((candidate) => candidate.id === id && candidate.backend === 'fsa');
  if (!entry?.handleKey) return false;
  await projectDB.storeHandle(entry.handleKey, handle);
  writeRecentProjects(entries.map((candidate) => candidate.id === id
    ? { ...candidate, folderPickerId, folderName: handle.name }
    : candidate));
  return true;
}

export async function getRecentFsaProjectMediaSourceRootIds(handle: FileSystemDirectoryHandle): Promise<string[]> {
  if (resolveProjectRootMode() !== 'fsa') return [];
  const entry = await findFsaEntry(getRecentProjects(), handle);
  return mediaSourceRootIdsOf(entry?.mediaSourceRootIds) ?? [];
}

export async function getRecentFsaProjectMediaFileIds(handle: FileSystemDirectoryHandle): Promise<string[]> {
  if (resolveProjectRootMode() !== 'fsa') return [];
  const entry = await findFsaEntry(getRecentProjects(), handle);
  return mediaSourceRootIdsOf(entry?.mediaFileIds) ?? [];
}

export async function rememberRecentFsaProjectMediaSourceRoots(
  handle: FileSystemDirectoryHandle,
  rootIds: string[],
): Promise<void> {
  if (resolveProjectRootMode() !== 'fsa') return;
  const entries = getRecentProjects();
  const entry = await findFsaEntry(entries, handle);
  if (!entry) return;
  writeRecentProjects(entries.map((candidate) => candidate.id === entry.id
    ? { ...candidate, mediaSourceRootIds: [...new Set(rootIds)] }
    : candidate));
}

/** `store` is where the project was opened from (default: this tab's browser storage). */
export async function addRecentOpfsProject(path: string, projectData: ProjectFile | null, store = getBrowserStorageKind() ?? undefined, repositoryId?: string): Promise<void> {
  const entries = getRecentProjects();
  const existing = entries.find(entry => entry.backend === 'opfs' && entry.path === path);
  const repository = repositoryId ?? existing?.repositoryId;
  await persistEntries(upsertEntry(entries, { id: existing?.id ?? createRecentId(), backend: 'opfs', path,
    name: projectData?.name ?? getNameFromPath(path), updatedAt: projectData?.updatedAt, lastOpenedAt: Date.now(), ...storeField(store),
    ...(repository ? { repositoryId: repository } : {}) }));
}

export async function addRecentNativeProject(
  path: string,
  projectData: ProjectFile | null,
): Promise<void> {
  const normalizedPath = normalizeNativePath(path);
  if (!normalizedPath) {
    return;
  }

  const entries = getRecentProjects();
  const existing = entries.find((entry) => entry.backend === 'native' && entry.path === normalizedPath);
  const nextEntry: RecentProjectEntry = {
    id: existing?.id ?? createRecentId(),
    name: projectData?.name || getNameFromPath(normalizedPath),
    backend: 'native',
    path: normalizedPath,
    updatedAt: projectData?.updatedAt,
    lastOpenedAt: Date.now(),
  };

  await persistEntries(upsertEntry(entries, nextEntry));
}

export async function removeRecentFsaProject(handle: FileSystemDirectoryHandle): Promise<void> {
  const entries = getRecentProjects();
  const entry = await findFsaEntry(entries, handle);
  if (!entry) {
    return;
  }

  await removeRecentProject(entry.id);
}

export async function removeRecentNativeProject(path: string): Promise<void> {
  const normalizedPath = normalizeNativePath(path);
  const entry = getRecentProjects()
    .find((candidate) => candidate.backend === 'native' && candidate.path === normalizedPath);

  if (!entry) {
    return;
  }

  await removeRecentProject(entry.id);
}

export async function removeRecentProject(id: string): Promise<void> {
  const entries = getRecentProjects();
  const removed = entries.find((entry) => entry.id === id);

  if (removed?.backend === 'fsa') {
    await deleteFsaHandle(removed.handleKey);
  }

  writeRecentProjects(entries.filter((entry) => entry.id !== id));
}

export async function clearRecentProjects(): Promise<void> {
  const entries = getRecentProjects();
  await Promise.all(entries.map((entry) => entry.backend === 'fsa'
    ? deleteFsaHandle(entry.handleKey)
    : Promise.resolve()));
  writeRecentProjects([]);
}
