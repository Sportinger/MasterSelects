import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { SoftwareOutputCanvas, softwareCanvasPixels } from '../../src/engine/core/SoftwareOutputCanvas';
import {
  paintSoftwarePresentFrame,
  resetSoftwarePresentSchedulerForTests,
  SECONDARY_MAX_DEFER_MS,
} from '../../src/engine/core/softwarePresentScheduler';

const frames: FrameRequestCallback[] = [];

beforeEach(() => {
  resetSoftwarePresentSchedulerForTests();
  frames.length = 0;
  vi.stubGlobal('requestAnimationFrame', (callback: FrameRequestCallback) => { frames.push(callback); return frames.length; });
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('software presentation of GPU output', () => {
  it('copies odd-width padded BGRA rows with alpha and channel order intact', () => {
    const source = new Uint8Array(512).fill(99);
    source.set([3, 2, 1, 255, 30, 20, 10, 128], 0);
    source.set([6, 5, 4, 0, 60, 50, 40, 255], 256);
    expect([...softwareCanvasPixels(source, 2, 2, 256, true)])
      .toEqual([1, 2, 3, 255, 10, 20, 30, 128, 4, 5, 6, 0, 40, 50, 60, 255]);
    expect([...softwareCanvasPixels(source, 2, 1, 256, false)])
      .toEqual([3, 2, 1, 255, 30, 20, 10, 128]);
  });

  it('swaps channels the same way for a source that is not word aligned', () => {
    const backing = new Uint8Array(513).fill(99);
    const source = backing.subarray(1);
    source.set([3, 2, 1, 255, 30, 20, 10, 128], 0);
    source.set([6, 5, 4, 0, 60, 50, 40, 255], 256);
    expect([...softwareCanvasPixels(source, 2, 2, 256, true)])
      .toEqual([1, 2, 3, 255, 10, 20, 30, 128, 4, 5, 6, 0, 40, 50, 60, 255]);
  });

  interface FakeBuffer {
    size: number; mapState: string; data: Uint8Array;
    destroy: ReturnType<typeof vi.fn>; unmap: ReturnType<typeof vi.fn>;
    getMappedRange: () => ArrayBuffer; mapAsync: () => Promise<void>;
  }

  function fixture(options: { width?: number; conversion?: 'ready' | 'none'; priority?: 'primary' | 'secondary' } = {}) {
    vi.stubGlobal('GPUTextureUsage', { RENDER_ATTACHMENT: 16, COPY_SRC: 1, TEXTURE_BINDING: 4 });
    vi.stubGlobal('GPUBufferUsage', { COPY_DST: 8, MAP_READ: 1 });
    vi.stubGlobal('GPUMapMode', { READ: 1 });
    vi.stubGlobal('ImageData', class {
      constructor(public data: Uint8ClampedArray, public width: number, public height: number) {}
    });
    const paint = { fillRect: vi.fn(), putImageData: vi.fn(), fillStyle: '' };
    const canvas = document.createElement('canvas'); canvas.width = options.width ?? 2; canvas.height = 1;
    vi.spyOn(canvas, 'getContext').mockReturnValue(paint as unknown as CanvasRenderingContext2D);
    const maps: Array<() => void> = [];
    const buffers: FakeBuffer[] = [];
    const encoders: Array<{ beginRenderPass: ReturnType<typeof vi.fn>; copyTextureToBuffer: ReturnType<typeof vi.fn> }> = [];
    const pipeline = { getBindGroupLayout: () => ({}) };
    const device = {
      lost: new Promise(() => {}),
      queue: { submit: vi.fn() },
      createTexture: vi.fn(({ size, format }: { size: number[]; format: string }) => ({
        width: size[0], height: size[1], format, destroy: vi.fn(), createView: () => ({}),
      })),
      createShaderModule: vi.fn(() => ({})),
      createRenderPipelineAsync: vi.fn(() => (options.conversion === 'none' ? new Promise(() => {}) : Promise.resolve(pipeline))),
      createBindGroup: vi.fn(() => ({})),
      createCommandEncoder: vi.fn(() => {
        const pass = { setPipeline: vi.fn(), setBindGroup: vi.fn(), draw: vi.fn(), end: vi.fn() };
        const encoder = { beginRenderPass: vi.fn(() => pass), copyTextureToBuffer: vi.fn(), finish: () => ({}) };
        encoders.push(encoder);
        return encoder;
      }),
      createBuffer: vi.fn(({ size }: { size: number }) => {
        const data = new Uint8Array(size); data.set([0, 0, 255, 255, 0, 255, 0, 255]);
        const buffer: FakeBuffer = { size, mapState: 'unmapped', data, destroy: vi.fn(), getMappedRange: () => data.buffer,
          unmap: vi.fn(() => { buffer.mapState = 'unmapped'; }),
          mapAsync: () => new Promise<void>((resolve) => maps.push(() => { buffer.mapState = 'mapped'; resolve(); })) };
        buffers.push(buffer); return buffer;
      }),
    };
    const context = new SoftwareOutputCanvas(canvas, { presentPriority: options.priority });
    context.configure({ device: device as unknown as GPUDevice, format: 'bgra8unorm' });
    const tick = () => new Promise((resolve) => setTimeout(resolve, 0));
    /** One rendered frame: getCurrentTexture during encoding, then the caller's submit. */
    const renderFrame = async () => { context.getCurrentTexture(); await tick(); };
    const runFrame = () => { const pending = frames.splice(0); for (const callback of pending) callback(0); };
    return { context, canvas, device, paint, maps, buffers, encoders, tick, renderFrame, runFrame };
  }

  it('converts on the GPU and paints the mapped readback without a JavaScript pixel copy', async () => {
    const f = fixture({ width: 2 });
    await f.tick(); // conversion pipeline ready
    await f.renderFrame();
    expect(f.encoders[0].beginRenderPass).toHaveBeenCalledTimes(1);
    expect(f.encoders[0].copyTextureToBuffer).toHaveBeenCalledWith(
      { texture: expect.objectContaining({ format: 'rgba8unorm' }) },
      expect.objectContaining({ bytesPerRow: 256 }), [2, 1]);
    f.maps[0](); await f.tick();
    expect(f.paint.putImageData).not.toHaveBeenCalled(); // waits for the animation frame
    f.runFrame();
    expect(f.paint.putImageData).toHaveBeenCalledTimes(1);
    const [image, dx, dy, dirtyX, dirtyY, dirtyWidth, dirtyHeight] = f.paint.putImageData.mock.calls[0];
    // The padded row is painted as it is (64 pixels wide), clipped to the canvas by the dirty rectangle.
    expect(image.data.buffer).toBe(f.buffers[0].data.buffer);
    expect([image.width, image.height, dx, dy, dirtyX, dirtyY, dirtyWidth, dirtyHeight]).toEqual([64, 1, 0, 0, 0, 0, 2, 1]);
    expect(f.buffers[0].unmap).toHaveBeenCalled();
    f.context.unconfigure();
  });

  it('swaps on the CPU while the conversion pipeline is not ready', async () => {
    const f = fixture({ conversion: 'none' });
    await f.renderFrame();
    expect(f.encoders[0].beginRenderPass).not.toHaveBeenCalled();
    f.maps[0](); await f.tick(); f.runFrame();
    const [image] = f.paint.putImageData.mock.calls[0];
    expect([...image.data]).toEqual([255, 0, 0, 255, 0, 255, 0, 255]);
    f.context.unconfigure();
  });

  it('copies every frame right after its render, two at a time, and paints only the newest', async () => {
    const f = fixture();
    await f.tick();
    f.context.getCurrentTexture();
    expect(f.device.queue.submit).not.toHaveBeenCalled(); // deferred until the caller submits
    await f.tick();
    expect(f.device.queue.submit).toHaveBeenCalledTimes(1);
    await f.renderFrame();
    expect(f.device.queue.submit).toHaveBeenCalledTimes(2); // second frame copied at once
    await f.renderFrame(); // both readbacks busy: copied as soon as one finishes
    expect(f.device.queue.submit).toHaveBeenCalledTimes(2);
    f.maps[0](); f.maps[1](); await f.tick();
    expect(f.device.queue.submit).toHaveBeenCalledTimes(3);
    f.runFrame();
    expect(f.paint.putImageData).toHaveBeenCalledTimes(1); // two finished readbacks, one paint
    expect(f.paint.putImageData.mock.calls[0][0].data.buffer).toBe(f.buffers[1].data.buffer);
    f.maps[2](); await f.tick(); f.runFrame();
    expect(f.paint.putImageData).toHaveBeenCalledTimes(2);
    const buffersAfterWarmUp = f.device.createBuffer.mock.calls.length;
    for (let frame = 0; frame < 5; frame++) {
      await f.renderFrame(); f.maps.at(-1)!(); await f.tick(); f.runFrame();
    }
    expect(f.device.createBuffer).toHaveBeenCalledTimes(buffersAfterWarmUp); // readback buffers are reused
    expect(f.paint.putImageData).toHaveBeenCalledTimes(7);
    f.context.unconfigure();
  });

  it('does not paint an obsolete size or a retired GPU device', async () => {
    const f = fixture();
    await f.renderFrame();
    f.canvas.width = 3; f.context.getCurrentTexture();
    f.maps[0](); await f.tick(); f.runFrame();
    expect(f.paint.putImageData).not.toHaveBeenCalled();
    f.context.unconfigure(); f.maps[1](); await f.tick(); f.runFrame();
    expect(f.paint.putImageData).not.toHaveBeenCalled();
    expect(f.context.getConfiguration()).toBeNull();
    expect(() => f.context.getCurrentTexture()).toThrow('not configured');
    expect(f.buffers.every((buffer) => buffer.destroy.mock.calls.length > 0)).toBe(true);
  });

  it('paints the main preview first and lets a secondary panel wait while the frame is over budget', async () => {
    const primary = fixture({ priority: 'primary' });
    const secondary = fixture({ priority: 'secondary' });
    await primary.renderFrame(); await secondary.renderFrame();
    const order: string[] = [];
    let clock = 0;
    vi.spyOn(performance, 'now').mockImplementation(() => clock);
    primary.paint.putImageData.mockImplementation(() => { order.push('primary'); clock += 10; });
    secondary.paint.putImageData.mockImplementation(() => { order.push('secondary'); });
    secondary.maps[0](); primary.maps[0](); await primary.tick();
    paintSoftwarePresentFrame();
    expect(order).toEqual(['primary']);
    clock += 20;
    paintSoftwarePresentFrame(); // nothing for the primary: the secondary fits now
    expect(order).toEqual(['primary', 'secondary']);

    // A secondary frame is painted at the latest SECONDARY_MAX_DEFER_MS after it became ready.
    await primary.renderFrame(); await secondary.renderFrame();
    const readyAt = clock;
    secondary.maps[1](); primary.maps[1](); await primary.tick();
    paintSoftwarePresentFrame();
    expect(order.at(-1)).toBe('primary');
    clock = readyAt + SECONDARY_MAX_DEFER_MS;
    await primary.renderFrame(); primary.maps[2](); await primary.tick();
    paintSoftwarePresentFrame();
    expect(order.slice(-2)).toEqual(['primary', 'secondary']);
    primary.context.unconfigure(); secondary.context.unconfigure();
  });
});
