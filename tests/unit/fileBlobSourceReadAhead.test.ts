// Production 3.4.4 (Linux, Chrome): an HEVC clip whose file could no longer be read logged "HEVC provider error:
// network error" and, in addition, an unhandled rejection "TypeError: network error" without a stack. It came
// from mediabunny's BlobSource: a worker that only read ahead rethrows its read failure because nobody waits
// for its bytes. FileBlobSource keeps that failure a warning and still fails the read that needs the bytes.
import { afterEach, describe, expect, it } from 'vitest';
import { BlobSource } from 'mediabunny';
import { FILE_BLOB_SOURCE_GUARDS_READ_AHEAD, FileBlobSource } from '../../src/services/mediaRuntime/fileBlobSource';
import { Logger } from '../../src/services/logger';

/** A file that became unreadable on disk after it was picked: every read fails like Chrome's. */
class UnreadableFile extends Blob {
  override slice(): Blob { return new UnreadableFile(['x'.repeat(64)]); }
  override stream(): ReadableStream<Uint8Array<ArrayBuffer>> {
    return new ReadableStream({ pull(controller) { controller.error(new TypeError('network error')); } });
  }
  override arrayBuffer(): Promise<ArrayBuffer> { return Promise.reject(new TypeError('network error')); }
}

interface Orchestrator {
  fileSize: number | null;
  createWorker(start: number, target: number): { running: boolean; pendingSlices: unknown[] };
  runWorker(worker: { running: boolean }): void;
}
const orchestratorOf = (source: BlobSource) => (source as unknown as { _orchestrator: Orchestrator })._orchestrator;

const unhandled: unknown[] = [];
const onUnhandled = (reason: unknown) => { unhandled.push(reason); };
const settle = () => new Promise(resolve => setTimeout(resolve, 20));

afterEach(() => {
  process.off('unhandledRejection', onUnhandled);
  unhandled.length = 0;
  Logger.clear();
});

describe('FileBlobSource', () => {
  it('still finds the mediabunny read worker it guards (fails after a mediabunny update renamed it)', () => {
    expect(FILE_BLOB_SOURCE_GUARDS_READ_AHEAD).toBe(true);
    expect(new FileBlobSource(new Blob(['a']))).toBeInstanceOf(BlobSource);
  });

  it('turns a failed read-ahead into a warning instead of an unhandled rejection', async () => {
    process.prependListener('unhandledRejection', onUnhandled);
    const source = new FileBlobSource(new UnreadableFile(['x'.repeat(64)]));
    const orchestrator = orchestratorOf(source);
    orchestrator.fileSize = 64;
    const readAhead = orchestrator.createWorker(0, 32);
    orchestrator.runWorker(readAhead);
    await settle();
    expect(unhandled).toEqual([]);
    expect(readAhead.running).toBe(false);
    const warning = Logger.getBuffer('WARN').find(entry => entry.module === 'FileBlobSource');
    expect(warning?.data).toMatchObject({ name: 'TypeError', message: 'network error' });
  });

  it('fails the read that needs the bytes with the real error', async () => {
    const source = new FileBlobSource(new UnreadableFile(['x'.repeat(64)]));
    orchestratorOf(source).fileSize = 64;
    const read = (source as unknown as { _read(start: number, end: number): Promise<unknown> })._read(0, 16);
    await expect(Promise.resolve(read)).rejects.toThrow('network error');
  });
});
