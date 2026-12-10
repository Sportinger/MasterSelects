import { File as NodeFile } from 'node:buffer';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { BLOCK, PART_BLOCKS, SEALED_BLOCK, sealedSize, partSize } from '../../src/collab/media/cloudFormat';
import { openBlocks, sealPartBlocks } from '../../src/collab/media/cloudBlocks';
import { createRoomKey } from '../../src/collab/room/seal';

const fileKey = createRoomKey(), name = 'n'.repeat(43);
const plain = Uint8Array.from({ length: 3 * BLOCK + 77 }, (_, index) => (index * 7) % 251);
const file = new NodeFile([plain], 'take.wav') as unknown as Blob;
const load = async () => {
  vi.resetModules();
  return import('../../src/services/collab/media/cloudSealWorker');
};

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('sealing and opening originals off the main thread', () => {
  it('seals block by block what opens again, and finds a changed block', async () => {
    const sealed = await sealPartBlocks(file, fileKey, name, 1);
    expect(sealed.length).toBe(partSize(sealedSize(plain.length), 1));
    const opened = await openBlocks(fileKey, name, 0, sealed);
    expect(opened!.reduce((sum, block) => sum + block.length, 0)).toBe(plain.length);
    expect(opened![3]).toEqual(plain.subarray(3 * BLOCK));
    sealed[SEALED_BLOCK + 50] ^= 1;
    expect(await openBlocks(fileKey, name, 0, sealed)).toBeNull();
    expect(PART_BLOCKS).toBeGreaterThan(3);
  });

  it('hands the work to the worker and takes its answer', async () => {
    const jobs: string[] = [];
    class FakeWorker {
      onmessage: ((event: { data: unknown }) => void) | null = null;
      onerror: ((event: { message: string }) => void) | null = null;
      postMessage(job: { id: number; seal?: { file: Blob; fileKey: string; name: string; number: number } }) {
        jobs.push(job.seal ? 'seal' : 'open');
        const { file: part, fileKey: key, name: object, number } = job.seal!;
        void sealPartBlocks(part, key, object, number).then(bytes => this.onmessage?.({ data: { id: job.id, bytes } }));
      }
      terminate() {}
    }
    vi.stubGlobal('Worker', FakeWorker);
    const { sealPartOffThread } = await load();
    const sealed = await sealPartOffThread(file, fileKey, name, 1);
    expect(jobs).toEqual(['seal']);
    expect((await openBlocks(fileKey, name, 0, sealed))![0]).toEqual(plain.subarray(0, BLOCK));
  });

  it('seals and sends a part in the worker, so its bytes never pass the main thread', async () => {
    const puts: { url: string; size: number }[] = [];
    vi.stubGlobal('fetch', vi.fn(async (url: string, init: RequestInit) => {
      puts.push({ url, size: (init.body as Uint8Array).length });
      return url.includes('part=2') ? Response.json({ error: 'room_full' }, { status: 402 }) : new Response(null, { status: 200 });
    }));
    const answers: unknown[] = [];
    vi.stubGlobal('self', { postMessage: (answer: unknown) => answers.push(answer) });
    vi.resetModules();
    await import('../../src/workers/cloudSeal.worker');
    const handle = (globalThis as unknown as { self: { onmessage: (event: { data: unknown }) => Promise<void> } }).self.onmessage;
    await handle({ data: { id: 1, seal: { file, fileKey, name, number: 1, put: 'https://x.test/media?name=n&part=1' } } });
    await handle({ data: { id: 2, seal: { file, fileKey, name, number: 1, put: 'https://x.test/media?name=n&part=2' } } });
    expect(puts.map(put => put.size)).toEqual([partSize(sealedSize(plain.length), 1), partSize(sealedSize(plain.length), 1)]);
    expect(answers).toEqual([{ id: 1, sent: { status: 200 } }, { id: 2, sent: { status: 402, reason: 'room_full' } }]);

    // The main thread side turns the answer into the cloud's refusal, as when it sent the part itself.
    class SendingWorker {
      onmessage: ((event: { data: unknown }) => void) | null = null;
      onerror: unknown = null;
      postMessage(job: { id: number; seal: { put: string } }) {
        const sent = job.seal.put.includes('part=2') ? { status: 402, reason: 'room_full' } : { status: 200 };
        queueMicrotask(() => this.onmessage?.({ data: { id: job.id, sent } }));
      }
      terminate() {}
    }
    vi.stubGlobal('Worker', SendingWorker);
    const { putPartOffThread } = await load();
    const room = { roomId: 'r' } as never;
    await expect(putPartOffThread(room, file, fileKey, name, 1)).resolves.toBeUndefined();
    await expect(putPartOffThread(room, file, fileKey, name, 2)).rejects.toMatchObject({ reason: 'room_full', status: 402 });
  });

  it('falls back to short slices on the main thread when the worker fails, and says so', async () => {
    class BrokenWorker {
      onmessage: unknown = null;
      onerror: ((event: { message: string }) => void) | null = null;
      postMessage() {
        queueMicrotask(() => this.onerror?.({ message: 'boom' }));
      }
      terminate() {}
    }
    vi.stubGlobal('Worker', BrokenWorker);
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const { sealPartOffThread } = await load();
    const sealed = await sealPartOffThread(file, fileKey, name, 1);
    expect((await openBlocks(fileKey, name, 0, sealed))![1]).toEqual(plain.subarray(BLOCK, 2 * BLOCK));
    expect(warn.mock.calls.some(args => args.join(' ').includes('seal worker failed'))).toBe(true);
  });

  it('gives the browser its turn between blocks once a slice is used up', async () => {
    vi.stubGlobal('Worker', undefined);
    let clock = 0;
    vi.spyOn(performance, 'now').mockImplementation(() => (clock += 5));
    const { openBlocksOffThread, sealPartOffThread } = await load();
    let turns = 0;
    const count = () => {
      turns++;
      setTimeout(count, 0);
    };
    setTimeout(count, 0);
    const sealed = await sealPartOffThread(file, fileKey, name, 1);
    const sealedTurns = turns;
    expect(sealedTurns).toBeGreaterThan(0);
    expect((await openBlocksOffThread(fileKey, name, 0, sealed))![2]).toEqual(plain.subarray(2 * BLOCK, 3 * BLOCK));
    expect(turns).toBeGreaterThan(sealedTurns);
  });
});
