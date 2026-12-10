import { openBlocks, sealPartBlocks } from '../../../collab/media/cloudBlocks';
import type { CloudSealJob } from '../../../workers/cloudSeal.worker';
import { Logger } from '../../logger';
import { CloudMediaError, cloudPartUrl, putCloudPart, type CloudRoom } from './cloudMediaClient';

/**
 * Sealing a part of an original (64 MB) or opening a window read back takes the CPU for a while. It runs in one
 * worker, so the editor keeps playing while media go into the cloud or come out of it. Where no worker starts (an old
 * browser, a test), the main thread does it in slices of at most `SLICE_MS`, giving the browser its turn between them,
 * and says so once in the log.
 */
const log = Logger.create('CloudSeal');
export const SLICE_MS = 8;

type Answer = {
  id: number;
  bytes?: Uint8Array<ArrayBuffer>;
  blocks?: Uint8Array<ArrayBuffer>[] | null;
  sent?: { status: number; reason?: string };
  error?: string;
};
let worker: Worker | null = null,
  broken = false,
  nextId = 0;
const waiting = new Map<number, { resolve(answer: Answer): void; reject(error: Error): void }>();

function startWorker(): Worker | null {
  if (worker || broken) return worker;
  if (typeof Worker === 'undefined') {
    broken = true;
    log.info('No worker in this environment: sealing runs on the main thread in short slices');
    return null;
  }
  try {
    worker = new Worker(new URL('../../../workers/cloudSeal.worker.ts', import.meta.url), { type: 'module', name: 'cloud-seal' });
  } catch (error) {
    broken = true;
    log.warn('The cloud seal worker did not start: sealing runs on the main thread in short slices', error);
    return null;
  }
  worker.onmessage = ({ data }: MessageEvent<Answer>) => {
    const job = waiting.get(data.id);
    waiting.delete(data.id);
    if (data.error) job?.reject(new Error(data.error));
    else job?.resolve(data);
  };
  worker.onerror = event => {
    log.warn('The cloud seal worker failed: sealing runs on the main thread from now on', event.message);
    broken = true;
    worker?.terminate();
    worker = null;
    for (const job of waiting.values()) job.reject(new Error('The cloud seal worker failed'));
    waiting.clear();
  };
  return worker;
}

function ask(job: Omit<CloudSealJob, 'id'>, transfer: Transferable[] = []): Promise<Answer> | null {
  const running = startWorker();
  if (!running) return null;
  const id = ++nextId;
  return new Promise((resolve, reject) => {
    waiting.set(id, { resolve, reject });
    running.postMessage({ ...job, id }, transfer);
  });
}

/** Gives the browser its turn once `SLICE_MS` of work went by: an input, a frame of playback. */
export function sliceTimer(): () => Promise<void> | void {
  let since = performance.now();
  return () => {
    if (performance.now() - since < SLICE_MS) return;
    return new Promise<void>(resolve => {
      const scheduler = (globalThis as { scheduler?: { yield?: () => Promise<void> } }).scheduler;
      if (scheduler?.yield) void scheduler.yield().then(resolve);
      else setTimeout(resolve, 0);
    }).then(() => {
      since = performance.now();
    });
  };
}

/** Part `number` of the original `file`, sealed off the main thread. */
export async function sealPartOffThread(file: Blob, fileKey: string, name: string, number: number): Promise<Uint8Array<ArrayBuffer>> {
  const answer = ask({ seal: { file, fileKey, name, number } });
  if (answer) {
    try {
      return (await answer).bytes!;
    } catch (error) {
      if (!broken) throw error;
    }
  }
  return sealPartBlocks(file, fileKey, name, number, sliceTimer());
}

/**
 * Seals part `number` of `file` and sends it to the cloud, both in the worker: the 64 MB never pass the main thread.
 * Throws the cloud's refusal like `putCloudPart`. Without a worker, it seals in slices and sends from here.
 */
export async function putPartOffThread(room: CloudRoom, file: Blob, fileKey: string, name: string, number: number): Promise<void> {
  const answer = ask({ seal: { file, fileKey, name, number, put: cloudPartUrl(room, name, number) } });
  if (answer) {
    let sent: Answer['sent'];
    try {
      sent = (await answer).sent;
    } catch (error) {
      if (!broken) throw error;
    }
    if (sent) {
      if (sent.reason === undefined && sent.status >= 200 && sent.status < 300) return;
      throw new CloudMediaError(sent.reason ?? 'failed', sent.status);
    }
  }
  await putCloudPart(room, name, number, await sealPartBlocks(file, fileKey, name, number, sliceTimer()));
}

/** Sealed blocks from `first` on, opened off the main thread; null when one was changed on the way. */
export async function openBlocksOffThread(fileKey: string, name: string, first: number, bytes: Uint8Array<ArrayBuffer>) {
  // The bytes move to the worker; a copy stays for the main thread in case the worker fails on the way.
  const copy = bytes.slice(), answer = ask({ open: { fileKey, name, first, bytes: copy } }, [copy.buffer]);
  if (answer) {
    try {
      return (await answer).blocks ?? null;
    } catch (error) {
      if (!broken) throw error;
    }
  }
  return openBlocks(fileKey, name, first, bytes, sliceTimer());
}
