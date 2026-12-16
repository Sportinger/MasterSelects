import { fingerprintMatches } from '../../../stores/mediaStore/helpers/mediaFingerprint';
import type { MediaFile } from '../../../stores/mediaStore';
import { fileSystemService } from '../../fileSystemService';
import { Logger } from '../../logger';
import { projectDB } from '../../projectDB';
import { isBrowserStorageFallbackActive } from '../../project/core/browserStorageRoot';
import { getMediaSourceMismatch, readMediaSourceFingerprint } from '../../project/mediaSourceValidation';
import { getActiveProject } from '../editorCollab';
import { newSubfolder, originalFolder, placeFile, storedName } from './originalDownload';
import { readOffer } from './pieceCache';
import { frameName, framesIn, framesOf, sequenceVersion } from './sequenceFrames';

/**
 * Received originals that are already on this device: in the folder "Shared media" beside a project in a folder, or in
 * browser storage. Finds them again after cleared browser data or a lost link, and moves them beside the project once
 * it lives in a folder. Linking itself stays with the shared media (sharedMedia.ts), which passes it in (`LinkHere`).
 */
const log = Logger.create('SharedMedia');

type Found = { file: File; handle?: FileSystemFileHandle };
/** How sharedMedia.ts links a received original, or the frames of a 3D sequence, on this device only. */
export interface LinkHere {
  link(id: string, file: File, handle?: FileSystemFileHandle): Promise<boolean>;
  linkFrames(id: string, frames: readonly Found[]): Promise<boolean>;
}

/** A project in a folder keeps received originals beside it, where cleared browser data does not reach them. */
export async function sharedFolder(create = true): Promise<FileSystemDirectoryHandle | null> {
  const location = getActiveProject()?.session.location;
  return location?.kind === 'fsa' ? location.handle.getDirectoryHandle('Shared media', { create }) : null;
}
/** After cleared browser data the link to a received original is gone, but the file still lies beside the project. */
export async function findInProjectFolder({ id, fileSize, fileHash }: MediaFile, here: LinkHere): Promise<boolean> {
  const session = getActiveProject()?.session,
    location = session?.location;
  if (location?.kind !== 'fsa' || session!.follower || !fileSize || !fileHash) return false;
  const folder = await location.handle.getDirectoryHandle('Shared media').catch(() => null);
  if (!folder) return false;
  for await (const handle of (
    folder as FileSystemDirectoryHandle & { values(): AsyncIterable<FileSystemHandle> }
  ).values()) {
    if (handle.kind !== 'file') continue;
    const file = await (handle as FileSystemFileHandle).getFile();
    if (file.size !== fileSize || !fingerprintMatches(fileHash, await readMediaSourceFingerprint(file, fileHash))) continue;
    return getActiveProject()?.session === session && here.link(id, file, handle as FileSystemFileHandle);
  }
  return false;
}
type Iterated = FileSystemDirectoryHandle & { values(): AsyncIterable<FileSystemHandle> };
/** A received 3D sequence that is already here as a whole. */
async function findSequenceHere(media: MediaFile, here: LinkHere): Promise<boolean> {
  const offered = (await readOffer(media.id))?.offer;
  if (!offered?.frames || getActiveProject()?.session.follower || isBrowserStorageFallbackActive()) return false;
  const shared = await sharedFolder(false).catch(() => null);
  for await (const folder of (shared as Partial<Iterated> | null)?.values?.() ?? []) {
    if (folder.kind !== 'directory' || !folder.name.startsWith(storedName(media.name))) continue;
    const frames = await framesIn(folder as FileSystemDirectoryHandle, offered.frames, ({ name }) => storedName(name));
    const same = frames && (!media.fileHash || fingerprintMatches(media.fileHash, await readMediaSourceFingerprint(frames[0]!.file, media.fileHash)));
    if (same) return here.linkFrames(media.id, frames);
  }
  const store = await originalFolder(sequenceVersion(media, offered)).catch(() => null);
  const frames = store && (await framesIn(store, offered.frames, ({ name }, index) => frameName(index, name)));
  return !!frames && here.linkFrames(media.id, frames);
}
/** A received original that is already on this device. Some browsers cannot remember the link to it. */
export async function findOriginalHere(media: MediaFile, here: LinkHere): Promise<boolean> {
  if (framesOf(media)) return findSequenceHere(media, here);
  if (await findInProjectFolder(media, here)) return true;
  const offer = (await readOffer(media.id))?.offer;
  if (!offer?.original || isBrowserStorageFallbackActive()) return false;
  const handle = await originalFolder(offer.version)
      .then(folder => folder.getFileHandle(storedName(offer.original!.name)))
      .catch(() => null),
    file = await handle?.getFile();
  return (
    !!file &&
    file.size === offer.original.size &&
    !(await getMediaSourceMismatch(media, file)) &&
    here.link(media.id, file, handle!)
  );
}
/**
 * After a project moved into a folder: originals it received before still lie in browser storage. The browser's
 * file stays, because another project here can use the same one.
 */
export async function bringOriginalsAlong(files: readonly MediaFile[], here: LinkHere): Promise<void> {
  const session = getActiveProject()?.session,
    location = session?.location;
  if (location?.kind !== 'fsa' || session!.follower) return;
  const originals = await navigator.storage
    ?.getDirectory()
    .then(root => root.getDirectoryHandle('collab-originals'))
    .catch(() => null);
  if (!originals) return;
  for (const media of files) {
    const { id, name } = media;
    const sequence = framesOf(media);
    const keys = sequence ? sequence.map((_, index) => `${id}_frame_${index}`) : [id];
    const parts: FileSystemFileHandle[] = [];
    for (const key of keys) {
      const handle =
        fileSystemService.getFileHandle(key) ?? (await projectDB.getStoredHandle(`media_${key}`).catch(() => null));
      if (handle?.kind !== 'file' || !(await originals.resolve(handle).catch(() => null))) break;
      parts.push(handle as FileSystemFileHandle);
    }
    if (parts.length !== keys.length) continue;
    if (getActiveProject()?.session !== session) return;
    try {
      const shared = await sharedFolder();
      if (!shared) return;
      const target = sequence ? await newSubfolder(shared, storedName(name)) : shared;
      const kept: { file: File; handle: FileSystemFileHandle }[] = [];
      for (const [index, part] of parts.entries()) {
        const wanted = sequence ? storedName(sequence[index]!.name) : part.name;
        kept.push(await placeFile(target, wanted, { file: await part.getFile(), parts: [part] }));
      }
      if (getActiveProject()?.session !== session) return;
      await (sequence ? here.linkFrames(id, kept) : here.link(id, kept[0]!.file, kept[0]!.handle));
    } catch (error) {
      log.warn(`The original of ${name} stays in browser storage`, error);
    }
  }
}
