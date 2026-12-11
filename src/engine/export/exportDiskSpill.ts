// A long export does not fit into one browser buffer: with an in-memory target the muxer keeps the
// whole file in memory and gives up at 4 GB, after the person waited for the full encode (production
// 3.3.0: three runs of about 30 minutes each ended in "ArrayBuffer exceeded maximum size").
//
// From EXPORT_DISK_MIN_BYTES on the file is written to the origin private file system while it is
// encoded and handed over as a file-backed Blob, so neither the encoded data nor the finished file has
// to fit into memory. Smaller exports keep the in-memory path and its fast-start layout.

import type { StreamTargetChunk } from 'mediabunny';
import { Logger } from '../../services/logger';
import { openPersistentBrowserRoot } from '../../services/project/core/browserStorageRoot';
import { getExportFileTarget, markDirectSpill } from './exportFileTarget';
import { t } from '../../i18n';

const log = Logger.create('ExportDiskSpill');

/** Listed in INTERNAL_STORAGE_FOLDERS so the project chooser never shows it. */
export const EXPORT_SPILL_FOLDER = 'export-spill';
export const EXPORT_DISK_MIN_BYTES = 1024 ** 3;
/** Above this size the in-memory target cannot finish at all. */
export const EXPORT_MEMORY_MAX_BYTES = 4 * 1024 ** 3;
/** Real sizes stay below the target bitrate often enough that a slightly short disk must not block an export. */
const QUOTA_ESTIMATE_MARGIN = 0.8;
/** The browser reads the file while saving it, so a finished export must outlive its download. */
const STALE_SPILL_MS = 60 * 60 * 1000;

const DEFAULT_AUDIO_BITRATE = 192_000;

/**
 * The disk filled up during the export. A private window cannot be told apart beforehand: Chrome's
 * storage estimate says 10 GB while it allows about 1 GB. An export that fits into memory starts
 * over there (FrameExporter), so this path never takes away what the in-memory target could do.
 */
export class ExportDiskFullError extends Error {
  constructor(writtenBytes: number, options?: ErrorOptions) {
    super(t('The browser ran out of storage after writing {size} of this export. A private window allows far less than a normal one. Use a normal window, lower the bitrate, export a shorter range or free some disk space, then export again.', { size: formatGb(writtenBytes) }), options);
    this.name = 'ExportDiskFullError';
  }
}

type SpillDirectory = FileSystemDirectoryHandle & { values(): AsyncIterable<FileSystemHandle> };

export interface ExportDiskSpill {
  readonly writable: WritableStream<StreamTargetChunk>;
  /** Closes the file and returns it as a Blob; the data stays on disk until the next export or app start. */
  finish(type: string): Promise<Blob>;
  discard(): Promise<void>;
}

export interface ExportSizeSettings {
  bitrate: number;
  audioBitrate?: number;
  includeAudio?: boolean;
  startTime: number;
  endTime: number;
}

const formatGb = (bytes: number): string => `${(bytes / 1024 ** 3).toFixed(1)} GB`;

export function estimateExportBytes(settings: ExportSizeSettings): number {
  const seconds = Math.max(0, settings.endTime - settings.startTime);
  const audio = settings.includeAudio ? settings.audioBitrate ?? DEFAULT_AUDIO_BITRATE : 0;
  return ((settings.bitrate + audio) / 8) * seconds;
}

/** Development override so a journey can exercise this path without encoding gigabytes. */
function diskMinBytes(): number {
  if (import.meta.env.DEV) {
    try {
      const override = Number(localStorage.getItem('ms.export.diskMinBytes'));
      if (override > 0) return override;
    } catch { /* Storage unavailable: use the normal threshold. */ }
  }
  return EXPORT_DISK_MIN_BYTES;
}

const finishedThisTab = new Set<string>();

async function removeOldSpills(folder: SpillDirectory, now: number, keep?: string): Promise<void> {
  for await (const entry of folder.values()) {
    if (entry.kind !== 'file' || entry.name === keep) continue;
    try {
      const file = await (entry as FileSystemFileHandle).getFile();
      if (!finishedThisTab.has(entry.name) && now - file.lastModified < STALE_SPILL_MS) continue;
      await folder.removeEntry(entry.name);
      finishedThisTab.delete(entry.name);
    } catch (error) {
      // Another tab may still be writing this file.
      log.debug('Could not remove an earlier export file', { name: entry.name, error });
    }
  }
}

/** Frees the disk space of earlier exports; runs at app start and before every disk export. */
export async function pruneExportSpills(now = Date.now()): Promise<void> {
  try {
    const root = await navigator.storage.getDirectory();
    const folder = await root.getDirectoryHandle(EXPORT_SPILL_FOLDER);
    await removeOldSpills(folder as SpillDirectory, now);
  } catch {
    // No folder yet, or a browser that refuses this storage: nothing to free.
  }
}

/** Free browser storage when the export will not fit, null when it fits or the browser does not say. */
async function missingStorageSpace(estimatedBytes: number): Promise<number | null> {
  if (typeof navigator.storage?.estimate !== 'function') return null;
  const { quota, usage } = await navigator.storage.estimate();
  if (quota === undefined) return null;
  const free = quota - (usage ?? 0);
  return estimatedBytes * QUOTA_ESTIMATE_MARGIN <= free ? null : free;
}

class ExportStorageRefusal extends Error {}

export interface ExportStorageShortfall {
  estimatedBytes: number;
  /** Browser storage this origin may still use; Chrome grants only part of the free disk space. */
  freeBytes: number;
  /** Highest video bitrate (bps, 0.5 Mbps steps) that fits; 0 when not even 1 Mbps fits. */
  maxVideoBitrate: number;
}

export function maxFittingVideoBitrate(settings: ExportSizeSettings, freeBytes: number): number {
  const seconds = Math.max(0, settings.endTime - settings.startTime);
  if (seconds === 0) return 0;
  const audio = settings.includeAudio ? settings.audioBitrate ?? DEFAULT_AUDIO_BITRATE : 0;
  const total = (freeBytes / QUOTA_ESTIMATE_MARGIN) * 8 / seconds;
  return Math.max(0, Math.floor((total - audio) / 500_000) * 500_000);
}

/**
 * Checks before an export starts whether it fits into browser storage, so the panel can say so next to the
 * Export button instead of failing after the click with a console-only error (2026-11-17). Exports that
 * still fit into memory never need the disk and return null.
 */
export async function checkExportStorage(settings: ExportSizeSettings): Promise<ExportStorageShortfall | null> {
  const estimatedBytes = estimateExportBytes(settings);
  if (estimatedBytes < Math.max(diskMinBytes(), EXPORT_MEMORY_MAX_BYTES)) return null;
  const freeBytes = await missingStorageSpace(estimatedBytes).catch(() => null);
  if (freeBytes === null) return null;
  return { estimatedBytes, freeBytes, maxVideoBitrate: maxFittingVideoBitrate(settings, freeBytes) };
}

export function describeExportStorageShortfall(shortfall: ExportStorageShortfall): string {
  const params = { needed: formatGb(shortfall.estimatedBytes), free: formatGb(shortfall.freeBytes), bitrate: shortfall.maxVideoBitrate / 1_000_000 };
  return shortfall.maxVideoBitrate >= 1_000_000
    ? t('Not enough disk space for this export: it needs about {needed}, but the browser may only use {free} more on this disk. Set the video bitrate to {bitrate} Mbps or less, export a shorter range or free disk space (the browser grants only part of the free space).', params)
    : t('Not enough disk space for this export: it needs about {needed}, but the browser may only use {free} more on this disk. Export a shorter range or free disk space (the browser grants only part of the free space).', params);
}

async function openSpillFile(estimatedBytes: number): Promise<ExportDiskSpill | null> {
  const root = await openPersistentBrowserRoot();
  const folder = await root.getDirectoryHandle(EXPORT_SPILL_FOLDER, { create: true }) as SpillDirectory;
  const name = `export-${Date.now()}-${Math.random().toString(36).slice(2, 10)}.tmp`;
  await removeOldSpills(folder, Date.now(), name);
  const free = await missingStorageSpace(estimatedBytes);
  if (free !== null) {
    if (estimatedBytes >= EXPORT_MEMORY_MAX_BYTES) {
      throw new ExportStorageRefusal(t('Not enough disk space for this export: it needs about {needed}, but the browser may only use {free} more on this disk. Lower the bitrate, export a shorter range or free disk space, then export again.',
      { needed: formatGb(estimatedBytes), free: formatGb(free) }));
    }
    log.warn(`Only ${formatGb(free)} of browser storage is free; keeping this export in memory`);
    return null;
  }

  const handle = await folder.getFileHandle(name, { create: true });
  if (typeof handle.createWritable !== 'function') {
    // Safari before 26 has OPFS without writable streams.
    await folder.removeEntry(name).catch(() => undefined);
    log.warn('This browser cannot stream a file into its private storage');
    return null;
  }
  return spillIntoFile(handle, () => folder.removeEntry(name), () => finishedThisTab.add(name));
}

/** Streams the export into a file handle: the OPFS spill file or a file the person picked on disk. */
export async function spillIntoFile(
  handle: FileSystemFileHandle,
  removeFile: () => Promise<void>,
  onFinished?: () => void,
): Promise<ExportDiskSpill> {
  const file = await handle.createWritable();
  let written = 0;
  let closed = false;
  let finished = false;
  const remove = () => removeFile().catch((error: unknown) => {
    log.debug('Could not remove the export file', { name: handle.name, error });
  });

  const writable = new WritableStream<StreamTargetChunk>({
    async write(chunk) {
      try {
        await file.write({ type: 'write', position: chunk.position, data: chunk.data });
      } catch (error) {
        if ((error as { name?: unknown } | null)?.name === 'QuotaExceededError') throw new ExportDiskFullError(written, { cause: error });
        throw error;
      }
      written = Math.max(written, chunk.position + chunk.data.byteLength);
    },
    async close() {
      closed = true;
      await file.close();
    },
  });

  return {
    writable,
    async finish(type) {
      if (!closed) {
        closed = true;
        await file.close();
      }
      finished = true;
      onFinished?.();
      // A Blob around the file references it on disk; nothing is read into memory here.
      return new Blob([await handle.getFile()], { type });
    },
    async discard() {
      if (finished) return;
      if (!closed) {
        closed = true;
        await file.abort().catch(() => undefined);
      }
      await remove();
    },
  };
}

/**
 * Chooses where the export file is written. Null keeps the in-memory target. A file too large for
 * memory and without usable disk storage stops here, before the encode, not when it would finish.
 */
export async function openExportDiskSpill(estimatedBytes: number): Promise<ExportDiskSpill | null> {
  const picked = getExportFileTarget();
  if (picked) {
    log.info(`Export of about ${formatGb(estimatedBytes)} is written straight to the chosen file ${picked.name}`);
    // A failed or cancelled export only drops its unfinished write: the picked file may be one the
    // person already had (an earlier export of the same name) and must not be deleted (2026-11-17).
    return markDirectSpill(await spillIntoFile(picked, async () => undefined));
  }
  if (estimatedBytes < diskMinBytes()) return null;
  let spill: ExportDiskSpill | null = null;
  try {
    spill = await openSpillFile(estimatedBytes);
  } catch (error) {
    if (error instanceof ExportStorageRefusal) throw error;
    log.warn('Export cannot be written to browser storage; keeping it in memory', error);
  }
  if (spill) {
    log.info(`Export of about ${formatGb(estimatedBytes)} is written to browser storage while it encodes`);
    return spill;
  }
  if (estimatedBytes >= EXPORT_MEMORY_MAX_BYTES) {
    throw new Error(t('This export would be about {size}. This browser window cannot write it to disk and cannot keep more than 4 GB in memory. Use a current Chrome or Edge in a regular window, lower the bitrate or export a shorter range.',
    { size: formatGb(estimatedBytes) }));
  }
  return null;
}
