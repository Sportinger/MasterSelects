// Per-project ids for the browser's folder and file pickers.
//
// Chrome remembers the last folder chosen for each picker `id`, per site origin, in the browser
// profile's settings (FILE_SYSTEM_LAST_PICKED_DIRECTORY). That memory is not site storage, so it
// survives when the browser evicts IndexedDB under disk pressure and every stored folder handle is
// gone. A page can never open a folder by path, but a picker with the project's own id opens right at
// that project's folder again: the user only presses "Select".
//
// Start folder precedence (WICG File System Access, "determine the directory the picker will start
// in", and Chromium's FileSystemAccessManagerImpl::ResolveDefaultDirectory):
//   1. a `startIn` handle always wins, also over a remembered `id`;
//   2. then the folder last picked with this `id`;
//   3. then a well-known `startIn` ('documents', ...);
//   4. then the folder last picked without an id.
// Chrome keeps at most 32 custom ids per origin and drops the least recently picked one beyond that.
//
// Ids allow at most 32 characters of [A-Za-z0-9_-]; identities are hashed into that space.

const PICKER_ID_PATTERN = /^[A-Za-z0-9_-]{1,32}$/;
const USED_PICKER_IDS_KEY = 'ms-picker-ids-used';
/** Chrome forgets ids beyond 32 per origin; a few more here cost nothing. */
const MAX_REMEMBERED_PICKER_IDS = 64;

/** Open existing: the project is unknown until its folder is picked, so one shared id remembers where projects were opened. */
export const PROJECT_OPEN_PICKER_ID = 'ms-project-open';
/** Media pickers outside any project (no repository open). */
export const MEDIA_FALLBACK_PICKER_ID = 'ms-media-reconnect';

export type ProjectPickerKind = 'project' | 'media';

/** 53-bit string hash (cyrb53): stable across sessions and browsers, no crypto API needed. */
function hashIdentity(text: string): string {
  let h1 = 0xdeadbeef;
  let h2 = 0x41c6ce57;
  for (let index = 0; index < text.length; index += 1) {
    const code = text.charCodeAt(index);
    h1 = Math.imul(h1 ^ code, 2654435761);
    h2 = Math.imul(h2 ^ code, 1597334677);
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return (4294967296 * (2097151 & h2) + (h1 >>> 0)).toString(36);
}

export function isValidPickerId(id: string): boolean {
  return PICKER_ID_PATTERN.test(id);
}

/**
 * The picker id of one project: `project` for its own folder, `media` for relinking its media.
 * Separate ids, so relinking a media folder never moves where the project folder picker opens.
 */
export function projectPickerId(kind: ProjectPickerKind, identity: string): string {
  return `ms-${kind === 'project' ? 'p' : 'm'}-${hashIdentity(`${kind}:${identity.trim()}`)}`;
}

/** A new project (or Save As copy) gets its folder id before its repository exists: the parent folder is picked first. */
export function newProjectFolderPickerId(): string {
  const seed = typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
    ? crypto.randomUUID()
    : `${Date.now()}-${Math.random().toString(36).slice(2)}`;
  return projectPickerId('project', seed);
}

/**
 * Media relinks of the open project. The lineage is shared by Save As copies, which link the same
 * media; without a repository the old shared id is the only memory there is.
 */
export function projectMediaPickerId(descriptor: { lineageId?: string; repositoryId?: string } | null | undefined): string {
  const identity = descriptor?.lineageId || descriptor?.repositoryId;
  return identity ? projectPickerId('media', identity) : MEDIA_FALLBACK_PICKER_ID;
}

function storage(): Storage | null {
  try { return typeof window === 'undefined' ? null : window.localStorage; } catch { return null; }
}

function readUsedPickerIds(): string[] {
  try {
    const parsed = JSON.parse(storage()?.getItem(USED_PICKER_IDS_KEY) ?? '[]') as unknown;
    return Array.isArray(parsed) ? parsed.filter((id): id is string => typeof id === 'string') : [];
  } catch {
    return [];
  }
}

/** Whether a pick with this id finished in this browser, so Chrome has (most likely) a folder for it. */
export function wasPickerIdUsed(id: string): boolean {
  return readUsedPickerIds().includes(id);
}

export function rememberPickerIdUsed(id: string | undefined): void {
  if (!id || !isValidPickerId(id)) return;
  const ids = [id, ...readUsedPickerIds().filter((known) => known !== id)].slice(0, MAX_REMEMBERED_PICKER_IDS);
  try { storage()?.setItem(USED_PICKER_IDS_KEY, JSON.stringify(ids)); } catch { /* Only a start-folder hint. */ }
}

export interface MediaPickerStart {
  id: string;
  startIn?: FileSystemHandle;
}

/**
 * Where a media picker of a project opens. A remembered folder (or file) handle is exact and wins.
 * Without one, the project's media id reopens where its media were last chosen; a project that never
 * used that id starts in its own project folder instead of whatever folder another project chose last.
 * A `startIn` handle would override the id's memory, so the project folder is only passed while the
 * id is still unused.
 */
export function mediaPickerStart(options: {
  id: string;
  remembered?: FileSystemHandle | null;
  projectFolder?: FileSystemDirectoryHandle | null;
}): MediaPickerStart {
  if (options.remembered) return { id: options.id, startIn: options.remembered };
  if (options.projectFolder && !wasPickerIdUsed(options.id)) return { id: options.id, startIn: options.projectFolder };
  return { id: options.id };
}

export interface SavedFolderHint {
  /** Saved path of one missing media file inside its source folder. */
  path: string;
  /** Name of the source folder it was linked from. */
  folderName: string;
}

/** The first missing media with a saved location names the folder to pick, from saved data only. */
export function savedFolderHint(
  media: readonly { sourceRootId?: string; sourceRelativePath?: string }[],
  roots: readonly { id: string; name: string }[],
): SavedFolderHint | null {
  const names = new Map(roots.map((root) => [root.id, root.name.trim()]));
  for (const file of media) {
    const folderName = file.sourceRootId ? names.get(file.sourceRootId) : undefined;
    const path = file.sourceRelativePath?.replace(/\\/g, '/').split('/').filter(Boolean).join('/');
    if (folderName && path) return { path, folderName };
  }
  return null;
}
