import { fingerprintDigest } from '../../../stores/mediaStore/helpers/mediaFingerprint';
/**
 * Media saved without a project path (e.g. from an older project, files in a subfolder like `Material/`) are looked for
 * by name in the whole project folder before they count as missing, like the relink dialog does. A name found once is
 * taken after the usual size, fingerprint and duration check; a name found several times only when exactly one copy
 * has the saved size or fingerprint (docs/Features/Media-Missing-Files.md).
 */
import { isRestoredMediaSourceCompatible, type ExpectedMediaSource } from '../mediaSourceValidation';
import { Logger } from '../../logger';

const log = Logger.create('ProjectFolderNameSearch');

/** Bounds of one walk: a project folder on a footage drive can hold a lot. */
const MAX_FILES = 50_000, MAX_DEPTH = 8;
/** Folders of the editor itself and hidden folders hold no originals. */
const SKIPPED = new Set(['.masterselects', 'Cache', 'Proxy', 'Audio Proxies', 'node_modules']);

type Walkable = FileSystemDirectoryHandle & { values(): AsyncIterable<FileSystemHandle> };
type FolderIndex = Map<string, FileSystemFileHandle[]>;
/** One walk per opened project folder: hundreds of missing media share it. */
const walks = new WeakMap<FileSystemDirectoryHandle, Promise<FolderIndex>>();

async function walk(root: FileSystemDirectoryHandle): Promise<FolderIndex> {
  const index: FolderIndex = new Map();
  let files = 0;
  const visit = async (directory: FileSystemDirectoryHandle, depth: number): Promise<void> => {
    if (depth > MAX_DEPTH || files >= MAX_FILES) return;
    try {
      for await (const entry of (directory as Walkable).values()) {
        if (files >= MAX_FILES) return;
        if (entry.name.startsWith('.')) continue;
        if (entry.kind === 'file') {
          files++;
          const key = entry.name.toLowerCase();
          index.set(key, [...(index.get(key) ?? []), entry as FileSystemFileHandle]);
        } else if (!SKIPPED.has(entry.name)) await visit(entry as FileSystemDirectoryHandle, depth + 1);
      }
    } catch (error) {
      log.warn('A folder of the project could not be searched', { folder: directory.name, error });
    }
  };
  await visit(root, 0);
  return index;
}

const positive = (value: number | undefined): value is number => typeof value === 'number' && Number.isFinite(value) && value > 0;
const baseName = (value: string): string => value.replace(/\\/g, '/').split('/').filter(Boolean).at(-1) ?? value;

/** The one file in the project folder that is this media, or null (none, or several that cannot be told apart). */
export async function findMediaInProjectFolder(
  projectFolder: FileSystemDirectoryHandle,
  media: ExpectedMediaSource & { sourcePath?: string },
  verifyOriginal?: (file: File, handle?: FileSystemFileHandle) => Promise<boolean>,
): Promise<{ file: File; handle: FileSystemFileHandle } | null> {
  let pending = walks.get(projectFolder);
  if (!pending) { pending = walk(projectFolder); walks.set(projectFolder, pending); }
  const index = await pending;
  const names = new Set([media.name, media.sourcePath].filter((value): value is string => !!value).map(value => baseName(value).toLowerCase()));
  const named = [...names].flatMap(name => index.get(name) ?? []);
  if (!named.length) return null;
  const several = named.length > 1;
  // Several files of that name: only the saved size or fingerprint can tell which one it is.
  if (several && !verifyOriginal && !positive(media.fileSize) && !fingerprintDigest(media.fileHash)) return null;
  let found: { file: File; handle: FileSystemFileHandle } | null = null;
  for (const handle of named) {
    const file = await handle.getFile().catch(() => null);
    if (!file?.size || (several && positive(media.fileSize) && file.size !== media.fileSize)) continue;
    const matches = verifyOriginal
      ? await verifyOriginal(file, handle)
      : await isRestoredMediaSourceCompatible(media, file, handle);
    if (!matches) continue;
    if (found) return null;
    found = { file, handle };
  }
  return found;
}

/** A different project folder (or new files in it) is walked again. */
export function forgetProjectFolderSearch(projectFolder: FileSystemDirectoryHandle): void { walks.delete(projectFolder); }
