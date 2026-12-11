import { create } from 'zustand';
import { t } from '../../../i18n';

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
  /** Why a file is skipped, or what holds for it (e.g. "No preview needed"). */
  note?: string;
  /** Something went wrong with this file only, said as a sentence; the other files go on. */
  problem?: string;
  /** The file cannot be read here for lack of folder access: the window offers "Allow folder access". */
  access?: boolean;
}
interface CloudUploadFilesStore {
  files: CloudFileUpload[];
  /** Last time something of this project reached the cloud from this device (ms), or null. */
  updatedAt: number | null;
  /** The transfers window is open. */
  open: boolean;
  /** The person closed the window during this pass: it does not open by itself again until the next one. */
  closedInPass: boolean;
  /** The window shows only its one line; it folds itself after opening, until someone unfolds it in this pass. */
  collapsed: boolean;
  unfoldedInPass: boolean;
  /** The project keeps originals in the cloud: the window counts them ("57 of 139 originals in the cloud"). */
  originalsKept: boolean;
}
const EMPTY: CloudUploadFilesStore = {
  files: [], updatedAt: null, open: false, closedInPass: false, collapsed: false, unfoldedInPass: false, originalsKept: false,
};
export const useCloudUploadFiles = create<CloudUploadFilesStore>(() => EMPTY);
/** The store as it is now, for readers outside React (no store reads outside the sanctioned adapters). */
let now: CloudUploadFilesStore = EMPTY;
useCloudUploadFiles.subscribe(next => {
  now = next;
});
export const readCloudUploadFiles = (): CloudUploadFilesStore => now;

/**
 * A new pass over the project: every file waits until its turn. Files already up stay counted as done. A file this
 * device cannot upload comes with its reason (`note`, `access`) and stays listed, never left out silently.
 */
export function beginUploadFiles(files: (Pick<CloudFileUpload, 'id' | 'name'> & Partial<CloudFileUpload>)[], originalsKept = false): void {
  const before = new Map(now.files.map(file => [file.id, file]));
  useCloudUploadFiles.setState({
    closedInPass: false,
    unfoldedInPass: false,
    originalsKept,
    files: files.map(({ id, name, ...given }) => {
      const known = before.get(id);
      if (given.stage) return { id, name, done: 0, total: 0, ...given, stage: given.stage };
      return known?.stage === 'done' && !known.problem ? { ...known, name } : { id, name, stage: 'waiting', done: 0, total: 0 };
    }),
  });
}
export function updateUploadFile(id: string, next: Partial<Omit<CloudFileUpload, 'id' | 'name'>>): void {
  const { files, updatedAt } = now;
  const at = files.findIndex(file => file.id === id);
  if (at < 0) return;
  const before = files[at]!, after = { ...before, ...next };
  // A note belongs to the stage it was given with: a new stage without one drops the old ("Previews in the cloud; the
  // original stays on the devices" from a pass before originals were kept must not stay on a file whose original is up).
  if (next.stage !== undefined && !('note' in next)) delete after.note;
  const moved = after.stage === 'done' ? before.stage !== 'done' : after.done > before.done && after.stage === before.stage;
  useCloudUploadFiles.setState({ files: files.toSpliced(at, 1, after), updatedAt: moved ? Date.now() : updatedAt });
}
/**
 * The end of a pass. With originals kept in the cloud every file is there now. Without them a file with previews is
 * there as a preview, and one without (a 3D model, a document) stays on the devices: said, not "In the cloud".
 */
export function finishUploadFiles(originalsKept = true): void {
  for (const file of now.files) {
    if (file.stage !== 'waiting' && file.stage !== 'previews' && file.stage !== 'original') continue;
    if (file.original && file.done >= file.total) updateUploadFile(file.id, { stage: 'done', left: undefined });
    else if (originalsKept) updateUploadFile(file.id, { stage: 'skipped', note: t('The original is not in the cloud yet; the next pass tries again.') });
    else if (file.total > 0) updateUploadFile(file.id, { stage: 'done', note: t('Previews in the cloud; the original stays on the devices.') });
    else updateUploadFile(file.id, { stage: 'skipped', note: t('Stays on the devices: originals are not kept in the cloud.') });
  }
}
export function clearUploadFiles(): void {
  useCloudUploadFiles.setState({ files: [], open: false, closedInPass: false, collapsed: false, unfoldedInPass: false, originalsKept: false });
}
/** Folds the window to its line, or unfolds it; unfolding by hand keeps it open for the rest of the pass. */
export function foldCloudTransfers(collapsed: boolean, byHand = true): void {
  if (!collapsed && byHand) useCloudUploadFiles.setState({ collapsed: false, unfoldedInPass: true });
  else if (!collapsed) useCloudUploadFiles.setState({ collapsed: false });
  else if (byHand || !now.unfoldedInPass) useCloudUploadFiles.setState({ collapsed: true });
}

export function openCloudTransfers(open = true): void {
  useCloudUploadFiles.setState(open ? { open: true, collapsed: false, unfoldedInPass: true } : { open: false, closedInPass: true });
}
/** Opens the window when an upload begins, unless the person closed it during this pass. */
export function showCloudTransfersOnce(): void {
  const { open, closedInPass } = now;
  if (!open && !closedInPass) useCloudUploadFiles.setState({ open: true, collapsed: false });
}
