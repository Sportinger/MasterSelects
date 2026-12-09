import { beforeEach, describe, expect, it, vi } from 'vitest';
import { guardGpuDevice } from '../../src/engine/core/gpuPipelineGuard';
import { requestEditorDevice } from '../../src/engine/core/gpuDeviceRequest';
import { collectParallelVideoFrame } from '../../src/engine/render/layerCollector/directVideoCollectors';
import { getCopiedHtmlVideoPreviewFrame } from '../../src/engine/render/htmlVideoPreviewFallback';
import { TextureManager } from '../../src/engine/texture/TextureManager';
import { LastFrameCache } from '../../src/engine/texture/scrubbingCache/lastFrameCache';
import { getGpuUploadNotices, noteGpuImportFailure, resetGpuUploadGuardForTests } from '../../src/engine/texture/gpuUploadGuard';
import { installGpuConstants } from '../helpers/deviceBoundGpu';

// Production, Linux Vulkan: the browser could not import its own video frames; the device died.
const IMPORT_FAILURE = 'Requested allocation size (8355840) is smaller than the image requires (8847360).\n'
  + ' - While importing MemoryServiceImplementationOpaqueFD';

const drawn: unknown[][] = [];
class FakeCanvas {
  width: number; height: number;
  constructor(width: number, height: number) { this.width = width; this.height = height; }
  getContext() {
    return {
      setTransform() {}, clearRect() {}, translate() {}, rotate: (angle: number) => drawn.push(['rotate', angle]),
      drawImage: (...args: unknown[]) => drawn.push(args.slice(1)),
      getImageData: (_x: number, _y: number, w: number, h: number) => ({ data: new Uint8ClampedArray(w * h * 4) }),
    };
  }
}
class FakeFrame {
  displayWidth: number; displayHeight: number; codedWidth: number; codedHeight: number; timestamp = 0;
  constructor(width: number, height: number) { this.displayWidth = this.codedWidth = width; this.displayHeight = this.codedHeight = height; }
}

function device(limit = 64) {
  let lose!: (info: { message: string; reason: string }) => void;
  let uncaptured: ((event: unknown) => void) | undefined;
  const native = { copy: vi.fn(), import: vi.fn(() => ({})), write: vi.fn() };
  const gpu = {
    limits: { maxTextureDimension2D: limit },
    queue: { copyExternalImageToTexture: native.copy, writeTexture: native.write },
    importExternalTexture: native.import,
    createTexture: vi.fn(({ size, format }: { size: { width: number; height: number } | number[]; format: string }) => {
      const [width, height] = Array.isArray(size) ? size : [size.width, size.height];
      return { width, height, format, createView: () => ({ width, height }), destroy: vi.fn() };
    }),
    addEventListener: (_type: string, listener: (event: unknown) => void) => { uncaptured = listener; },
    lost: new Promise(resolve => { lose = resolve; }),
  } as unknown as GPUDevice;
  guardGpuDevice(gpu, 'test');
  return { gpu, native, lose, uncaptured: (message: string) => uncaptured?.({ error: { message } }) };
}

const layerFor = (frame: FakeFrame, videoRotation = 0) => ({ id: 'layer', effects: [], source: { videoFrame: frame, videoRotation } }) as never;
const collect = (gpu: GPUDevice, frame: FakeFrame, rotation = 0) =>
  collectParallelVideoFrame(layerFor(frame, rotation), { textureManager: new TextureManager(gpu) } as never);

beforeEach(() => {
  installGpuConstants();
  vi.stubGlobal('OffscreenCanvas', FakeCanvas);
  vi.stubGlobal('VideoFrame', FakeFrame);
  vi.stubGlobal('ImageData', class {});
  sessionStorage.clear();
  resetGpuUploadGuardForTests();
  drawn.length = 0;
});

describe('sources beyond the device texture limit', () => {
  it('never reach the native import or copy and are drawn smaller, at their original layout size', () => {
    const { gpu, native } = device();
    const data = collect(gpu, new FakeFrame(162, 80));
    expect(data).toMatchObject({ isVideo: false, sourceWidth: 162, sourceHeight: 80, textureView: { width: 64, height: 31 } });
    const image = { naturalWidth: 128, naturalHeight: 32, width: 128, height: 32 } as HTMLImageElement;
    expect(new TextureManager(gpu).createImageTexture(image)).toMatchObject({ width: 64, height: 16 });
    expect(native.import).not.toHaveBeenCalled();
    expect(native.copy).not.toHaveBeenCalled();
    expect(native.write).toHaveBeenCalledTimes(2);
    expect(getGpuUploadNotices().join()).toContain('162 x 80');
  });

  it('copy an oversized video element instead of importing it', () => {
    const { gpu, native } = device();
    const cache = new LastFrameCache(gpu);
    const video = { videoWidth: 128, videoHeight: 64, readyState: 4, currentTime: 1 } as HTMLVideoElement;
    expect(getCopiedHtmlVideoPreviewFrame(video, cache as never, 1)).toMatchObject({ width: 128, height: 64, view: { width: 64, height: 32 } });
    expect(native.copy).not.toHaveBeenCalled();
  });

  it('leave normal sources on the zero-copy path', () => {
    const { gpu, native } = device();
    expect(collect(gpu, new FakeFrame(64, 32))).toMatchObject({ isVideo: true });
    expect(native.import).toHaveBeenCalledTimes(1);
    expect(getGpuUploadNotices()).toEqual([]);
  });
});

describe('a browser that cannot import its own shared images', () => {
  it.each(['device loss', 'validation error'])('copies frames after a %s, on the next device and after a reload', async kind => {
    const first = device();
    expect(collect(first.gpu, new FakeFrame(32, 16))).toMatchObject({ isVideo: true });
    if (kind === 'device loss') first.lose({ message: IMPORT_FAILURE, reason: 'unknown' }); else first.uncaptured(IMPORT_FAILURE);
    await Promise.resolve(); await Promise.resolve();
    expect(getGpuUploadNotices()).toHaveLength(1);

    resetGpuUploadGuardForTests(); // a reload keeps only sessionStorage
    const second = device();
    expect(collect(second.gpu, new FakeFrame(32, 16), 90)).toMatchObject({ isVideo: false, textureView: { width: 16, height: 32 } });
    expect(drawn).toContainEqual(['rotate', Math.PI / 2]);
    second.gpu.queue.copyExternalImageToTexture({ source: new FakeFrame(8, 8) as never },
      { texture: { format: 'rgba8unorm' } as GPUTexture }, [8, 8]);
    expect(second.native.import).not.toHaveBeenCalled();
    expect(second.native.copy).not.toHaveBeenCalled();
    expect(second.native.write).toHaveBeenCalledTimes(2);
  });

  it('ignores unrelated GPU errors', () => {
    expect(noteGpuImportFailure('Device was destroyed.')).toBe(false);
  });
});

it('gives up only the limit and feature the browser refuses by name', async () => {
  const requestDevice = vi.fn(async ({ requiredFeatures, requiredLimits }: { requiredFeatures: string[]; requiredLimits: Record<string, number> }) => {
    if (requiredFeatures.includes('shader-f16')) throw new TypeError("Failed to execute 'requestDevice' on 'GPUAdapter': Unsupported feature: shader-f16");
    if (requiredLimits.maxStorageBufferBindingSize > 1073741824) {
      throw new Error('Required limit (2147483644) is greater than the supported limit (1073741824).');
    }
    return { destroy() {} } as unknown as GPUDevice;
  });
  const adapter = () => ({
    features: new Set(['shader-f16', 'timestamp-query']),
    limits: { maxTextureDimension2D: 16384, maxStorageBufferBindingSize: 2147483644, maxBufferSize: 2147483648 },
    requestDevice,
  } as unknown as GPUAdapter);
  await requestEditorDevice(adapter(), () => 0, async () => adapter());
  expect(requestDevice).toHaveBeenLastCalledWith({
    requiredFeatures: ['timestamp-query'],
    requiredLimits: { maxTextureDimension2D: 16384, maxStorageBufferBindingSize: 1073741824, maxBufferSize: 2147483648 },
  });
});
