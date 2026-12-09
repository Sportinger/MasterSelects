import { afterEach, describe, expect, it, vi } from 'vitest';
import { WebGPUContext } from '../../src/engine/core/WebGPUContext';
import { requestEditorDevice } from '../../src/engine/core/gpuDeviceRequest';

const log = vi.hoisted(() => ({ debug: vi.fn(), info: vi.fn(), warn: vi.fn(), error: vi.fn() }));
vi.mock('../../src/services/logger', () => ({ Logger: { create: vi.fn(() => log) } }));

// Production a70cf2b1db26 (Windows Chrome 146-158): the first adapter advertised shader-f16 and
// 2 GiB buffers, the browser refused both, and every device taken from that adapter afterwards
// was lost within seconds. Chromium/Dawn consumes an adapter with its first requestDevice, also a
// refused one; this adapter behaves like that.
interface FakeAdapter extends GPUAdapter { requests: number }

function device(lostMessage?: string): GPUDevice {
  const lost = lostMessage
    ? Promise.resolve({ reason: 'destroyed', message: lostMessage } as GPUDeviceLostInfo)
    : new Promise<GPUDeviceLostInfo>(() => {});
  return { lost, destroy: vi.fn() } as unknown as GPUDevice;
}

function dawnAdapter({ stale = false, refuseAll = false } = {}): FakeAdapter {
  const adapter = {
    requests: 0,
    features: new Set(stale ? ['shader-f16'] : []),
    limits: { maxTextureDimension2D: 16384, maxStorageBufferBindingSize: 2147483644, maxBufferSize: 2147483648 },
    requestDevice: vi.fn(async (descriptor?: GPUDeviceDescriptor) => {
      adapter.requests += 1;
      if (adapter.requests > 1) return device('Device was destroyed.');
      if (refuseAll) throw new DOMException('Device creation failed', 'OperationError');
      if (stale && [...(descriptor?.requiredFeatures ?? [])].includes('shader-f16')) {
        throw new TypeError("Failed to execute 'requestDevice' on 'GPUAdapter': Unsupported feature: shader-f16");
      }
      return device();
    }),
  };
  return adapter as unknown as FakeAdapter;
}

function installGpu(requestAdapter: () => Promise<GPUAdapter | null>): void {
  Object.defineProperty(navigator, 'gpu', {
    configurable: true,
    value: { requestAdapter, getPreferredCanvasFormat: () => 'rgba8unorm' },
  });
}

const originalGpu = navigator.gpu;
afterEach(() => {
  vi.useRealTimers();
  vi.clearAllMocks();
  Object.defineProperty(navigator, 'gpu', { configurable: true, value: originalGpu });
});

describe('device requests never reuse a consumed adapter', () => {
  it('takes a fresh adapter after the browser refused what the first one advertised', async () => {
    const adapters = [dawnAdapter({ stale: true }), dawnAdapter()];
    const requestAdapter = vi.fn(async () => adapters.shift() ?? dawnAdapter());
    installGpu(requestAdapter);
    const context = new WebGPUContext();
    const lost = vi.fn();
    context.onDeviceLost(lost);

    expect(await context.initialize()).toBe(true);
    await new Promise(resolve => setTimeout(resolve, 0));

    expect(lost).not.toHaveBeenCalled();
    expect(requestAdapter).toHaveBeenCalledTimes(2);
    expect(requestAdapter).toHaveBeenNthCalledWith(2, { powerPreference: 'high-performance' });
    expect(log.warn).toHaveBeenCalledWith('Requested a fresh GPU adapter for the next device request', { request: 1, step: 'with limits' });
  });

  it('walks the fallbacks with one adapter per request', async () => {
    // Full limits, then no limits, are refused without naming a reason; the bare request works.
    const used: FakeAdapter[] = [];
    const next = () => {
      const adapter = dawnAdapter({ refuseAll: used.length < 2 });
      adapter.features.add('timestamp-query' as never);
      used.push(adapter);
      return adapter;
    };
    const first = next();
    const fresh = async () => next();
    const result = await requestEditorDevice(first, () => 0, fresh);

    expect(result?.adapter).toBe(used.at(-1));
    expect(used.map(adapter => adapter.requests)).toEqual([1, 1, 1]);
  });
});

describe('recovery waits longer when the device is lost soon after it was created', () => {
  function installLosable() {
    const losers: ((info: GPUDeviceLostInfo) => void)[] = [];
    const requestAdapter = vi.fn(async () => {
      const adapter = dawnAdapter();
      adapter.requestDevice = vi.fn(async () => {
        const created = device();
        Object.defineProperty(created, 'lost', { value: new Promise(resolve => { losers.push(resolve); }) });
        return created;
      });
      return adapter;
    });
    installGpu(requestAdapter);
    return { requestAdapter, losers };
  }

  it('waits a second before the first attempt after an early loss', async () => {
    vi.useFakeTimers();
    const { requestAdapter, losers } = installLosable();
    const context = new WebGPUContext();
    await context.initialize();
    losers[0]({ reason: 'unknown', message: 'A valid external Instance reference no longer exists.' } as GPUDeviceLostInfo);
    await vi.advanceTimersByTimeAsync(900);
    expect(requestAdapter).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(200);
    expect(requestAdapter).toHaveBeenCalledTimes(2);
    expect(context.initialized).toBe(true);
    expect(log.warn).toHaveBeenCalledWith(
      'GPU device lost soon after it was created; waiting longer before each recovery attempt',
      expect.objectContaining({ delaysMs: [1_000, 3_000, 6_000] }),
    );
  });

  it('keeps the short wait for a device that ran for a while', async () => {
    vi.useFakeTimers();
    const { requestAdapter, losers } = installLosable();
    const context = new WebGPUContext();
    await context.initialize();
    await vi.advanceTimersByTimeAsync(31_000);
    losers[0]({ reason: 'unknown', message: 'driver reset' } as GPUDeviceLostInfo);
    await vi.advanceTimersByTimeAsync(150);
    expect(requestAdapter).toHaveBeenCalledTimes(2);
    expect(context.initialized).toBe(true);
  });
});
