import { afterEach, describe, expect, it, vi } from 'vitest';
import { StorageWorkerClient } from '../../src/services/project/repository/persistence/StorageWorkerClient';
import type { StorageEnvelope } from '../../src/services/project/repository/storageWorkerProtocol';

function setup() {
  const sent: StorageEnvelope[] = [];
  class WorkerStub {
    static instance: WorkerStub;
    onmessage?: (event: { data: unknown }) => void;
    onerror?: (event: { message: string }) => void;
    constructor() { WorkerStub.instance = this; }
    postMessage(message: StorageEnvelope) { sent.push(message); }
    terminate() {}
  }
  vi.stubGlobal('Worker', WorkerStub);
  const client = new StorageWorkerClient();
  function reply(index: number, data: unknown, ok = true) {
    const { requestId, sessionEpoch } = sent[index];
    WorkerStub.instance.onmessage!({ data: { requestId, sessionEpoch, ok, data,
      error: ok ? undefined : { code: 'corrupt', message: 'Bad hash' } } });
  }
  return { client, sent, reply, worker: WorkerStub.instance };
}

const ref = { hash: 'sha256:' + 'a'.repeat(64), length: 10 };
afterEach(() => vi.unstubAllGlobals());

describe('storage worker read pressure', () => {
  it('shares 372 overlapping reads, lets a save pass immediately and checks a later read again', async () => {
    const { client, sent, reply } = setup();
    const reads = Array.from({ length: 372 }, () => client.readBlob({ ...ref }));
    const saved = client.request({ type: 'view-flush', views: {} });
    expect(sent.map(m => m.request.type)).toEqual(['blob-read', 'view-flush']);
    reply(1, undefined);
    await saved;
    const blob = new Blob(['0123456789']);
    reply(0, blob);
    expect((await Promise.all(reads)).every(value => value === blob)).toBe(true);
    const later = client.readBlob(ref);
    expect(sent).toHaveLength(3);
    reply(2, null, false);
    await expect(later).rejects.toThrow('Bad hash');
  });

  it('bounds distinct reads, preserves MIME and length and frees slots after a failed verification', async () => {
    const { client, sent, reply } = setup();
    const a = client.readBlob(ref, 'audio/wav');
    const b = client.readBlob(ref, 'video/mp4');
    const c = client.readBlob({ ...ref, length: 11 }, 'audio/wav');
    expect(sent).toHaveLength(2);
    reply(0, null, false);
    await expect(a).rejects.toThrow('Bad hash');
    expect(sent[2].request).toMatchObject({ reference: { length: 11 } });
    reply(1, null);
    reply(2, null);
    await Promise.all([b, c]);
  });

  it('cancels a waiter independently and skips abandoned queued reads', async () => {
    const { client, sent, reply } = setup();
    const first = new AbortController(), last = new AbortController();
    const a = client.readBlob(ref, undefined, first.signal);
    const b = client.readBlob(ref);
    const c = client.readBlob({ ...ref, length: 20 });
    const d = client.readBlob({ ...ref, length: 30 }, undefined, last.signal);
    first.abort();
    last.abort();
    await expect(a).rejects.toMatchObject({ code: 'cancelled' });
    await expect(d).rejects.toMatchObject({ code: 'cancelled' });
    reply(0, null);
    reply(1, null);
    await Promise.all([b, c]);
    expect(sent).toHaveLength(2);
  });

  it('rejects waiting and active reads on worker failure', async () => {
    const { client, worker } = setup();
    const reads = [1, 2, 3].map(length => client.readBlob({ ...ref, length }));
    const results = Promise.allSettled(reads);
    worker.onerror!({ message: 'worker failed' });
    expect((await results).every(r => r.status === 'rejected')).toBe(true);
  });
});
