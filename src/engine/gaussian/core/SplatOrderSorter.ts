import { Logger } from '../../../services/logger';
import {
  buildSplatCenters,
  multiplyMat4ColumnMajor,
} from './splatOrderSortCore.ts';

const log = Logger.create('SplatOrderSorter');
const MATRIX_EPSILON = 0.0005;

interface SortedWorkerMessage {
  type: 'sorted';
  requestId: number;
  order: ArrayBuffer;
  count: number;
  sortTimeMs: number;
}

function hasMatrixChanged(a: Float32Array, b: Float32Array): boolean {
  for (let i = 0; i < 16; i += 1) {
    if (Math.abs(a[i] - b[i]) > MATRIX_EPSILON) {
      return true;
    }
  }
  return false;
}

/** View key of the editor's main output; other render targets (edit views, extra previews) pass their own. */
export const DEFAULT_SPLAT_SORT_VIEW = 'main';

/**
 * Sort state of one view of a scene. Every render target that shows the scene sorts for its own
 * camera into its own order buffer, so a front edit view never draws the order of the perspective
 * view (or the other way round) on a frame where both render the same clip.
 */
class SortChannel {
  readonly lastSubmittedMatrix = new Float32Array(16);
  readonly latestRequestedMatrix = new Float32Array(16);
  readonly pendingOrderMatrix = new Float32Array(16);
  pendingOrder: Uint32Array | null = null;
  pendingCount = 0;
  pendingRequestedCount = 0;
  lastSubmittedCount = 0;
  latestRequestedCount = 0;
  activeRequestId = 0;
  isSorting = false;
  sortedOnce = false;
  readonly orderBuffer: GPUBuffer;

  constructor(orderBuffer: GPUBuffer) {
    this.orderBuffer = orderBuffer;
  }
}

export class SplatOrderSorter {
  private readonly worker: Worker;
  private readonly device: GPUDevice;
  private readonly viewWorldMatrix = new Float32Array(16);
  private readonly clipId: string;
  private readonly splatCount: number;
  private readonly channels = new Map<string, SortChannel>();
  /** In-flight worker requests and the view each belongs to. */
  private readonly requestViews = new Map<number, string>();
  private nextRequestId = 1;
  private initialized = false;

  constructor(
    device: GPUDevice,
    clipId: string,
    data: Float32Array,
    splatCount: number,
    sourceIndices?: Uint32Array,
  ) {
    this.device = device;
    this.clipId = clipId;
    this.splatCount = splatCount;
    this.channel(DEFAULT_SPLAT_SORT_VIEW);
    this.worker = new Worker(new URL('./splatOrderSortWorker.ts', import.meta.url), {
      type: 'module',
      name: `splat-order-sorter-${clipId}`,
    });
    this.worker.addEventListener('message', this.handleWorkerMessage);
    this.worker.addEventListener('error', this.handleWorkerError);

    const centers = buildSplatCenters(data, splatCount, sourceIndices);
    this.worker.postMessage(
      {
        type: 'init',
        centers: centers.buffer,
        splatCount,
      },
      [centers.buffer],
    );
    this.initialized = true;
  }

  /** Order buffer of the main view. */
  get orderBuffer(): GPUBuffer {
    return this.channel(DEFAULT_SPLAT_SORT_VIEW).orderBuffer;
  }

  get hasSortedOrder(): boolean {
    return this.hasSortedOrderFor(DEFAULT_SPLAT_SORT_VIEW);
  }

  hasSortedOrderFor(viewKey: string): boolean {
    return this.channels.get(viewKey)?.sortedOnce ?? false;
  }

  /** Order buffer that `viewKey`'s sorts are written to (created on first use). */
  orderBufferFor(viewKey: string): GPUBuffer {
    return this.channel(viewKey).orderBuffer;
  }

  requestSort(
    viewMatrix: Float32Array,
    worldMatrix: Float32Array,
    requestedCount: number,
    viewKey: string = DEFAULT_SPLAT_SORT_VIEW,
  ): void {
    if (!this.initialized || requestedCount <= 1) {
      return;
    }

    const channel = this.channel(viewKey);
    multiplyMat4ColumnMajor(viewMatrix, worldMatrix, this.viewWorldMatrix);
    channel.latestRequestedMatrix.set(this.viewWorldMatrix);
    channel.latestRequestedCount = requestedCount;

    if (channel.pendingOrder) {
      const pendingIsCurrent = channel.pendingRequestedCount === requestedCount &&
        !hasMatrixChanged(channel.latestRequestedMatrix, channel.pendingOrderMatrix);
      if (pendingIsCurrent) {
        return;
      }
      this.recyclePendingOrder(channel);
    }

    if (channel.isSorting) {
      return;
    }

    if (
      channel.lastSubmittedCount === requestedCount &&
      channel.sortedOnce &&
      !hasMatrixChanged(this.viewWorldMatrix, channel.lastSubmittedMatrix)
    ) {
      return;
    }

    this.submitLatestRequest(viewKey, channel);
  }

  applyPending(queue: GPUQueue, viewKey: string = DEFAULT_SPLAT_SORT_VIEW): number {
    const channel = this.channels.get(viewKey);
    if (!channel?.pendingOrder) {
      return -1;
    }

    const order = channel.pendingOrder;
    const count = channel.pendingCount;
    if (count > 0) {
      queue.writeBuffer(channel.orderBuffer, 0, order.buffer as ArrayBuffer, order.byteOffset, count * 4);
    }
    this.recycleOrder(order);
    channel.pendingOrder = null;
    channel.pendingCount = 0;
    channel.pendingRequestedCount = 0;
    channel.sortedOnce = true;
    return count;
  }

  /** Drop a view's sort channel (its render target went away). The main view is kept. */
  releaseView(viewKey: string): void {
    if (viewKey === DEFAULT_SPLAT_SORT_VIEW) return;
    const channel = this.channels.get(viewKey);
    if (!channel) return;
    this.recyclePendingOrder(channel);
    this.channels.delete(viewKey);
    channel.orderBuffer.destroy();
  }

  destroy(): void {
    this.worker.removeEventListener('message', this.handleWorkerMessage);
    this.worker.removeEventListener('error', this.handleWorkerError);
    this.worker.terminate();
    for (const channel of this.channels.values()) channel.orderBuffer.destroy();
    this.channels.clear();
    this.requestViews.clear();
  }

  private channel(viewKey: string): SortChannel {
    let channel = this.channels.get(viewKey);
    if (!channel) {
      const label = viewKey === DEFAULT_SPLAT_SORT_VIEW ? this.clipId : `${this.clipId}:${viewKey}`;
      channel = new SortChannel(this.createInitialOrderBuffer(this.device, label, this.splatCount));
      this.channels.set(viewKey, channel);
    }
    return channel;
  }

  private submitLatestRequest(viewKey: string, channel: SortChannel): void {
    channel.lastSubmittedMatrix.set(channel.latestRequestedMatrix);
    channel.lastSubmittedCount = channel.latestRequestedCount;
    channel.isSorting = true;
    channel.activeRequestId = this.nextRequestId;
    this.requestViews.set(this.nextRequestId, viewKey);
    this.nextRequestId += 1;

    const matrixForWorker = channel.latestRequestedMatrix.slice();
    this.worker.postMessage(
      {
        type: 'sort',
        requestId: channel.activeRequestId,
        viewWorldMatrix: matrixForWorker.buffer,
        requestedCount: channel.latestRequestedCount,
      },
      [matrixForWorker.buffer],
    );
  }

  private recycleOrder(order: Uint32Array): void {
    const sourceBuffer = order.buffer as ArrayBuffer;
    this.worker.postMessage({ type: 'reuseOrder', order: sourceBuffer }, [sourceBuffer]);
  }

  private recyclePendingOrder(channel: SortChannel): void {
    if (!channel.pendingOrder) return;
    this.recycleOrder(channel.pendingOrder);
    channel.pendingOrder = null;
    channel.pendingCount = 0;
    channel.pendingRequestedCount = 0;
  }

  private createInitialOrderBuffer(device: GPUDevice, label: string, splatCount: number): GPUBuffer {
    const initialOrder = new Uint32Array(splatCount);
    for (let i = 0; i < splatCount; i += 1) {
      initialOrder[i] = i;
    }

    const buffer = device.createBuffer({
      size: Math.max(4, splatCount * 4),
      usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST,
      mappedAtCreation: true,
      label: `splat-worker-order-${label}`,
    });
    new Uint32Array(buffer.getMappedRange()).set(initialOrder);
    buffer.unmap();
    return buffer;
  }

  private readonly handleWorkerMessage = (event: MessageEvent<SortedWorkerMessage>): void => {
    const message = event.data;
    if (message.type !== 'sorted') {
      return;
    }

    const order = new Uint32Array(message.order);
    const viewKey = this.requestViews.get(message.requestId);
    this.requestViews.delete(message.requestId);
    const channel = viewKey === undefined ? undefined : this.channels.get(viewKey);
    if (!channel || message.requestId !== channel.activeRequestId) {
      this.recycleOrder(order);
      return;
    }

    channel.isSorting = false;
    const resultIsStale = channel.latestRequestedCount !== channel.lastSubmittedCount ||
      hasMatrixChanged(channel.latestRequestedMatrix, channel.lastSubmittedMatrix);
    if (resultIsStale) {
      this.recycleOrder(order);
      this.submitLatestRequest(viewKey!, channel);
      log.debug('Discarded stale worker sort result', {
        clipId: this.clipId,
        viewKey,
        requestId: message.requestId,
      });
      return;
    }

    channel.pendingOrder = order;
    channel.pendingCount = message.count;
    channel.pendingRequestedCount = channel.lastSubmittedCount;
    channel.pendingOrderMatrix.set(channel.lastSubmittedMatrix);
    log.debug('Worker sort completed', {
      clipId: this.clipId,
      viewKey,
      requestId: message.requestId,
      count: message.count,
      sortTimeMs: message.sortTimeMs.toFixed(1),
    });
  };

  private readonly handleWorkerError = (event: ErrorEvent): void => {
    for (const channel of this.channels.values()) channel.isSorting = false;
    this.requestViews.clear();
    log.warn('Worker sort failed', {
      clipId: this.clipId,
      message: event.message,
    });
  };
}
