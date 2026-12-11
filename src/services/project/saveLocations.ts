// Where the open project is saved, as the toolbar shows it: a folder on this device, this browser, the cloud.
// Only what the code really knows. The browser gives a picked folder's name, never its full path; the native
// helper knows the real path. Nothing here saves or changes anything.

import type { RepositoryLocation } from './repository/storageWorkerProtocol';
import type { MetadataPage, RevisionMetadata } from './repository/contracts';
import type { RepositorySession } from './repository/RepositorySession';
import { findProjectParent } from './core/projectParents';
import { Logger } from '../logger';
import { getLanguage, t } from '../../i18n';

const log = Logger.create('SaveLocations');

/** At most this many folder levels are shown: the project folder and up to two above it. */
export const MAX_PATH_LEVELS = 3;

export type SaveLocationKind = 'folder' | 'browser' | 'cloud';

export interface ProjectPlace {
  /** Where the project's own files are: a folder (picked or through the native helper) or this browser. */
  kind: 'folder' | 'browser';
  /** Known folder levels, outermost first, the project folder last; at most MAX_PATH_LEVELS. Empty in the browser. */
  segments: string[];
  /** How the levels are known, for the tooltip and the docs. */
  source: 'native-path' | 'entered-path' | 'folder-file' | 'helper-path' | 'picked-folder' | 'picked-folder-in-parent' | 'browser' | 'browser-temporary' | 'browser-recovery';
  /** The remembered parent folder the levels come from (its key in the browser database), so it can be forgotten. */
  parentKey?: string;
  /** The whole path where one is known (native, entered by the user, or from the helper), for the title and Copy path. */
  fullPath?: string;
}

/** The levels above a picked project folder, from a remembered parent folder that contains it. */
export interface ParentLevels {
  segments: string[];
  key: string;
}

/** Splits a native path ("/home/me/Videos/Show" or "C:\\Videos\\Show") into its last levels. */
export function lastPathSegments(path: string, levels = MAX_PATH_LEVELS): string[] {
  return path.split(/[\\/]+/).filter((part) => part && !/^[A-Za-z]:$/.test(part)).slice(-levels);
}

/**
 * The place of a repository location. `parentSegments`: the levels from the remembered projects folder down to
 * the project folder, when that folder really contains the project (FileSystemDirectoryHandle.resolve).
 */
export function projectPlaceOf(
  location: RepositoryLocation,
  options: {
    parent?: ParentLevels | null; enteredPath?: string | null; filePath?: string | null; helperPath?: string | null; temporary?: boolean;
  } = {},
): ProjectPlace {
  if (location.kind === 'native') {
    return { kind: 'folder', segments: lastPathSegments(location.path), source: 'native-path', fullPath: location.path };
  }
  if (location.kind === 'fsa') {
    // Which source wins: the path entered in this browser, the one recorded in the folder (projectPathFile.ts), the
    // helper's, then a parent folder's levels, then the name.
    if (options.enteredPath) {
      return { kind: 'folder', segments: lastPathSegments(options.enteredPath), source: 'entered-path', fullPath: options.enteredPath };
    }
    if (options.filePath) {
      return { kind: 'folder', segments: lastPathSegments(options.filePath), source: 'folder-file', fullPath: options.filePath };
    }
    if (options.helperPath) {
      return { kind: 'folder', segments: lastPathSegments(options.helperPath), source: 'helper-path', fullPath: options.helperPath };
    }
    const parent = options.parent && options.parent.segments.length > 1 ? options.parent : null;
    return parent
      ? { kind: 'folder', segments: parent.segments.slice(-MAX_PATH_LEVELS), source: 'picked-folder-in-parent', parentKey: parent.key }
      : { kind: 'folder', segments: [location.handle.name], source: 'picked-folder' };
  }
  if (location.path.startsWith('repository-scratch/')) return { kind: 'browser', segments: [], source: 'browser-recovery' };
  return { kind: 'browser', segments: [], source: options.temporary ? 'browser-temporary' : 'browser' };
}

/**
 * The remembered parent folder that names the most levels above the project folder, only when the browser confirms
 * that the project folder lies inside it. Null when there is no such folder or the browser cannot tell.
 */
export async function readParentSegments(project: FileSystemDirectoryHandle): Promise<ParentLevels | null> {
  try {
    const match = await findProjectParent(project);
    return match ? { segments: [match.handle.name, ...match.inside], key: match.key } : null;
  } catch (error) {
    log.debug('Could not tell whether a remembered parent folder holds the open project', error);
    return null;
  }
}

/** Whether the path of the open project can be entered: a picked folder whose full path is not known otherwise. */
export function canAddPath(place: ProjectPlace | null): boolean {
  return place?.kind === 'folder' && (place.source === 'picked-folder' || place.source === 'picked-folder-in-parent');
}

/** Whether "Choose parent folder" can name more levels: a picked folder with fewer than MAX_PATH_LEVELS known. */
export function canChooseParent(place: ProjectPlace | null): boolean {
  const picker = typeof (globalThis as { showDirectoryPicker?: unknown }).showDirectoryPicker === 'function';
  const real = !!place?.fullPath;
  return picker && place?.kind === 'folder' && !real && place.segments.length < MAX_PATH_LEVELS;
}

/** When the newest saved version of the project was written, from its history; null when it cannot be read. */
export async function readLastSavedAt(session: RepositorySession, signal?: AbortSignal): Promise<number | null> {
  try {
    const page = await session.client.request<MetadataPage<RevisionMetadata>>({
      type: 'query',
      options: { direction: 'desc', limit: 1 },
    }, signal);
    const createdAt = page.items[0]?.createdAt;
    return typeof createdAt === 'number' && createdAt > 0 ? createdAt : null;
  } catch (error) {
    if (signal?.aborted) return null;
    log.warn('Could not read when the project was last saved', error);
    return null;
  }
}

/** "just now", "5 min ago", "2 h ago", or the date for older saves. */
export function formatSavedAgo(at: number, now = Date.now()): string {
  const seconds = Math.max(0, Math.round((now - at) / 1000));
  if (seconds < 45) return t('just now');
  const minutes = Math.round(seconds / 60);
  if (minutes < 60) return t('{minutes} min ago', { minutes });
  const hours = Math.round(minutes / 60);
  if (hours < 24) return t('{hours} h ago', { hours });
  return new Intl.DateTimeFormat(getLanguage(), { day: 'numeric', month: 'short', year: 'numeric' }).format(new Date(at));
}

/** Shortens a long name in the middle, so its start and end stay readable. */
export function middleEllipsis(text: string, max: number): string {
  if (text.length <= max) return text;
  const keep = Math.max(2, max - 1);
  const head = Math.ceil(keep / 2);
  return `${text.slice(0, head)}…${text.slice(text.length - (keep - head))}`;
}
