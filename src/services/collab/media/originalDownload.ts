/** Received originals lie here until they are beside the project, or for good if the project is in the browser. */
const STORE = 'collab-originals';
/** A copy that moves on into a folder comes in parts: each one is removed once it is there, so no double space is needed. */
const PART = 256 * 1024 * 1024;
const RANGE = 1024 * 1024;
const AHEAD = 4;

export const storedName = (name: string): string => name.replace(/[/\\:*?"<>|]/gu, '_');

export async function originalFolder(version: string, create = false): Promise<FileSystemDirectoryHandle> {
  const all = await (await navigator.storage.getDirectory()).getDirectoryHandle(STORE, { create });
  return all.getDirectoryHandle(version.replace(/[^\w-]/gu, '_'), { create });
}

/** Files that belong together in this order. Usually one. */
export interface Downloaded {
  file: File;
  parts: FileSystemFileHandle[];
}
export interface DownloadPlan {
  folder: FileSystemDirectoryHandle;
  name: string;
  size: number;
  /** The file goes on into a folder. */
  inParts: boolean;
}
type Read = (start: number, end: number) => Promise<Uint8Array<ArrayBuffer> | null | undefined>;

function partsOf({ name, size, inParts }: DownloadPlan): { name: string; from: number; to: number }[] {
  if (!inParts || size <= PART) return [{ name: storedName(name), from: 0, to: size }];
  return Array.from({ length: Math.ceil(size / PART) }, (_, index) => ({
    name: `${storedName(name)}.part${index}`,
    from: index * PART,
    to: Math.min(size, (index + 1) * PART),
  }));
}

/** How much of the file is already here. */
export async function downloadedBytes(plan: DownloadPlan): Promise<number> {
  let bytes = 0;
  for (const part of partsOf(plan)) {
    const handle = await plan.folder.getFileHandle(part.name).catch(() => null);
    bytes += (await handle?.getFile())?.size ?? 0;
  }
  return bytes;
}

/** Copies a file into browser storage and goes on where an interrupted copy stopped. Null: nobody can send the rest now. */
export async function download(plan: DownloadPlan, read: Read): Promise<Downloaded | null> {
  const handles: FileSystemFileHandle[] = [];
  const files: File[] = [];
  for (const { name, from, to } of partsOf(plan)) {
    const handle = await plan.folder.getFileHandle(name, { create: true });
    if ((await handle.getFile()).size !== to - from && !(await fill(handle, from, to, read))) return null;
    const file = await handle.getFile();
    if (file.size !== to - from) {
      await plan.folder.removeEntry(name);
      return null;
    }
    handles.push(handle);
    files.push(file);
  }
  return { file: files.length === 1 ? files[0]! : new File(files, plan.name), parts: handles };
}

async function fill(handle: FileSystemFileHandle, from: number, to: number, read: Read): Promise<boolean> {
  const worker = new Worker(new URL('../../../workers/originalDownload.worker.ts', import.meta.url), {
    type: 'module',
  });
  const tell = (message: object): Promise<number> =>
    new Promise((resolve, reject) => {
      worker.onmessage = ({ data }: MessageEvent<{ size?: number; error?: string }>) => {
        if (data.error) reject(new Error(data.error));
        else resolve(data.size!);
      };
      worker.onerror = event => reject(new Error(event.message));
      worker.postMessage(message);
    });
  try {
    let at = from + (await tell({ open: handle }));
    const ranges = new Map<number, ReturnType<Read>>();
    while (at < to) {
      for (let ahead = 0; ahead < AHEAD; ahead++) {
        const start = at + ahead * RANGE;
        if (start < to && !ranges.has(start)) ranges.set(start, read(start, Math.min(to, start + RANGE)));
      }
      const bytes = await ranges.get(at)!;
      ranges.delete(at);
      if (!bytes?.length) return false;
      at = from + (await tell({ bytes }));
    }
    await tell({ close: true });
    return true;
  } finally {
    worker.terminate();
  }
}

const missing = (error: unknown): null => {
  if ((error as DOMException).name === 'NotFoundError') return null;
  throw error;
};
/** Writes a downloaded file into `folder`, never over one that is there: two originals can have the same name. */
export async function placeFile(
  folder: FileSystemDirectoryHandle,
  wanted: string,
  { file, parts }: Downloaded,
  dropParts?: FileSystemDirectoryHandle,
): Promise<{ file: File; handle: FileSystemFileHandle }> {
  const dot = wanted.lastIndexOf('.');
  const stem = dot > 0 ? wanted.slice(0, dot) : wanted;
  const end = dot > 0 ? wanted.slice(dot) : '';
  let name = wanted;
  for (let number = 2; await folder.getFileHandle(name).catch(missing); number++) name = `${stem} ${number}${end}`;
  const handle = await folder.getFileHandle(name, { create: true });
  try {
    const writable = await handle.createWritable();
    try {
      for (const part of parts) {
        await (await part.getFile()).stream().pipeTo(writable, { preventClose: true });
        if (parts.length > 1) await dropParts?.removeEntry(part.name);
      }
      await writable.close();
    } catch (error) {
      await writable.abort().catch(() => {});
      throw error;
    }
    const copy = await handle.getFile();
    if (copy.size !== file.size) throw new Error('The copy is incomplete');
    if (parts.length === 1) await dropParts?.removeEntry(parts[0]!.name).catch(() => {});
    return { file: copy, handle };
  } catch (error) {
    await folder.removeEntry(name).catch(() => {});
    throw error;
  }
}

/** A folder of its own for the frames of a sequence. */
export async function newSubfolder(
  folder: FileSystemDirectoryHandle,
  wanted: string,
): Promise<FileSystemDirectoryHandle> {
  let name = wanted;
  for (let number = 2; await folder.getDirectoryHandle(name).catch(missing); number++) name = `${wanted} ${number}`;
  return folder.getDirectoryHandle(name, { create: true });
}
