import { partCount, partSize, sealedSize } from '../../../collab/media/cloudFormat';
import { sealPartBlocks } from '../../../collab/media/cloudBlocks';
import type { CloudInfo } from '../../../collab/media/cloudSeal';
import type { MediaFile } from '../../../stores/mediaStore';
import { Logger } from '../../logger';
import { CloudMediaError, completeCloudOriginal, putCloudObject, putCloudPart, startCloudOriginal } from './cloudMediaClient';
import type { UploadContext } from './cloudUpload';
import { sealPartOffThread } from './cloudSealWorker';
import { updateUploadFile } from './cloudUploadFiles';

const MB = 1024 * 1024;
const log = Logger.create('CloudOriginals');
/** Refusals that hold for every file of the room: the pass stops and the window says why. */
const ROOM_WIDE = new Set(['not_in_cloud', 'originals_off', 'read_only', 'role', 'account_required', 'plan_required']);
export const UNREADABLE_HERE = 'This file cannot be read on this device. Allow folder access, or relink it.';
/**
 * Whether `error` concerns this one original only, and what its row says then. Null for what stops every file: a
 * refusal for the whole room, or no connection to the cloud (status 0).
 */
export function fileOnlyProblem(error: unknown): { sentence: string; access?: boolean } | null {
  if (error instanceof CloudMediaError) return error.status === 0 || ROOM_WIDE.has(error.reason) ? null : { sentence: error.message };
  const name = (error as { name?: unknown } | null)?.name;
  if (name === 'NotReadableError' || name === 'NotFoundError' || name === 'NotAllowedError' || name === 'SecurityError')
    return { sentence: UNREADABLE_HERE, access: true };
  return { sentence: 'The original could not go up because of an error on this device. It is tried again in the next pass.' };
}

/** Seals part `number` (from 1) of an original: `PART_BLOCKS` blocks, each on its own, back to back. */
export const sealPart = (file: Blob, fileKey: string, name: string, number: number): Promise<Uint8Array<ArrayBuffer>> =>
  sealPartBlocks(file, fileKey, name, number);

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
  for (const media of files) {
    const there = infos.get(media.id)?.original;
    if (there) updateUploadFile(media.id, { stage: 'done', original: true, done: sealedSize(there.size), total: sealedSize(there.size) });
  }
  const total = waiting.reduce((sum, media) => sum + sealedSize(media.file!.size), 0);
  const started = Date.now();
  let moved = 0;
  for (const [filesDone, media] of waiting.entries()) {
    try {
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
          await putCloudPart(room, name, number, await sealPartOffThread(file, info.fileKey, name, number));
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
    } catch (error) {
      // One file's problem stays with its row; only what concerns every file stops the pass.
      const why = fileOnlyProblem(error);
      if (!why) throw error;
      log.warn(`The original of ${media.name} did not go up`, error);
      updateUploadFile(media.id, { stage: 'skipped', problem: why.sentence, ...(why.access ? { access: true } : {}), left: undefined });
    }
  }
}
