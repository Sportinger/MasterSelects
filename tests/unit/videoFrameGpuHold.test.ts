import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { guardGpuDevice } from '../../src/engine/core/gpuPipelineGuard';
import { resetGpuUploadGuardForTests } from '../../src/engine/texture/gpuUploadGuard';

/** A surface of a hardware decoder's pool: free for the next picture once every frame on it is closed. */
class Surface {
  refs = 0;
  picture: string;
  constructor(picture: string) { this.picture = picture; }
  decodeNext(picture: string): boolean {
    if (this.refs > 0) return false;
    this.picture = picture;
    return true;
  }
}
class PoolFrame {
  displayWidth = 16; displayHeight = 16; codedWidth = 16; codedHeight = 16;
  closed = false;
  surface: Surface;
  constructor(surface: Surface) { this.surface = surface; surface.refs += 1; }
  clone() {
    if (this.closed) throw new DOMException('closed', 'InvalidStateError');
    return new PoolFrame(this.surface);
  }
  close() { if (!this.closed) { this.closed = true; this.surface.refs -= 1; } }
}

/** Queue whose work runs only when the test says so, like a GPU that is behind. */
function slowGpu() {
  let recorded: Surface[] = [];
  const queued: (() => void)[] = [];
  const read: string[] = [];
  const gpu = {
    limits: { maxTextureDimension2D: 64 },
    queue: {
      writeTexture: vi.fn(),
      submit: () => {
        const surfaces = recorded;
        recorded = [];
        queued.push(() => { for (const surface of surfaces) read.push(surface.picture); });
      },
      copyExternalImageToTexture: ({ source }: { source: PoolFrame }) => {
        const { surface } = source;
        queued.push(() => { read.push(surface.picture); });
      },
      onSubmittedWorkDone: () => new Promise<void>(resolve => { queued.push(resolve); }),
    },
    importExternalTexture: ({ source }: { source: PoolFrame }) => { recorded.push(source.surface); return {}; },
    addEventListener() {},
    lost: new Promise(() => {}),
  };
  const device = guardGpuDevice(gpu as unknown as GPUDevice, 'test');
  const settle = async () => { for (let i = 0; i < 5; i += 1) await Promise.resolve(); };
  return {
    device, read, settle,
    finish: async () => { await settle(); for (const run of queued.splice(0)) run(); await settle(); },
  };
}
const importFrame = (device: GPUDevice, frame: PoolFrame) =>
  device.importExternalTexture({ source: frame as unknown as VideoFrame });

beforeEach(() => {
  vi.stubGlobal('VideoFrame', PoolFrame);
  sessionStorage.clear();
  resetGpuUploadGuardForTests();
});
afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); });

describe('decoded frames stay alive until the GPU has read them', () => {
  // HEVC exports on Windows showed a later picture: the owner closes a frame right after the submit.
  it('an imported frame closed after the submit still shows its own picture', async () => {
    const { device, read, settle, finish } = slowGpu();
    const surface = new Surface('picture 1'), frame = new PoolFrame(surface);
    importFrame(device, frame);
    device.queue.submit([]);
    frame.close();
    await settle();
    expect(surface.decodeNext('picture 10')).toBe(false);
    await finish();
    expect(read).toEqual(['picture 1']);
    expect(surface.decodeNext('picture 10')).toBe(true);
  });

  it('a submit of other work in between does not release the frame early', async () => {
    const { device, read, settle, finish } = slowGpu();
    const other = new Surface('other'), surface = new Surface('picture 1');
    const frames = [new PoolFrame(other), new PoolFrame(surface)];
    importFrame(device, frames[0]);
    device.queue.submit([]);
    importFrame(device, frames[1]);
    device.queue.submit([]);
    for (const frame of frames) frame.close();
    await settle();
    expect(surface.decodeNext('picture 10')).toBe(false);
    await finish();
    expect(read).toEqual(['other', 'picture 1']);
    expect([other.refs, surface.refs]).toEqual([0, 0]);
  });

  it('a frame copied into a texture is held until the copy ran', async () => {
    const { device, read, finish } = slowGpu();
    const surface = new Surface('picture 1'), frame = new PoolFrame(surface);
    device.queue.copyExternalImageToTexture({ source: frame as unknown as VideoFrame },
      { texture: {} as GPUTexture }, { width: 16, height: 16 });
    frame.close();
    expect(surface.decodeNext('picture 10')).toBe(false);
    await finish();
    expect(read).toEqual(['picture 1']);
    expect(surface.refs).toBe(0);
  });

  it('an import that is never submitted gives its surface back', async () => {
    vi.useFakeTimers();
    const { device, finish } = slowGpu();
    const surface = new Surface('picture 1'), frame = new PoolFrame(surface);
    importFrame(device, frame);
    frame.close();
    expect(surface.refs).toBe(1);
    vi.advanceTimersByTime(1000);
    await finish();
    expect(surface.refs).toBe(0);
  });
});
