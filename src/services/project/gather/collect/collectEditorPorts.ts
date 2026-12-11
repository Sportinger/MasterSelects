// The editor side of a collect run: the open project folder as target, the media store and repository
// for switching and saving, and the ways this browser has to read and remove each kind of source.

import { useMediaStore } from '../../../../stores/mediaStore';
import { updateTimelineClips } from '../../../../stores/mediaStore/slices/fileManage/timelineClipReload';
import { projectDB } from '../../../projectDB';
import { NativeHelperClient } from '../../../nativeHelper/NativeHelperClient';
import { getMediaSourceRootHandle } from '../../mediaSourceRoots';
import { cacheProjectFileHandle } from '../../mediaSourceResolver';
import { createRenderablePrimaryMediaObjectUrl } from '../../mediaObjectUrlManager';
import { getFsaProjectFolderPath } from '../../core/projectPackage';
import { PROJECT_FOLDERS } from '../../core/constants';
import { PROJECT_FOLDER_MEDIA_SOURCE_ROOT_ID } from '../../types/project.types';
import type { RepositorySession } from '../../repository/RepositorySession';
import { flushEditorRepository } from '../../repository/lifecycle/editorRepositoryLifecycle';
import { beginEditorTransaction, cancelEditorTransaction, commitEditorTransaction, flushEditorRepositoryViews,
  ownsEditorTransaction, runEditorTransaction } from '../../repository/transaction/editorMutationRuntime';
import { fetchRemoteOriginals, readableOriginal } from '../gatherSources';
import { Logger } from '../../../logger';
import type { CollectPlanEntry } from './collectPlan';
import type { CollectJournalEntry, CollectPorts } from './collectRun';
import { chainRemovers, fileHandleRemover, folderRemover, helperRemover, projectFolderTarget } from './collectFileAccess';
import { collectSourceHandleKey, parseSourceKey } from './collectSources';
import { msg, t } from '../../../../i18n';

const log = Logger.create('GatherCollect');

/** "Raw/Shoot/a.mov" → the physical path inside the project folder (packaged projects use "<Name> Media"). */
export function physicalProjectPath(root: FileSystemDirectoryHandle, logical: string): string {
  const [first, ...rest] = logical.split('/');
  return first?.toLowerCase() === PROJECT_FOLDERS.RAW.toLowerCase() ? [getFsaProjectFolderPath(root, 'RAW'), ...rest].join('/') : logical;
}

async function fileIn(directory: FileSystemDirectoryHandle, path: string): Promise<{ parent: FileSystemDirectoryHandle; name: string; handle: FileSystemFileHandle } | null> {
  const segments = path.split('/').filter(Boolean);
  try {
    let parent = directory;
    for (const segment of segments.slice(0, -1)) parent = await parent.getDirectoryHandle(segment);
    const name = segments.at(-1)!;
    return { parent, name, handle: await parent.getFileHandle(name) };
  } catch { return null; }
}

/**
 * Only the handle remembered before the run: after the switch, the media's own handle points to the copy,
 * so falling back to it would stat or remove the copy instead of the original.
 */
async function storedSourceHandle(mediaId: string): Promise<FileSystemFileHandle | null> {
  const handle = await projectDB.getStoredHandle(collectSourceHandleKey(mediaId)).catch(() => null);
  return handle?.kind === 'file' ? handle as FileSystemFileHandle : null;
}

/** The file of a source as it is now, wherever its key says it lies. */
async function sourceFile(root: FileSystemDirectoryHandle, entry: CollectPlanEntry): Promise<{ file: File; parent?: FileSystemDirectoryHandle; name?: string; handle?: FileSystemFileHandle } | null> {
  const key = parseSourceKey(entry.sourceKey);
  if (!key) return null;
  if (key.kind === 'project' || key.kind === 'root') {
    const base = key.kind === 'project' ? root
      : key.rootId === PROJECT_FOLDER_MEDIA_SOURCE_ROOT_ID ? root : await getMediaSourceRootHandle(key.rootId);
    if (!base) return null;
    const found = await fileIn(base, key.kind === 'project' ? physicalProjectPath(root, key.path) : key.path);
    return found ? { ...found, file: await found.handle.getFile() } : null;
  }
  if (key.kind === 'handle') {
    const handle = await storedSourceHandle(key.mediaId);
    try { return handle ? { file: await handle.getFile(), handle } : null; } catch { return null; }
  }
  return null;
}

export interface EditorCollectContext { session: RepositorySession; root: FileSystemDirectoryHandle; }

/** Why collecting cannot run in this project, or null. */
export async function collectUnavailableReason(session: RepositorySession | null, root: FileSystemDirectoryHandle | null): Promise<string | null> {
  if (!session) return t('Open a project first.');
  if (!session.opening.writable) return t('This project is open read-only.');
  if (session.location.kind === 'opfs' || !root) return t('This project is kept in browser storage. Save it to a folder first, then collect into that folder.');
  const permission = root as FileSystemDirectoryHandle & { queryPermission?: (descriptor: { mode: 'readwrite' }) => Promise<PermissionState> };
  if (typeof permission.queryPermission === 'function' && await permission.queryPermission({ mode: 'readwrite' }) !== 'granted') {
    return t('The project folder is not writable right now. Allow folder access in the toolbar, then try again.');
  }
  return null;
}

/** Handles whose readwrite permission removing the sources needs; asked for from the confirm click. */
export async function removalAccessHandles(entries: readonly CollectPlanEntry[]): Promise<FileSystemHandle[]> {
  const handles: FileSystemHandle[] = [];
  for (const entry of entries) {
    if (entry.action !== 'move') continue;
    const key = parseSourceKey(entry.sourceKey);
    if (key?.kind === 'root' && key.rootId !== PROJECT_FOLDER_MEDIA_SOURCE_ROOT_ID) {
      const root = await getMediaSourceRootHandle(key.rootId); if (root) handles.push(root);
    } else if (key?.kind === 'handle') {
      const handle = await storedSourceHandle(key.mediaId); if (handle) handles.push(handle);
    }
  }
  return handles;
}

export function editorCollectPorts({ session, root }: EditorCollectContext): CollectPorts {
  const target = projectFolderTarget(root);
  const physical = (path: string) => physicalProjectPath(root, path);
  const removeAny = chainRemovers(
    folderRemover(async entry => {
      const key = parseSourceKey(entry.sourceKey);
      if (key?.kind !== 'project' && key?.kind !== 'root') return null;
      const found = await sourceFile(root, entry);
      return found?.parent && found.name ? { directory: found.parent, name: found.name } : null;
    }),
    fileHandleRemover(async entry => {
      const key = parseSourceKey(entry.sourceKey);
      return key?.kind === 'handle' ? storedSourceHandle(key.mediaId) : null;
    }),
    helperRemover(entry => {
      const key = parseSourceKey(entry.sourceKey);
      return NativeHelperClient.isConnected() && key?.kind === 'path' ? key.path : null;
    }, path => NativeHelperClient.deleteFile(path)),
  );
  /** Last guard: never remove a file that is the copy itself (same entry on disk). */
  const removeSource: CollectPorts['removeSource'] = async entry => {
    const copy = await fileIn(root, physical(entry.target));
    const found = await sourceFile(root, entry);
    const source = found?.handle as (FileSystemFileHandle & { isSameEntry?: (other: FileSystemHandle) => Promise<boolean> }) | undefined;
    if (copy && source?.isSameEntry && await source.isSameEntry(copy.handle)) return { removed: false, reason: 'The original and the copy are the same file.' };
    return removeAny(entry);
  };
  return {
    async openSource(entry) {
      const current = readableOriginal(entry.mediaIds[0]!, entry.identity);
      if (current) return current;
      const key = parseSourceKey(entry.sourceKey);
      if (!key) {
        const failed = await fetchRemoteOriginals([{ id: entry.mediaIds[0]!, name: entry.names[0]!, type: 'video', bytes: entry.bytes, status: 'fetch', identity: entry.identity }]);
        const fetched = readableOriginal(entry.mediaIds[0]!, entry.identity);
        if (failed.length || !fetched) throw new Error('No device or cloud copy answered');
        return fetched;
      }
      if (key.kind === 'blob') {
        const stored = await session.client.readBlob(entry.identity);
        if (!stored) throw new Error('The stored original is not available');
        return stored;
      }
      const found = await sourceFile(root, entry);
      if (!found) throw new Error('The file is not reachable');
      return found.file;
    },
    writeTarget: (path, chunks) => target.writeTarget(physical(path), chunks),
    readTarget: path => target.readTarget(physical(path)),
    removeTarget: path => target.removeTarget(physical(path)),
    async switchMedia(entry) {
      const found = await fileIn(root, physical(entry.target));
      if (!found) throw new Error('The copy is missing');
      const file = await found.handle.getFile();
      for (const id of entry.mediaIds) {
        const media = useMediaStore.getState().files.find(item => item.id === id);
        if (!media) continue;
        if (media.projectPath === entry.target && media.file?.size === file.size && !media.sourceRootId) continue;
        await cacheProjectFileHandle(id, found.handle, true);
        // A background revision: the project now records the copy's path; it is no Undo step.
        const token = beginEditorTransaction(msg('Media collected into project'), 'background');
        try {
          runEditorTransaction(token, () => useMediaStore.setState(state => ({
            files: state.files.map(item => item.id === id ? { ...item, file, projectPath: entry.target, filePath: entry.target,
              absolutePath: undefined, sourceRootId: undefined, sourceRelativePath: undefined, hasFileHandle: true, fileSize: file.size } : item),
          })));
          commitEditorTransaction(token);
        } catch (error) { if (ownsEditorTransaction(token)) cancelEditorTransaction(token); throw error; }
        try {
          const url = await createRenderablePrimaryMediaObjectUrl(id, file, { revokeExisting: false });
          useMediaStore.setState(state => ({ files: state.files.map(item => item.id === id && item.file === file ? { ...item, url } : item) }));
        } catch (error) { log.warn('The collected copy has no preview URL yet', { id, error }); }
        // Clips read from the copy from now on, so removing the original cannot break playback.
        await updateTimelineClips(id, file, { sameSource: true, invalidateCaches: false, generateThumbnails: false, source: 'background' });
      }
    },
    async saveProject() {
      await flushEditorRepository();
      // The project paths of media are saved with the workspace views (per device).
      await flushEditorRepositoryViews();
    },
    async statSource(entry: CollectJournalEntry) {
      const key = parseSourceKey(entry.sourceKey);
      if (key?.kind === 'path') {
        if (!NativeHelperClient.isConnected()) return entry.source ?? null;
        // The helper reports existence only; size and time are those recorded when it was copied.
        return (await NativeHelperClient.exists(key.path)).exists ? entry.source ?? { size: entry.identity.length, lastModified: 0 } : null;
      }
      const found = await sourceFile(root, entry);
      return found ? { size: found.file.size, lastModified: found.file.lastModified } : null;
    },
    removeSource,
  };
}
