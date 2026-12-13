import { RepositoryError } from '../contracts';
import type { StorageRequest } from '../storageWorkerProtocol';

type Read = Extract<StorageRequest, { type: 'blob-read' }>;
type Result = Blob | null;
interface Job {
  controller: AbortController;
  request: Read;
  listeners: Set<(result: { value: Result } | { error: unknown }) => void>;
}

// A timeline can ask for the same large waveform hundreds of times before
// its first read completes. Each worker read verifies the entire blob. Share
// only overlapping reads within this session, never cache a previous result.
export class StorageBlobReads {
  private readonly jobs = new Map<string, Job>();
  private readonly waiting = new Map<string, Job>();
  private running = 0;

  private readonly send: (request: Read, signal: AbortSignal) => Promise<Result>;

  constructor(send: (request: Read, signal: AbortSignal) => Promise<Result>) {
    this.send = send;
  }

  read(request: Read, signal?: AbortSignal): Promise<Result> {
    const cancelled = () => new RepositoryError('cancelled', 'Project storage request cancelled');
    if (signal?.aborted) return Promise.reject(cancelled());
    const key = JSON.stringify([request.reference.hash, request.reference.length, request.mimeType ?? null]);
    let current = this.jobs.get(key);
    if (!current) {
      current = { controller: new AbortController(), request, listeners: new Set() };
      this.jobs.set(key, current);
      this.waiting.set(key, current);
    }
    const job = current;
    return new Promise((resolve, reject) => {
      const abort = () => {
        job.listeners.delete(finish);
        reject(cancelled());
        if (job.listeners.size === 0) {
          this.jobs.delete(key);
          this.waiting.delete(key);
          job.controller.abort();
        }
      };
      const finish = (result: { value: Result } | { error: unknown }) => {
        signal?.removeEventListener('abort', abort);
        if ('error' in result) reject(result.error);
        else resolve(result.value);
      };
      job.listeners.add(finish);
      signal?.addEventListener('abort', abort, { once: true });
      this.pump();
    });
  }

  private pump(): void {
    // Limit expensive whole-blob reads only. Publications, view writes and
    // control messages still go directly to the worker.
    while (this.running < 2 && this.waiting.size) {
      const [key, job] = this.waiting.entries().next().value!;
      this.waiting.delete(key);
      this.running++;
      void this.run(key, job);
    }
  }

  private async run(key: string, job: Job): Promise<void> {
    try {
      const value = await this.send(job.request, job.controller.signal);
      for (const finish of job.listeners) finish({ value });
    } catch (error) {
      for (const finish of job.listeners) finish({ error });
    } finally {
      if (this.jobs.get(key) === job) this.jobs.delete(key);
      this.running--;
      this.pump();
    }
  }
}
