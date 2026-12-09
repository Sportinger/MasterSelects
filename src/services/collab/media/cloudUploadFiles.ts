import { create } from 'zustand';

/**
 * What goes into the cloud from this device, file by file: written by the uploader (cloudUpload.ts, cloudOriginals.ts),
 * read by the transfers window and the toolbar line. No runtime handles, only names and numbers.
 */
export type CloudFileStage = 'waiting' | 'previews' | 'original' | 'done' | 'skipped';
export interface CloudFileUpload {
  id: string;
  name: string;
  stage: CloudFileStage;
  /** Previews: pieces; original: bytes of the sealed original. */
  done: number;
  total: number;
  /** `done` and `total` count bytes of the original (also once it is done). */
  original?: boolean;
  /** Time left for the original at the speed so far. */
  left?: string;
  /** Why a file is skipped. */
  note?: string;
}
interface CloudUploadFilesStore {
  files: CloudFileUpload[];
  /** Last time something of this project reached the cloud from this device (ms), or null. */
  updatedAt: number | null;
  /** The transfers window is open. */
  open: boolean;
  /** The person closed the window during this pass: it does not open by itself again until the next one. */
  closedInPass: boolean;
}
export const useCloudUploadFiles = create<CloudUploadFilesStore>(() => ({ files: [], updatedAt: null, open: false, closedInPass: false }));
/** The store as it is now, for readers outside React (no store reads outside the sanctioned adapters). */
let now: CloudUploadFilesStore = { files: [], updatedAt: null, open: false, closedInPass: false };
useCloudUploadFiles.subscribe(next => {
  now = next;
});
export const readCloudUploadFiles = (): CloudUploadFilesStore => now;

/** A new pass over the project: every own file waits until its turn. Files already up stay counted as done. */
export function beginUploadFiles(files: { id: string; name: string }[]): void {
  const before = new Map(now.files.map(file => [file.id, file]));
  useCloudUploadFiles.setState({
    closedInPass: false,
    files: files.map(({ id, name }) => {
      const known = before.get(id);
      return known?.stage === 'done' ? { ...known, name } : { id, name, stage: 'waiting', done: 0, total: 0 };
    }),
  });
}
export function updateUploadFile(id: string, next: Partial<Omit<CloudFileUpload, 'id' | 'name'>>): void {
  const { files, updatedAt } = now;
  const at = files.findIndex(file => file.id === id);
  if (at < 0) return;
  const before = files[at]!, after = { ...before, ...next };
  const moved = after.stage === 'done' ? before.stage !== 'done' : after.done > before.done && after.stage === before.stage;
  useCloudUploadFiles.setState({ files: files.toSpliced(at, 1, after), updatedAt: moved ? Date.now() : updatedAt });
}
/** Every file whose previews are up and whose original is not asked for, or already there. */
export function finishUploadFiles(): void {
  for (const file of now.files) {
    if (file.stage === 'waiting' || file.stage === 'previews' || file.stage === 'original') updateUploadFile(file.id, { stage: 'done', left: undefined });
  }
}
export function clearUploadFiles(): void {
  useCloudUploadFiles.setState({ files: [], open: false, closedInPass: false });
}

export function openCloudTransfers(open = true): void {
  useCloudUploadFiles.setState(open ? { open: true } : { open: false, closedInPass: true });
}
/** Opens the window when an upload begins, unless the person closed it during this pass. */
export function showCloudTransfersOnce(): void {
  const { open, closedInPass } = now;
  if (!open && !closedInPass) useCloudUploadFiles.setState({ open: true });
}
