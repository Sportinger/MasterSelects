// Chrome grants a site only part of the free disk (about 10 GB here, also with 65 GB free and after a
// restart), so a long 4K export cannot be buffered in browser storage. When it does not fit, the export
// panel asks for a file on disk at the Export click and the encoder streams straight into it
// (2026-11-17). The picked file is the finished export; nothing is downloaded afterwards.

import type { ExportDiskSpill } from './exportDiskSpill';

let target: FileSystemFileHandle | null = null;
const directBlobs = new WeakSet<Blob>();

/** Used by every attempt of the next export until clearExportFileTarget; retries rewrite the same file. */
export function setExportFileTarget(handle: FileSystemFileHandle | null): void {
  target = handle;
}

export function getExportFileTarget(): FileSystemFileHandle | null {
  return target;
}

export function clearExportFileTarget(): void {
  target = null;
}

/** True when the export already sits in the picked file, so it must not be downloaded again. */
export function isExportSavedToFile(blob: Blob): boolean {
  return directBlobs.has(blob);
}

export function markDirectSpill(spill: ExportDiskSpill): ExportDiskSpill {
  return {
    ...spill,
    async finish(type) {
      const blob = await spill.finish(type);
      directBlobs.add(blob);
      return blob;
    },
  };
}

type SaveFilePicker = (options: {
  suggestedName?: string;
  types?: Array<{ description: string; accept: Record<string, string[]> }>;
}) => Promise<FileSystemFileHandle>;

export function canPickExportFile(): boolean {
  return typeof (window as Window & { showSaveFilePicker?: SaveFilePicker }).showSaveFilePicker === 'function';
}

const MIME: Record<string, string> = { mp4: 'video/mp4', webm: 'video/webm', mov: 'video/quicktime', mkv: 'video/x-matroska' };

/** Asks where to save; null when the person cancels. Must run inside the Export click. */
export async function pickExportFile(filename: string, extension: string): Promise<FileSystemFileHandle | null> {
  const picker = (window as Window & { showSaveFilePicker?: SaveFilePicker }).showSaveFilePicker;
  if (!picker) return null;
  try {
    return await picker({
      suggestedName: `${filename || 'export'}.${extension}`,
      types: [{ description: `.${extension} video`, accept: { [MIME[extension] ?? 'video/mp4']: [`.${extension}`] } }],
    });
  } catch (error) {
    if ((error as { name?: string } | null)?.name === 'AbortError') return null;
    throw error;
  }
}
