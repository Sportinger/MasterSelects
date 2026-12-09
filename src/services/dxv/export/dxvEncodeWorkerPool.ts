// Round-robin worker pool for DXV frame packing during export. The GPU (or,
// without WebGPU, the worker itself) produces BC blocks; workers pad them to
// 16x16 and pack DXV 3 DXT1 or DXT5 frames. Session-owned runtime object, never
// stored durably.

import type {
  DxvEncodeFormat,
  DxvEncodeWorkerRequest,
  DxvEncodeWorkerResponse,
} from '../../../workers/dxvEncodeWorker';

interface PendingEntry {
  resolve: (frame: Uint8Array) => void;
  reject: (error: Error) => void;
}

export class DxvEncodeWorkerPool {
  private readonly workers: Worker[] = [];
  private readonly pending = new Map<number, PendingEntry>();
  private nextRequestId = 1;
  private nextWorker = 0;
  private disposed = false;

  private readonly format: DxvEncodeFormat;

  constructor(format: DxvEncodeFormat, workerCount?: number) {
    this.format = format;
    const hardware = typeof navigator !== 'undefined' ? navigator.hardwareConcurrency || 4 : 4;
    const count = Math.max(1, Math.min(4, workerCount ?? (hardware - 2)));
    for (let i = 0; i < count; i++) {
      const worker = new Worker(new URL('../../../workers/dxvEncodeWorker.ts', import.meta.url), {
        type: 'module',
        name: `dxv-encode-${i}`,
      });
      worker.onmessage = (event: MessageEvent<DxvEncodeWorkerResponse>) => {
        const response = event.data;
        const entry = this.pending.get(response.id);
        if (!entry) return;
        this.pending.delete(response.id);
        if (response.ok) entry.resolve(new Uint8Array(response.frame));
        else entry.reject(new Error(response.error));
      };
      worker.onerror = (event) => {
        this.failAll(new Error(`DXV encode worker error: ${event.message}`));
      };
      this.workers.push(worker);
    }
  }

  get workerCount(): number {
    return this.workers.length;
  }

  /** Pack BC blocks of the unpadded picture into a DXV frame. Transfers `blocks`. */
  packBlocks(blocks: Uint8Array, width: number, height: number): Promise<Uint8Array> {
    const buffer = blocks.byteOffset === 0 && blocks.byteLength === blocks.buffer.byteLength
      ? blocks.buffer
      : blocks.slice().buffer;
    return this.dispatch(
      { id: 0, kind: 'pack', format: this.format, blocks: buffer as ArrayBuffer, width, height },
      [buffer as ArrayBuffer],
    );
  }

  /** CPU fallback: compress RGBA pixels (BC1, or premultiplied BC3) and pack them. */
  encodeAndPack(pixels: Uint8Array, width: number, height: number): Promise<Uint8Array> {
    const copy = pixels.slice();
    return this.dispatch(
      { id: 0, kind: 'encode-pack', format: this.format, pixels: copy.buffer as ArrayBuffer, width, height },
      [copy.buffer as ArrayBuffer],
    );
  }

  private dispatch(request: DxvEncodeWorkerRequest, transfer: Transferable[]): Promise<Uint8Array> {
    if (this.disposed) return Promise.reject(new Error('DXV encode pool is disposed'));
    const id = this.nextRequestId++;
    const worker = this.workers[this.nextWorker];
    this.nextWorker = (this.nextWorker + 1) % this.workers.length;
    return new Promise<Uint8Array>((resolve, reject) => {
      this.pending.set(id, { resolve, reject });
      worker.postMessage({ ...request, id }, transfer);
    });
  }

  private failAll(error: Error): void {
    for (const entry of this.pending.values()) entry.reject(error);
    this.pending.clear();
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.failAll(new Error('DXV encode pool disposed'));
    for (const worker of this.workers) worker.terminate();
    this.workers.length = 0;
  }
}
