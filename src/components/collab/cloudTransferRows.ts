import type { CloudFileUpload } from '../../services/collab/media/cloudUploadFiles';
import type { CloudUploadSummary } from '../../services/collab/media/cloudUploadSummary';
import { formatBytes } from './formatBytes';

// What the cloud transfers window shows per file and in its folded line.

/** The window opens large once, then folds itself to its line after this long. */
export const FOLD_AFTER_MS = 4000;
/** From this many files on, those already in the cloud are one line. */
export const SUMMARIZE_FROM = 7;

/** The stage of one file, said in a few words. */
export const stageText = (file: CloudFileUpload): string => {
  const original = `Original ${formatBytes(file.done)} of ${formatBytes(file.total)}${file.left ? `, ${file.left} left` : ''}`;
  if (file.problem && file.stage === 'skipped') return file.access ? 'Not readable on this device' : 'Did not go up';
  if (file.problem) return file.stage === 'original' ? `${original}. Preview could not be made` : 'Preview could not be made';
  switch (file.stage) {
    case 'previews':
      return file.total ? `Previews ${file.done} of ${file.total}` : file.note ?? 'No preview needed';
    case 'original':
      return original;
    case 'done':
      return file.note ?? 'In the cloud';
    case 'skipped':
      return file.note ?? 'Stays on the devices';
    default:
      return 'Waiting';
  }
};
const ORDER: Record<CloudFileUpload['stage'], number> = { original: 0, previews: 0, waiting: 1, skipped: 2, done: 3 };
const rank = (file: CloudFileUpload): number => (file.problem ? -1 : ORDER[file.stage]);

/**
 * The rows of the window: files with a problem first, then the running ones, waiting, staying on the devices, and
 * those in the cloud; from `SUMMARIZE_FROM` files on, the ones in the cloud are counted in one line.
 */
export function transferRows(files: CloudFileUpload[]): { listed: CloudFileUpload[]; inCloud: number } {
  const sorted = files.toSorted((a, b) => rank(a) - rank(b));
  const inCloud = sorted.filter(file => rank(file) === ORDER.done).length;
  if (sorted.length < SUMMARIZE_FROM || inCloud < 2) return { listed: sorted, inCloud: 0 };
  return { listed: sorted.filter(file => rank(file) !== ORDER.done), inCloud };
}

/** The folded line: how far the pass is, e.g. "Uploading 3 of 20 · 41 %". */
export function foldedLine(summary: CloudUploadSummary): string {
  if ((summary.state === 'uploading' || summary.state === 'waiting') && summary.percent !== null)
    return `Uploading ${summary.filesDone} of ${summary.files} · ${summary.percent} %`;
  return summary.line || 'Cloud transfers';
}
