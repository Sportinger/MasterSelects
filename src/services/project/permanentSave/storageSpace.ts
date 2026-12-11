import { Logger } from '../../logger';
import { RepositoryError } from '../repository/contracts';
import { formatNumber, t } from '../../../i18n';

const log = Logger.create('StorageSpace');

/** Below this much free browser storage a browser-local project is warned before a save fails. */
export const LOW_STORAGE_BYTES = 1024 ** 3;

/** What the browser still lets this site store, from `navigator.storage.estimate()`; null when it cannot say. */
export async function readFreeStorage(): Promise<number | null> {
  if (typeof navigator === 'undefined' || typeof navigator.storage?.estimate !== 'function') return null;
  try {
    const { quota, usage } = await navigator.storage.estimate();
    return typeof quota === 'number' && typeof usage === 'number' ? Math.max(0, quota - usage) : null;
  } catch { return null; }
}

/** A write failed because the browser's storage or the disk under it is full (QuotaExceededError). */
export function isStorageFullError(error: unknown): boolean {
  if (error instanceof RepositoryError) return error.code === 'quota';
  return typeof error === 'object' && error !== null && (error as { name?: unknown }).name === 'QuotaExceededError';
}

const megabytes = (bytes: number): string => bytes >= 1024 ** 3
  ? `${formatNumber(bytes / 1024 ** 3, { minimumFractionDigits: 1, maximumFractionDigits: 1 })} GB`
  : `${formatNumber(Math.max(0, Math.round(bytes / 1024 ** 2)))} MB`;

/** The toolbar text for a save that failed for lack of space, by where the project lives. */
export function describeStorageFull(location: 'opfs' | 'fsa' | 'native' | string): string {
  return location === 'opfs'
    ? t('Browser storage is full, so your latest changes are not saved. They are still in this tab. Free space on this computer\'s disk or delete projects you no longer need from this browser, then click to save again. Save As puts the project into a folder instead.')
    : t('The disk of the project folder is full, so your latest changes are not saved. They are still in this tab. Free space on that disk, then click to save again, or use Save As to put the project on another disk.');
}

let warnedAt: number | null = null;
/** The warning shown before a browser-local save fails, or null while there is room. Logged once per low level. */
export function describeLowStorage(free: number | null): string | null {
  if (free === null || free >= LOW_STORAGE_BYTES) { warnedAt = null; return null; }
  if (warnedAt === null || free < warnedAt / 2) { warnedAt = free; log.warn('Browser storage is nearly full', { freeBytes: free }); }
  return t('Browser storage is almost full: about {size} left. Saving fails once it is used up. Free space on this computer\'s disk or delete projects you no longer need from this browser, or use Save As to put this project into a folder.', { size: megabytes(free) });
}
