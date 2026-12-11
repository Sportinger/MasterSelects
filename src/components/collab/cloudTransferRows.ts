import type { CloudFileUpload } from '../../services/collab/media/cloudUploadFiles';
import type { CloudUploadSummary } from '../../services/collab/media/cloudUploadSummary';
import { formatBytes } from './formatBytes';
import { t } from '../../i18n';

// What the cloud transfers window shows per file and in its folded line.

/** The window opens large once, then folds itself to its line after this long. */
export const FOLD_AFTER_MS = 4000;
/** From this many files on, those already in the cloud are one line. */
export const SUMMARIZE_FROM = 7;

/** The stage of one file, said in a few words. */
export const stageText = (file: CloudFileUpload): string => {
  const sizes = { done: formatBytes(file.done), total: formatBytes(file.total), left: file.left ?? '' };
  const original = file.left ? t('Original {done} of {total}, {left} left', sizes) : t('Original {done} of {total}', sizes);
  if (file.problem && file.stage === 'skipped') return file.access ? t('Not readable on this device') : t('Did not go up');
  if (file.problem) return file.stage === 'original' ? t('{original}. Preview could not be made', { original }) : t('Preview could not be made');
  switch (file.stage) {
    case 'previews':
      return file.total ? t('Previews {done} of {total}', { done: file.done, total: file.total }) : file.note ?? t('No preview needed');
    case 'original':
      return original;
    case 'done':
      return file.note ?? t('In the cloud');
    case 'skipped':
      return file.note ?? t('Stays on the devices');
    default:
      return t('Waiting');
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
    return t('Uploading {done} of {count} · {percent} %', { done: summary.filesDone, count: summary.files, percent: summary.percent });
  return summary.line || t('Cloud transfers');
}
