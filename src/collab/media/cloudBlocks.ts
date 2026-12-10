import { BLOCK, PART_BLOCKS, partSize, SEALED_BLOCK, sealedSize } from './cloudFormat';
import { openBlock, sealBlock } from './cloudSeal';

/**
 * Sealing and opening the blocks of an original, without any editor state: the cloud seal worker runs these, and the
 * main thread only when no worker can start. `pause` is awaited between blocks, so a caller on the main thread can
 * give the browser its turn.
 */
type Pause = () => Promise<void> | void;

/** Part `number` (from 1) of the original `file`, sealed block by block. */
export async function sealPartBlocks(file: Blob, fileKey: string, name: string, number: number, pause?: Pause): Promise<Uint8Array<ArrayBuffer>> {
  const sealed = sealedSize(file.size), out = new Uint8Array(partSize(sealed, number));
  const firstBlock = (number - 1) * PART_BLOCKS;
  const plain = new Uint8Array(await file.slice(firstBlock * BLOCK, Math.min(file.size, (firstBlock + PART_BLOCKS) * BLOCK)).arrayBuffer());
  for (let at = 0, index = firstBlock; at < plain.length; at += BLOCK, index++) {
    out.set(sealBlock(fileKey, name, index, plain.subarray(at, Math.min(plain.length, at + BLOCK))), (index - firstBlock) * SEALED_BLOCK);
    await pause?.();
  }
  return out;
}

/** Sealed blocks from block `first` on, opened; null when one was changed on the way. */
export async function openBlocks(fileKey: string, name: string, first: number, bytes: Uint8Array, pause?: Pause): Promise<Uint8Array<ArrayBuffer>[] | null> {
  const opened: Uint8Array<ArrayBuffer>[] = [];
  for (let at = 0, index = first; at < bytes.length; at += SEALED_BLOCK, index++) {
    const block = openBlock(fileKey, name, index, bytes.subarray(at, Math.min(bytes.length, at + SEALED_BLOCK)));
    if (!block) return null;
    opened.push(block);
    await pause?.();
  }
  return opened;
}
