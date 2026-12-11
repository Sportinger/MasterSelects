import { readCloudUpload, useCloudUpload, type CloudUploadStatus } from './cloudUpload';
import { useDownloadPause } from './downloadPause';
import { readCloudUploadFiles, useCloudUploadFiles, type CloudFileUpload } from './cloudUploadFiles';
import { t, plural, formatNumber } from '../../../i18n';

/**
 * Media of the open project going into the cloud from this device, in one small readable state: the toolbar line,
 * the transfers window and the "Saved" window read it, none of them rebuilds it.
 */
export interface CloudUploadSummary {
  state: 'off' | 'uploading' | 'waiting' | 'paused' | 'done' | 'refused' | 'failed';
  /** Files of this device in the cloud project, and how many of them are completely up. */
  files: number;
  filesDone: number;
  /** The short line, e.g. "Uploading to cloud: 3 of 12 files", "In the cloud"; empty while off. */
  line: string;
  /** Why it waits, or the sentence of a refusal or failure. */
  why: string | null;
  /** Last time something reached the cloud from this device (ms). */
  updatedAt: number | null;
  /** Bytes of the originals going up, where known. */
  bytesDone: number | null;
  bytesTotal: number | null;
  /** How far this pass is, 0–100: by the bytes of the originals where known, else by files. Null while off. */
  percent: number | null;
  /** Files with a problem of their own (a preview that could not be made); the others went on. */
  problems: number;
  /** Where the project keeps originals: how many of its files have theirs in the cloud, e.g. "57 of 139 originals in the cloud". */
  originalsLine: string | null;
}

export function summarizeCloudUpload(
  status: CloudUploadStatus,
  paused: boolean,
  list: CloudFileUpload[],
  updatedAt: number | null,
  originalsKept = false,
): CloudUploadSummary {
  const counted = list.filter(file => file.stage !== 'skipped');
  const files = counted.length, filesDone = counted.filter(file => file.stage === 'done').length;
  const originals = list.filter(file => file.original);
  const bytes = originals.length
    ? { bytesDone: originals.reduce((sum, file) => sum + file.done, 0), bytesTotal: originals.reduce((sum, file) => sum + file.total, 0) }
    : { bytesDone: null, bytesTotal: null };
  const problems = list.filter(file => file.problem).length;
  const partly = counted.reduce((sum, file) => sum + (file.stage === 'done' ? 1 : file.total > 0 ? Math.min(1, file.done / file.total) : 0), 0);
  const share = bytes.bytesTotal ? bytes.bytesDone! / bytes.bytesTotal : files ? partly / files : 1;
  const up = originals.filter(file => file.stage === 'done').length;
  const originalsLine = originalsKept && list.length
    ? plural(list.length, '{up} of {count} originals in the cloud', '{up} of {count} originals in the cloud', { up: formatNumber(up) })
    : null;
  const base = { files, filesDone, updatedAt, ...bytes, percent: Math.max(0, Math.min(100, Math.floor(share * 100))), problems, originalsLine };
  const counting = plural(files, 'Uploading to cloud: {done} of {count} file', 'Uploading to cloud: {done} of {count} files', {
    done: formatNumber(filesDone),
  });
  const first = list.find(file => file.problem)?.problem ?? '';
  const troubles = !problems
    ? null
    : problems > 1
      ? plural(problems - 1, '{problem} {count} more files have a problem.', '{problem} {count} more files have a problem.', { problem: first })
      : first;
  if (status.state === 'off') return { ...base, percent: null, state: 'off', line: '', why: null };
  if (paused) return { ...base, state: 'paused', line: t('Cloud upload paused'), why: t('Stopped on this device. Continue in the transfers window.') };
  switch (status.state) {
    case 'refused':
      return { ...base, state: 'refused', line: t('Cloud upload refused'), why: status.message };
    case 'failed':
      return { ...base, state: 'failed', line: t('Cloud upload failed'), why: status.message };
    case 'done': {
      const said = [troubles, ...status.skipped].filter(Boolean).join(' ');
      return { ...base, percent: 100, state: 'done', line: problems ? plural(problems, 'In the cloud, {count} with a problem', 'In the cloud, {count} with a problem') : t('In the cloud'), why: said || null };
    }
    case 'waiting':
      return { ...base, state: 'waiting', line: counting, why: status.why };
    default:
      return { ...base, state: 'uploading', line: counting, why: troubles ?? status.slower ?? null };
  }
}

/** The summary now, outside React. */
export function readCloudUploadSummary(): CloudUploadSummary {
  const { files, updatedAt, originalsKept } = readCloudUploadFiles(), { status, paused } = readCloudUpload();
  return summarizeCloudUpload(status, paused, files, updatedAt, originalsKept);
}
/** The summary in a component; renders again only when it changes. */
export function useCloudUploadSummary(): CloudUploadSummary {
  const current = useCloudUpload(state => state.status), stopped = useCloudUpload(state => state.paused);
  const files = useCloudUploadFiles(state => state.files), updatedAt = useCloudUploadFiles(state => state.updatedAt);
  const originalsKept = useCloudUploadFiles(state => state.originalsKept);
  return summarizeCloudUpload(current, stopped, files, updatedAt, originalsKept);
}
/** Whether the window shows now: open and something to say. It stays while the person works; it only folds itself. */
export function useCloudTransfersShown(): boolean {
  const summary = useCloudUploadSummary(), open = useCloudUploadFiles(state => state.open);
  const held = useDownloadPause(state => Object.keys(state.held).length > 0);
  // Copies held by the pause stay visible: the transfers of shared media end while nothing moves.
  if (held) return true;
  return open && summary.state !== 'off';
}
