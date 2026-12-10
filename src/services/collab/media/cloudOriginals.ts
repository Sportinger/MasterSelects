import { BLOCK, PART_BLOCKS, partCount, partSize, sealedSize, SEALED_BLOCK } from '../../../collab/media/cloudFormat';
import { sealBlock, type CloudInfo } from '../../../collab/media/cloudSeal';
import type { MediaFile } from '../../../stores/mediaStore';
import { completeCloudOriginal, putCloudObject, putCloudPart, startCloudOriginal } from './cloudMediaClient';
import type { UploadContext } from './cloudUpload';
import { updateUploadFile } from './cloudUploadFiles';

const MB = 1024 * 1024;

/** Seals part `number` (from 1) of an original: `PART_BLOCKS` blocks, each on its own, back to back. */
export async function sealPart(file: Blob, fileKey: string, name: string, number: number): Promise<Uint8Array<ArrayBuffer>> {
  const sealed = sealedSize(file.size), out = new Uint8Array(partSize(sealed, number));
  const firstBlock = (number - 1) * PART_BLOCKS;
  const plain = new Uint8Array(await file.slice(firstBlock * BLOCK, Math.min(file.size, (firstBlock + PART_BLOCKS) * BLOCK)).arrayBuffer());
  for (let at = 0, index = firstBlock; at < plain.length; at += BLOCK, index++) {
    out.set(sealBlock(fileKey, name, index, plain.subarray(at, Math.min(plain.length, at + BLOCK))), (index - firstBlock) * SEALED_BLOCK);
  }
  return out;
}

const minutes = (seconds: number): string =>
  seconds < 90 ? 'about a minute' : seconds < 5400 ? `about ${Math.round(seconds / 60)} min` : `about ${Math.round(seconds / 3600)} h`;

/**
 * Puts the originals of the files this device has into the cloud, where the project keeps originals (tier
 * `originals`). Each goes up in sealed parts; the server keeps which parts are there, so an upload stopped by a
 * closed tab, a lost connection or the stop button goes on from there, on this device or another one with the file.
 * Once complete, the file's info names the original, so others can load it. Sequences stay on the devices.
 */
export async function uploadOriginals(
  context: UploadContext,
  files: MediaFile[],
  infos: Map<string, CloudInfo>,
): Promise<void> {
  const { room, seal, list } = context;
  const waiting = files.filter(media => infos.has(media.id) && !infos.get(media.id)!.original);
  const total = waiting.reduce((sum, media) => sum + sealedSize(media.file!.size), 0);
  const started = Date.now();
  let moved = 0;
  for (const [filesDone, media] of waiting.entries()) {
    const info = infos.get(media.id)!, file = media.file!;
    const name = await seal.originalName((info.offer as { version: string }).version);
    const sealed = sealedSize(file.size), parts = partCount(sealed);
    const known = list.objects.find(object => object.name === name);
    let here = 0;
    if (!known || known.parts) {
      const open = await startCloudOriginal(room, name, sealed);
      const there = new Set(open.done ? Array.from({ length: parts }, (_, index) => index + 1) : (known?.parts ?? []));
      // The row shows the original at once with the parts already up, also while paused (not its finished previews).
      const already = [...there].reduce((sum, number) => sum + partSize(sealed, number), 0);
      updateUploadFile(media.id, { stage: 'original', original: true, done: already, total: sealed });
      for (let number = 1; number <= parts; number++) {
        if (there.has(number)) {
          moved += partSize(sealed, number);
          here += partSize(sealed, number);
          continue;
        }
        const progress = () => {
          const rate = moved / Math.max(1, (Date.now() - started) / 1000), left = rate > 0 ? (total - moved) / rate : 0;
          const fileLeft = rate > 0 ? (sealed - here) / rate : 0;
          updateUploadFile(media.id, { stage: 'original', original: true, done: here, total: sealed, ...(moved > 0 ? { left: minutes(fileLeft) } : {}) });
          context.say({
            state: 'uploading', what: 'Originals', file: media.name, done: Math.floor(moved / MB), total: Math.ceil(total / MB),
            files: waiting.length, filesDone, unit: 'MB', ...(moved > 0 ? { left: minutes(left) } : {}),
          });
        };
        if (!(await context.nextPiece(progress))) return;
        await putCloudPart(room, name, number, await sealPart(file, info.fileKey, name, number));
        moved += partSize(sealed, number);
        here += partSize(sealed, number);
        updateUploadFile(media.id, { stage: 'original', original: true, done: here, total: sealed });
      }
      await completeCloudOriginal(room, name);
    }
    const next: CloudInfo = { ...info, original: { name, size: file.size } };
    const infoName = await seal.infoName(media.id);
    await putCloudObject(room, infoName, 'info', seal.sealInfo(infoName, next));
    infos.set(media.id, next);
    updateUploadFile(media.id, { stage: 'done', original: true, done: sealed, total: sealed, left: undefined });
  }
}
