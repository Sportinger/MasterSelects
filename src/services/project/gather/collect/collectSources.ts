// Where each media file of the open project lies, for "Collect into project folder". Builds the plan
// input from the gather scan and the Media panel: the panel folders, the file name, the place of the
// source and whether the browser can remove it there. Each source gets a key the run can resolve again
// in a later session (resume), after the media already point to their copies.

import { useMediaStore } from '../../../../stores/mediaStore';
import type { MediaFile, MediaFolder } from '../../../../stores/mediaStore/types';
import { projectDB } from '../../../projectDB';
import { NativeHelperClient } from '../../../nativeHelper/NativeHelperClient';
import { getMediaSourceRootHandle } from '../../mediaSourceRoots';
import { PROJECT_FOLDER_MEDIA_SOURCE_ROOT_ID } from '../../types/project.types';
import { PROJECT_FOLDERS } from '../../core/constants';
import { getFsaProjectFolderPath } from '../../core/projectPackage';
import type { GatherSourceItem, GatherSourceScan } from '../gatherSources';
import type { CollectSourceItem } from './collectPlan';
import { msg } from '../../../../i18n';

/** Key of a copy of the source's own handle, kept while a run may still need to remove that source. */
export const collectSourceHandleKey = (mediaId: string) => `gather_source_${mediaId}`;

/** What a source key says: how to reach the file again. */
export type ParsedSourceKey =
  | { kind: 'root'; rootId: string; path: string }
  | { kind: 'project'; path: string }
  | { kind: 'handle'; mediaId: string }
  | { kind: 'path'; path: string }
  | { kind: 'blob'; hash: string }
  | { kind: 'file'; mediaId: string };

export function parseSourceKey(key: string | null): ParsedSourceKey | null {
  if (!key) return null;
  const at = key.indexOf(':'); const kind = key.slice(0, at); const rest = key.slice(at + 1);
  if (kind === 'root') { const split = rest.indexOf('|'); return { kind, rootId: rest.slice(0, split), path: rest.slice(split + 1) }; }
  if (kind === 'project' || kind === 'path') return { kind, path: rest };
  if (kind === 'handle' || kind === 'file') return { kind, mediaId: rest };
  if (kind === 'blob') return { kind, hash: rest };
  return null;
}

function folderPathOf(media: MediaFile, folders: readonly MediaFolder[]): string[] {
  const byId = new Map(folders.map(folder => [folder.id, folder]));
  const path: string[] = []; const seen = new Set<string>();
  for (let id = media.parentId; id && !seen.has(id); id = byId.get(id)?.parentId ?? null) {
    seen.add(id); const folder = byId.get(id); if (!folder) break; path.unshift(folder.name);
  }
  return path;
}

function fileNameOf(media: MediaFile): string {
  const fromPath = (media.filePath ?? media.absolutePath ?? media.sourceRelativePath ?? media.projectPath ?? '').split(/[\\/]/).filter(Boolean).at(-1);
  return media.file?.name || fromPath || media.name;
}

/** A folder that holds a MasterSelects project belongs to that project: its files are copied, never moved. */
async function isProjectFolder(directory: FileSystemDirectoryHandle): Promise<boolean> {
  try { await directory.getFileHandle('project.msrepo.json'); return true; } catch { return false; }
}

type Located = Pick<CollectSourceItem, 'location' | 'sourceKey' | 'sourceLabel' | 'projectPath' | 'keepSource'> & { fileName?: string };

type PermissionDirectory = FileSystemDirectoryHandle & { queryPermission?: (descriptor: { mode: 'readwrite' }) => Promise<PermissionState> };

/** The browser already refused changing this folder ("Don't allow"); asking again in the confirm click would not help. */
async function writeDenied(directory: FileSystemDirectoryHandle): Promise<boolean> {
  const permission = directory as PermissionDirectory;
  if (typeof permission.queryPermission !== 'function') return false;
  try { return await permission.queryPermission({ mode: 'readwrite' }) === 'denied'; } catch { return false; }
}

/** "Footage/a.mov", or "Raw/…" for the physical media folder, when the file lies inside the open project folder. */
async function pathInProject(projectRoot: FileSystemDirectoryHandle | null, handle: FileSystemFileHandle): Promise<string | null> {
  if (!projectRoot) return null;
  let parts: string[] | null = null;
  try { parts = await projectRoot.resolve(handle); } catch { return null; }
  if (!parts?.length) return null;
  const physicalRaw = getFsaProjectFolderPath(projectRoot, 'RAW').split('/');
  const inRaw = physicalRaw.every((part, index) => parts![index]?.toLowerCase() === part.toLowerCase());
  return inRaw ? [PROJECT_FOLDERS.RAW, ...parts.slice(physicalRaw.length)].join('/') : parts.join('/');
}

async function locate(media: MediaFile, item: GatherSourceItem, roots: Map<string, FileSystemDirectoryHandle | null>, helper: boolean,
  projectRoot: FileSystemDirectoryHandle | null): Promise<Located> {
  if (item.status === 'fetch') return { location: 'remote', sourceKey: null, sourceLabel: msg('Another device or the cloud') };
  if (item.status === 'embedded') {
    return { location: 'browser-storage', sourceKey: `blob:${item.identity!.hash}`, sourceLabel: msg('Stored inside the project'),
      keepSource: msg('Stored inside the project; a file copy goes into the media folder and the stored original stays.') };
  }
  if (media.projectPath?.split('/')[0]?.toLowerCase() === PROJECT_FOLDERS.RAW.toLowerCase()) {
    return { location: 'project-folder', sourceKey: `project:${media.projectPath}`, sourceLabel: media.projectPath, projectPath: media.projectPath };
  }
  if (media.sourceRootId && media.sourceRelativePath) {
    if (media.sourceRootId === PROJECT_FOLDER_MEDIA_SOURCE_ROOT_ID) {
      return { location: 'project-folder', sourceKey: `root:${media.sourceRootId}|${media.sourceRelativePath}`, sourceLabel: media.sourceRelativePath, projectPath: media.sourceRelativePath };
    }
    if (!roots.has(media.sourceRootId)) roots.set(media.sourceRootId, await getMediaSourceRootHandle(media.sourceRootId));
    const root = roots.get(media.sourceRootId);
    const label = `${root?.name ?? 'Media folder'}/${media.sourceRelativePath}`;
    const located: Located = { location: 'outside', sourceKey: `root:${media.sourceRootId}|${media.sourceRelativePath}`, sourceLabel: label };
    if (!root) return { ...located, keepSource: msg('Its media folder is not connected in this browser, so it cannot be removed there.') };
    if (await isProjectFolder(root)) return { ...located, keepSource: `It lies in another project's folder ("${root.name}"); it is copied, not moved.` };
    if (await writeDenied(root)) return { ...located, keepSource: `No permission to change the folder "${root.name}"; it is copied.` };
    return located;
  }
  const handle = media.hasFileHandle ? await projectDB.getStoredHandle(`media_${media.id}`).catch(() => null) : null;
  if (handle?.kind === 'file') {
    const inProject = await pathInProject(projectRoot, handle as FileSystemFileHandle);
    if (inProject) {
      return { location: 'project-folder', sourceKey: `handle:${media.id}`, sourceLabel: inProject, projectPath: inProject, ...(media.file?.name ? {} : { fileName: handle.name }) };
    }
    const located: Located = { location: 'outside', sourceKey: `handle:${media.id}`, sourceLabel: media.absolutePath ?? media.filePath ?? handle.name,
      ...(media.file?.name ? {} : { fileName: handle.name }) };
    if (typeof (handle as FileSystemFileHandle & { remove?: unknown }).remove !== 'function' && !(helper && media.absolutePath)) {
      return { ...located, keepSource: msg('This browser cannot delete a single picked file; it is copied.') };
    }
    return located;
  }
  if (media.absolutePath) {
    return { location: 'outside', sourceKey: `path:${media.absolutePath}`, sourceLabel: media.absolutePath,
      ...(helper ? {} : { keepSource: msg('Removing it needs the native helper; it is copied.') }) };
  }
  return { location: 'outside', sourceKey: `file:${media.id}`, sourceLabel: media.filePath ?? fileNameOf(media),
    keepSource: msg('The browser does not know where this file lies, so it cannot remove it; it is copied.') };
}

/** Plan input for every gatherable media item of the scan; `projectRoot` recognises files that already lie in the project folder. */
export async function collectSourceItems(scan: GatherSourceScan, projectRoot: FileSystemDirectoryHandle | null = null): Promise<CollectSourceItem[]> {
  const { files, folders } = useMediaStore.getState();
  const byId = new Map(files.map(file => [file.id, file]));
  const roots = new Map<string, FileSystemDirectoryHandle | null>();
  const helper = NativeHelperClient.isConnected();
  const items: CollectSourceItem[] = [];
  for (const scanned of scan.items) {
    const media = byId.get(scanned.id);
    if (!media) continue;
    const base = { mediaId: media.id, name: media.name, fileName: fileNameOf(media), type: media.type, folderPath: folderPathOf(media, folders),
      bytes: scanned.bytes, identity: scanned.identity };
    if (scanned.status === 'missing') {
      items.push({ ...base, location: 'missing', sourceKey: null, sourceLabel: media.filePath ?? media.name, unavailable: scanned.reason ?? msg('The file is not reachable.') });
      continue;
    }
    items.push({ ...base, ...await locate(media, scanned, roots, helper, projectRoot) });
  }
  return items;
}

/**
 * Keeps each picked file's own handle under its own key before a new run, so the run (and a resumed one)
 * still removes that source after the media's handle was switched to the copy.
 */
export async function rememberSourceHandles(mediaIds: Iterable<string>): Promise<void> {
  for (const id of mediaIds) {
    const handle = await projectDB.getStoredHandle(`media_${id}`).catch(() => null);
    if (handle?.kind === 'file') await projectDB.storeHandle(collectSourceHandleKey(id), handle);
    else await projectDB.deleteHandle(collectSourceHandleKey(id)).catch(() => {});
  }
}

export async function forgetSourceHandles(mediaIds: Iterable<string>): Promise<void> {
  for (const id of mediaIds) await projectDB.deleteHandle(collectSourceHandleKey(id)).catch(() => {});
}
