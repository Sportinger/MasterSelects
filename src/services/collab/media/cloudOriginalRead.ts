import { BLOCK, SEALED_BLOCK, sealedSize } from '../../../collab/media/cloudFormat';
import { openBlock, type CloudInfo } from '../../../collab/media/cloudSeal';
import { readCloudObject, type CloudRoom } from './cloudMediaClient';

/** Blocks fetched in one request: the download asks four 1-MB ranges ahead, which then share one request. */
const WINDOW_BLOCKS = 8,
  WINDOWS_KEPT = 4;
const windows = new Map<string, Promise<Uint8Array<ArrayBuffer>[]>>();

/** The sealed blocks `first` to `first + WINDOW_BLOCKS` of an original, opened. Throws when one was changed. */
function readWindow(room: CloudRoom, info: CloudInfo, window: number): Promise<Uint8Array<ArrayBuffer>[]> {
  const original = info.original!, key = `${room.roomId}:${original.name}:${window}`, known = windows.get(key);
  if (known) return known;
  const sealed = sealedSize(original.size), first = window * WINDOW_BLOCKS;
  const start = first * SEALED_BLOCK, end = Math.min(sealed, (first + WINDOW_BLOCKS) * SEALED_BLOCK);
  const blocks = (async () => {
    const bytes = await readCloudObject(room, original.name, start, end);
    if (!bytes || bytes.length !== end - start) throw new Error('The cloud copy of the original is incomplete');
    const opened: Uint8Array<ArrayBuffer>[] = [];
    for (let at = 0, index = first; at < bytes.length; at += SEALED_BLOCK, index++) {
      const block = openBlock(info.fileKey, original.name, index, bytes.subarray(at, Math.min(bytes.length, at + SEALED_BLOCK)));
      if (!block) throw new Error('A block of the original in the cloud does not open: changed on the way');
      opened.push(block);
    }
    return opened;
  })();
  windows.set(key, blocks);
  blocks.catch(() => windows.delete(key));
  while (windows.size > WINDOWS_KEPT) windows.delete(windows.keys().next().value!);
  return blocks;
}

/** Bytes `start` to `end` (exclusive) of an original in the cloud, opened in this browser. Null past its end. */
export async function readCloudOriginal(
  room: CloudRoom,
  info: CloudInfo,
  start: number,
  end: number,
): Promise<Uint8Array<ArrayBuffer> | null> {
  const size = info.original?.size ?? 0, stop = Math.min(end, size);
  if (start < 0 || start >= stop) return null;
  const result = new Uint8Array(stop - start);
  for (let at = start; at < stop; ) {
    const index = Math.floor(at / BLOCK), window = Math.floor(index / WINDOW_BLOCKS);
    const block = (await readWindow(room, info, window))[index - window * WINDOW_BLOCKS];
    if (!block) throw new Error('The cloud copy of the original is incomplete');
    const from = at - index * BLOCK, take = Math.min(block.length - from, stop - at);
    if (take <= 0) throw new Error('The cloud copy of the original is shorter than its info says');
    result.set(block.subarray(from, from + take), at - start);
    at += take;
  }
  return result;
}
