import { afterEach, describe, expect, it, vi } from 'vitest';

import { SplatOrderSorter } from '../../src/engine/gaussian/core/SplatOrderSorter';

class FakeWorker {
  static instances: FakeWorker[] = [];

  readonly messages: unknown[] = [];
  private messageListener: ((event: MessageEvent) => void) | null = null;

  constructor() {
    FakeWorker.instances.push(this);
  }

  addEventListener(type: string, listener: EventListener): void {
    if (type === 'message') {
      this.messageListener = listener as (event: MessageEvent) => void;
    }
  }

  removeEventListener(): void {}
  terminate(): void {}

  postMessage(message: unknown): void {
    this.messages.push(message);
  }

  emitSorted(requestId: number, order: Uint32Array): void {
    this.messageListener?.({
      data: {
        type: 'sorted',
        requestId,
        order: order.buffer,
        count: order.length,
        sortTimeMs: 4,
      },
    } as MessageEvent);
  }
}

function matrixWithTranslation(x: number): Float32Array {
  return new Float32Array([
    1, 0, 0, 0,
    0, 1, 0, 0,
    0, 0, 1, 0,
    x, 0, 0, 1,
  ]);
}

describe('SplatOrderSorter', () => {
  afterEach(() => {
    FakeWorker.instances = [];
    vi.unstubAllGlobals();
  });

  it('discards a completed sort when the edit transform moved again', () => {
    vi.stubGlobal('Worker', FakeWorker);
    vi.stubGlobal('GPUBufferUsage', { STORAGE: 1, COPY_DST: 2 });

    const mapped = new ArrayBuffer(12);
    const orderBuffer = {
      destroy: vi.fn(),
      getMappedRange: () => mapped,
      unmap: vi.fn(),
    };
    const device = {
      createBuffer: vi.fn(() => orderBuffer),
    } as unknown as GPUDevice;
    const queue = { writeBuffer: vi.fn() } as unknown as GPUQueue;
    const splatData = new Float32Array(3 * 14);
    const sorter = new SplatOrderSorter(device, 'clip-splat', splatData, 3);
    const worker = FakeWorker.instances[0];
    const view = matrixWithTranslation(0);
    const firstWorld = matrixWithTranslation(0);
    const latestWorld = matrixWithTranslation(2);

    sorter.requestSort(view, firstWorld, 3);
    sorter.requestSort(view, latestWorld, 3);
    worker.emitSorted(1, new Uint32Array([2, 1, 0]));

    expect(sorter.applyPending(queue)).toBe(-1);
    expect(queue.writeBuffer).not.toHaveBeenCalled();
    expect(worker.messages).toEqual(expect.arrayContaining([
      expect.objectContaining({ type: 'sort', requestId: 2, requestedCount: 3 }),
    ]));

    worker.emitSorted(2, new Uint32Array([1, 2, 0]));
    sorter.requestSort(view, latestWorld, 3);

    expect(sorter.applyPending(queue)).toBe(3);
    expect(queue.writeBuffer).toHaveBeenCalledTimes(1);
  });

  it('sorts every view into its own order buffer, so edit views never draw another camera\'s order', () => {
    vi.stubGlobal('Worker', FakeWorker);
    vi.stubGlobal('GPUBufferUsage', { STORAGE: 1, COPY_DST: 2 });

    const buffers: Array<{ label?: string; destroy: ReturnType<typeof vi.fn> }> = [];
    const device = {
      createBuffer: vi.fn((descriptor: { label?: string }) => {
        const buffer = { label: descriptor.label, destroy: vi.fn(), getMappedRange: () => new ArrayBuffer(12), unmap: vi.fn() };
        buffers.push(buffer);
        return buffer;
      }),
    } as unknown as GPUDevice;
    const queue = { writeBuffer: vi.fn() } as unknown as GPUQueue;
    const sorter = new SplatOrderSorter(device, 'clip-splat', new Float32Array(3 * 14), 3);
    const worker = FakeWorker.instances[0];
    const world = matrixWithTranslation(0);

    // Both views render on the same frame; each keeps its own request in flight.
    sorter.requestSort(matrixWithTranslation(0), world, 3);
    sorter.requestSort(matrixWithTranslation(5), world, 3, 'edit-front');
    const sorts = worker.messages.filter((message): message is { type: 'sort'; requestId: number } =>
      (message as { type?: string }).type === 'sort');
    expect(sorts.map(message => message.requestId)).toEqual([1, 2]);

    worker.emitSorted(2, new Uint32Array([2, 1, 0]));
    expect(sorter.applyPending(queue)).toBe(-1);
    expect(sorter.hasSortedOrder).toBe(false);
    expect(sorter.applyPending(queue, 'edit-front')).toBe(3);
    expect(sorter.hasSortedOrderFor('edit-front')).toBe(true);
    const frontBuffer = sorter.orderBufferFor('edit-front');
    expect(frontBuffer).not.toBe(sorter.orderBuffer);
    expect(queue.writeBuffer).toHaveBeenLastCalledWith(frontBuffer, 0, expect.anything(), 0, 12);

    worker.emitSorted(1, new Uint32Array([0, 1, 2]));
    expect(sorter.applyPending(queue)).toBe(3);
    expect(queue.writeBuffer).toHaveBeenLastCalledWith(sorter.orderBuffer, 0, expect.anything(), 0, 12);

    // A closed view frees its buffer; the main view's order stays.
    sorter.releaseView('edit-front');
    expect((frontBuffer as unknown as { destroy: ReturnType<typeof vi.fn> }).destroy).toHaveBeenCalledTimes(1);
    expect(sorter.hasSortedOrderFor('edit-front')).toBe(false);
    sorter.releaseView('main');
    expect(sorter.hasSortedOrder).toBe(true);
  });
});
