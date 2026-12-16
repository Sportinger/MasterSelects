import { SOURCE_THUMBNAIL_GENERATION_VERSION as version } from './types';
import type { StoredSourceThumbnailFrame as Frame } from './types';

// A single atomic file per source. Sparse second indices are intentional for trimmed footage.
// Layout: SHA-256 of the rest, little-endian JSON byte length, UTF-8 index, concatenated JPEGs.
const MAX_BYTES = 128 * 1024 * 1024;
const MAX_FRAMES = 100_000;
const MAX_FRAME_BYTES = 256 * 1024;
const encoder = new TextEncoder();

export function sourceHash(hash?: string): string | undefined {
  // Converted projects wrap the original fingerprint with a media ID suffix.
  return hash?.match(/^legacy-([0-9a-f]{64})-[0-9a-f]+$/)?.[1] ?? hash;
}

async function digest(bytes: ArrayBuffer): Promise<Uint8Array<ArrayBuffer>> {
  return new Uint8Array(await crypto.subtle.digest('SHA-256', bytes));
}

async function filename(mediaId: string): Promise<string> {
  const hash = await digest(encoder.encode(mediaId).buffer);
  return Array.from(hash, b => b.toString(16).padStart(2, '0')).join('') + '.mst';
}

async function folder(root: FileSystemDirectoryHandle, create: boolean) {
  const cache = await root.getDirectoryHandle('Cache', { create });
  return cache.getDirectoryHandle('TimelineThumbnails', { create });
}

function validEntry(second: number, size: number, previous: number) {
  return Number.isSafeInteger(second) && second > previous &&
    Number.isSafeInteger(size) && size > 0 && size <= MAX_FRAME_BYTES;
}

export async function encodeFrames(mediaId: string, fileHash: string | undefined, frames: Frame[]): Promise<Blob> {
  if (!frames.length || frames.length > MAX_FRAMES) throw new Error('Invalid thumbnail count');
  const sorted = frames.toSorted((a, b) => a.secondIndex - b.secondIndex);
  const index = sorted.map(({ secondIndex, blob, generationVersion, mediaFileId }, i) => {
    if (mediaFileId !== mediaId || generationVersion !== version ||
        !validEntry(secondIndex, blob.size, sorted[i - 1]?.secondIndex ?? -1)) {
      throw new Error('Invalid source thumbnail');
    }
    return [secondIndex, blob.size];
  });
  const header = encoder.encode(JSON.stringify({ version, mediaId, hash: sourceHash(fileHash), index }));
  const size = new DataView(new ArrayBuffer(4));
  size.setUint32(0, header.length, true);
  const body = new Blob([size, header, ...sorted.map(frame => frame.blob)]);
  if (body.size + 32 > MAX_BYTES) throw new Error('Thumbnail file exceeds size limit');
  const bytes = await body.arrayBuffer();
  return new Blob([await digest(bytes), bytes]);
}

export async function decodeFrames(file: Blob, mediaId: string, fileHash?: string): Promise<Frame[]> {
  if (file.size < 37 || file.size > MAX_BYTES) throw new Error('Invalid thumbnail file size');
  const checksum = new Uint8Array(await file.slice(0, 32).arrayBuffer());
  const body = await file.slice(32).arrayBuffer();
  if (!(await digest(body)).every((b, i) => b === checksum[i])) throw new Error('Thumbnail checksum mismatch');
  const length = new DataView(body).getUint32(0, true);
  if (length > 4 * 1024 * 1024 || length + 4 >= body.byteLength) throw new Error('Invalid thumbnail header');
  const header = JSON.parse(new TextDecoder().decode(new Uint8Array(body, 4, length)));
  if (header.hash !== undefined && typeof header.hash !== 'string') throw new Error('Invalid source fingerprint');
  if (header.version !== version || header.mediaId !== mediaId ||
      (fileHash && header.hash && header.hash !== sourceHash(fileHash))) return [];
  const { index } = header;
  if (!Array.isArray(index) || !index.length || index.length > MAX_FRAMES) throw new Error('Invalid thumbnail index');
  // Detach the frames from the live File handle before a later write can invalidate it.
  const data = new Blob([body]);
  const frames: Frame[] = [];
  let offset = length + 4;
  for (const [secondIndex, size] of index) {
    if (!validEntry(secondIndex, size, frames.at(-1)?.secondIndex ?? -1) || offset + size > data.size) {
      throw new Error('Invalid thumbnail bounds');
    }
    frames.push({
      id: mediaId + '_' + String(secondIndex).padStart(6, '0'),
      mediaFileId: mediaId,
      fileHash: fileHash ?? header.hash,
      generationVersion: version,
      secondIndex,
      blob: data.slice(offset, offset + size, 'image/jpeg'),
    });
    offset += size;
  }
  if (offset !== data.size) throw new Error('Unexpected trailing thumbnail bytes');
  return frames;
}

export async function readProjectFrames(root: FileSystemDirectoryHandle, mediaId: string, hash?: string) {
  try {
    const dir = await folder(root, false);
    const handle = await dir.getFileHandle(await filename(mediaId));
    return await decodeFrames(await handle.getFile(), mediaId, hash);
  } catch (error) {
    if ((error as Error).name === 'NotFoundError') return [];
    throw error;
  }
}

export async function writeProjectFrames(
  root: FileSystemDirectoryHandle, mediaId: string, hash: string | undefined, frames: Frame[],
) {
  const data = await encodeFrames(mediaId, hash, frames);
  const dir = await folder(root, true);
  const handle = await dir.getFileHandle(await filename(mediaId), { create: true });
  const stream = await handle.createWritable();
  try {
    await stream.write(data);
    await stream.close();
  } catch (error) {
    await stream.abort().catch(() => undefined);
    throw error;
  }
}

export async function deleteProjectFrames(root: FileSystemDirectoryHandle, mediaId: string) {
  try {
    const dir = await folder(root, false);
    await dir.removeEntry(await filename(mediaId));
  } catch (error) {
    if ((error as Error).name !== 'NotFoundError') throw error;
  }
}
