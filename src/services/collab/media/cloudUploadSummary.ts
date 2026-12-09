import { readCloudUpload, uploadWaitsForWork, useCloudUpload, type CloudUploadStatus } from './cloudUpload';
import { useDownloadPause } from './downloadPause';
import { readCloudUploadFiles, useCloudUploadFiles, type CloudFileUpload } from './cloudUploadFiles';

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
}

export function summarizeCloudUpload(status: CloudUploadStatus, paused: boolean, list: CloudFileUpload[], updatedAt: number | null): CloudUploadSummary {
  const counted = list.filter(file => file.stage !== 'skipped');
  const files = counted.length, filesDone = counted.filter(file => file.stage === 'done').length;
  const originals = list.filter(file => file.original);
  const bytes = originals.length
    ? { bytesDone: originals.reduce((sum, file) => sum + file.done, 0), bytesTotal: originals.reduce((sum, file) => sum + file.total, 0) }
    : { bytesDone: null, bytesTotal: null };
  const base = { files, filesDone, updatedAt, ...bytes };
  const counting = `Uploading to cloud: ${filesDone} of ${files} ${files === 1 ? 'file' : 'files'}`;
  if (status.state === 'off') return { ...base, state: 'off', line: '', why: null };
  if (paused) return { ...base, state: 'paused', line: 'Cloud upload paused', why: 'Stopped on this device. Continue in the transfers window.' };
  switch (status.state) {
    case 'refused':
      return { ...base, state: 'refused', line: 'Cloud upload refused', why: status.message };
    case 'failed':
      return { ...base, state: 'failed', line: 'Cloud upload failed', why: status.message };
    case 'done':
      return { ...base, state: 'done', line: 'In the cloud', why: status.skipped.length ? status.skipped.join('. ') : null };
    case 'waiting':
      return { ...base, state: 'waiting', line: counting, why: status.why };
    default:
      return { ...base, state: 'uploading', line: counting, why: null };
  }
}

/** The summary now, outside React. */
export function readCloudUploadSummary(): CloudUploadSummary {
  const { files, updatedAt } = readCloudUploadFiles(), { status, paused } = readCloudUpload();
  return summarizeCloudUpload(status, paused, files, updatedAt);
}
/** The summary in a component; renders again only when it changes. */
export function useCloudUploadSummary(): CloudUploadSummary {
  const current = useCloudUpload(state => state.status), stopped = useCloudUpload(state => state.paused);
  const files = useCloudUploadFiles(state => state.files), updatedAt = useCloudUploadFiles(state => state.updatedAt);
  return summarizeCloudUpload(current, stopped, files, updatedAt);
}
/** Whether the window shows now: open, something to say, and the person not editing or playing. */
export function useCloudTransfersShown(): boolean {
  const summary = useCloudUploadSummary(), open = useCloudUploadFiles(state => state.open);
  const held = useDownloadPause(state => Object.keys(state.held).length > 0);
  // Copies held by the pause stay visible: the transfers of shared media end while nothing moves.
  if (held) return true;
  if (!open || summary.state === 'off') return false;
  return !(summary.state === 'waiting' && uploadWaitsForWork(summary.why));
}
