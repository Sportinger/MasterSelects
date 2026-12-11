import { Logger } from '../../logger';
import { projectDB } from '../../projectDB';
import { requestMediaFileAccess, requestMediaSourceRootAccess } from '../mediaSourceRootAccess';
import type { NativeProjectCoreService } from '../core/NativeProjectCoreService';
import type { ProjectCoreService } from '../core/ProjectCoreService';
import { directoryHandleExists } from '../core/projectDirectoryPersistence';
import { allowProjectFolder } from '../core/projectParents';
import { isProjectFolder } from '../core/projectRootAccess';
import { rememberPickerIdUsed } from '../pickerMemory';
import {
  getRecentProject,
  recentProjectFolderPickerId,
  removeRecentProject,
  restoreRecentFsaProjectHandle,
  type RecentProjectEntry,
} from '../recentProjects';
import { t } from '../../../i18n';

const log = Logger.create('ProjectFileService');

export interface RecentProjectOpeningContext {
  isFsaAvailable: boolean;
  coreService: ProjectCoreService;
  ensureNativeBackendReady: () => Promise<NativeProjectCoreService | null>;
  activateFsaBackend: () => void;
}

export interface RecentProjectOpeningOptions {
  /**
   * The browser lost the stored folder access (evicted site storage), or the folder was moved, renamed
   * or deleted, and a folder picker opens for the project now. Lets the caller say in one sentence what to confirm there.
   */
  onFolderRecovery?: (projectName: string) => void;
}

/** The folder picker of a recovery was cancelled: nothing failed, the entry is kept. Callers check `name === 'AbortError'`. */
export class RecentProjectRecoveryCancelled extends Error {
  constructor(projectName: string) {
    super(t('Choosing the folder of "{name}" was cancelled.', { name: projectName }));
    this.name = 'AbortError';
  }
}

type RecoveryPickerWindow = Window & typeof globalThis & {
  showDirectoryPicker?: (options?: { id?: string; mode?: 'read' | 'readwrite'; startIn?: 'documents' | FileSystemHandle }) => Promise<FileSystemDirectoryHandle>;
};

type IterableDirectoryHandle = FileSystemDirectoryHandle & {
  values: () => AsyncIterableIterator<FileSystemFileHandle | FileSystemDirectoryHandle>;
};

/** A parent folder is searched only this far; a whole drive is not walked. */
const MAX_CHILD_FOLDERS_CHECKED = 256;
const DESCRIPTOR_MAX_BYTES = 65536;

function isAbortError(error: unknown): boolean {
  return typeof error === 'object' && error !== null && 'name' in error && error.name === 'AbortError';
}

/** The repository id in a folder's `project.msrepo.json`; null without a readable descriptor. */
async function readRepositoryId(folder: FileSystemDirectoryHandle): Promise<string | null> {
  try {
    const file = await (await folder.getFileHandle('project.msrepo.json')).getFile();
    if (file.size > DESCRIPTOR_MAX_BYTES) return null;
    let descriptor: { repositoryId?: unknown } | undefined;
    try { descriptor = JSON.parse(await file.text()) as { repositoryId?: unknown }; }
    catch {
      const [{ directoryBackend }, { readDescriptor }] = await Promise.all([import('../repository/backends/directoryBackend'), import('../repository/persistence/descriptorFile')]);
      descriptor = (await readDescriptor(directoryBackend(folder, 'recent-probe', false)))?.descriptor as { repositoryId?: unknown } | undefined;
    }
    return typeof descriptor?.repositoryId === 'string' && descriptor.repositoryId ? descriptor.repositoryId : null;
  } catch {
    return null;
  }
}

/**
 * Whether a folder is the recent entry's project. Entries know their repository id since this
 * check exists; older entries can only be matched by a project folder of the same name.
 */
async function isEntryFolder(folder: FileSystemDirectoryHandle, entry: RecentProjectEntry): Promise<boolean> {
  if (entry.repositoryId) return await readRepositoryId(folder) === entry.repositoryId;
  const names = [entry.folderName, entry.name].filter((name): name is string => Boolean(name?.trim()))
    .map((name) => name.trim().toLocaleLowerCase());
  if (!names.includes(folder.name.toLocaleLowerCase())) return false;
  try { return await isProjectFolder(folder); } catch { return false; }
}

/**
 * The project folder within the picked folder: the folder itself, or one of its direct subfolders.
 * Chrome reopens a new project's id at the folder its parent was picked in, so pressing Select there
 * has to work as well.
 */
export async function findRecentProjectFolder(
  picked: FileSystemDirectoryHandle,
  entry: RecentProjectEntry,
): Promise<FileSystemDirectoryHandle | null> {
  if (await isEntryFolder(picked, entry)) return picked;
  let checked = 0;
  try {
    for await (const child of (picked as IterableDirectoryHandle).values()) {
      if (child.kind !== 'directory') continue;
      if (await isEntryFolder(child, entry)) return child;
      checked += 1;
      if (checked >= MAX_CHILD_FOLDERS_CHECKED) break;
    }
  } catch (error) {
    log.debug('Could not list the picked folder while looking for the project', { picked: picked.name, error });
  }
  return null;
}

/**
 * Chrome evicted the site's storage (for example when the disk filled up): the stored folder handle is
 * gone, the recent entry (localStorage) and Chrome's per-id picker memory (profile settings) are not.
 * A folder that was moved, renamed or deleted since then leaves a handle that points nowhere; same way back.
 * The tile click opens the picker with the project's own id, which starts at its folder when that id
 * was used before; the person confirms it, the folder is checked and stored again under the entry.
 */
async function recoverRecentProjectFolder(
  context: RecentProjectOpeningContext,
  entry: RecentProjectEntry & { handleKey: string },
  options: RecentProjectOpeningOptions,
): Promise<boolean> {
  const picker = (window as RecoveryPickerWindow).showDirectoryPicker;
  if (typeof picker !== 'function') {
    throw new Error(t('The saved folder access for "{name}" is unavailable. Use Open existing to reconnect its project folder.', { name: entry.name }));
  }
  const pickerId = recentProjectFolderPickerId(entry);
  log.info('The folder of a recent project is missing or its saved access was lost; asking for its folder', { name: entry.name, pickerId });
  options.onFolderRecovery?.(entry.name);

  let picked: FileSystemDirectoryHandle;
  try {
    // The id's memory wins over Documents; Documents is only the start of a never used id.
    picked = await picker({ id: pickerId, mode: 'readwrite', startIn: 'documents' });
  } catch (error) {
    if (isAbortError(error)) throw new RecentProjectRecoveryCancelled(entry.name);
    // A permission prompt before this can use up the click the picker needs.
    if (error instanceof DOMException && error.name === 'SecurityError') {
      throw new Error(t('The folder of "{name}" was not found. It was moved, renamed or deleted. Click "{name}" again to choose its folder.', { name: entry.name }));
    }
    throw error;
  }
  rememberPickerIdUsed(pickerId);

  const folder = await findRecentProjectFolder(picked, entry);
  if (!folder) {
    log.warn('The picked folder is not the recent project', { name: entry.name, picked: picked.name });
    throw new Error(t('"{picked}" is not the folder of "{name}". Click "{name}" again and choose its project folder.', { picked: picked.name, name: entry.name }));
  }

  await restoreRecentFsaProjectHandle(entry.id, folder, pickerId);
  log.info('Recent project folder reconnected', { name: entry.name, folder: folder.name });
  return openRecentFsaFolder(context, entry, folder);
}

async function openRecentFsaFolder(
  context: RecentProjectOpeningContext,
  recentProject: RecentProjectEntry,
  projectHandle: FileSystemDirectoryHandle,
  onMissingFolder?: () => Promise<boolean>,
): Promise<boolean> {
  // Through a remembered parent folder when one holds the project (one prompt for every project inside it),
  // else the project folder itself, as before.
  const allowed = await allowProjectFolder(projectHandle, 'readwrite');
  if (!allowed) {
    throw new Error(t('Folder access was not granted for "{name}". Retry or use Open existing to reconnect it.', { name: recentProject.name }));
  }
  if (onMissingFolder && !await directoryHandleExists(allowed)) return onMissingFolder();
  // Media folders and linked files whose handles are gone are skipped; the reconnect dialog offers them.
  await requestMediaSourceRootAccess(recentProject.mediaSourceRootIds ?? []);
  await requestMediaFileAccess(recentProject.mediaFileIds ?? []);

  context.activateFsaBackend();
  const loaded = await context.coreService.loadProject(allowed);
  if (!loaded) {
    throw new Error(`"${recentProject.name}" could not be read. Its folder link has been kept; retry or choose its folder with Open existing.`);
  }
  return loaded;
}

export async function openRecentProject(
  context: RecentProjectOpeningContext,
  id: string,
  options: RecentProjectOpeningOptions = {},
): Promise<boolean> {
  const recentProject = getRecentProject(id);
  if (!recentProject) {
    return false;
  }

  if (recentProject.backend === 'native') {
    if (!recentProject.path) {
      await removeRecentProject(id);
      return false;
    }

    const nativeCore = await context.ensureNativeBackendReady();
    return nativeCore ? nativeCore.loadProject(recentProject.path) : false;
  }

  if (recentProject.backend === 'opfs') {
    return recentProject.path
      ? context.coreService.openStoredProject(recentProject.path)
      : false;
  }

  if (!context.isFsaAvailable || !recentProject.handleKey) {
    // WebKit may have legacy FSA-shaped metadata even though it could not
    // clone the OPFS directory handle into IndexedDB. The folder name is
    // enough to re-derive the project from the origin-private root.
    return !context.isFsaAvailable
      ? context.coreService.openStoredProject(recentProject.name)
      : false;
  }

  let storedHandle: FileSystemHandle | null = null;
  try {
    storedHandle = await projectDB.getStoredHandle(recentProject.handleKey);
  } catch (error) {
    log.warn('Failed to read recent project handle', error);
    return false;
  }

  const entry = { ...recentProject, handleKey: recentProject.handleKey };
  const recover = () => recoverRecentProjectFolder(context, entry, options);
  if (!storedHandle || storedHandle.kind !== 'directory') return recover();

  return openRecentFsaFolder(context, recentProject, storedHandle as FileSystemDirectoryHandle, recover);
}
