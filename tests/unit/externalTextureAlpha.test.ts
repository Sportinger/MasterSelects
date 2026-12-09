import { beforeEach, describe, expect, it, vi } from 'vitest';
import { encodeImageDataToBlob, straightenExportAlpha } from '../../src/components/export/runners/runnerUtils';
import { guardGpuDevice } from '../../src/engine/core/gpuPipelineGuard';
import { collectParallelVideoFrame } from '../../src/engine/render/layerCollector/directVideoCollectors';
import {
  classifyExternalAlphaSample,
  externalTextureAlphaMode,
  measureExternalTextureAlpha,
  videoFrameFormatHasAlpha,
} from '../../src/engine/texture/externalTextureAlpha';
import { resetGpuUploadGuardForTests } from '../../src/engine/texture/gpuUploadGuard';
import { TextureManager } from '../../src/engine/texture/TextureManager';
import { installGpuConstants } from '../helpers/deviceBoundGpu';

class FakeFrame {
  displayWidth: number; displayHeight: number; codedWidth: number; codedHeight: number; timestamp = 0;
  format: VideoPixelFormat | null;
  constructor(width: number | HTMLVideoElement, height?: number | object, format?: VideoPixelFormat | null) {
    // new VideoFrame(video): the frame format of what the element plays.
    if (typeof width === 'object') {
      const video = width as HTMLVideoElement & { frameFormat: VideoPixelFormat | null };
      [width, height, format] = [video.videoWidth, video.videoHeight, video.frameFormat];
    }
    this.displayWidth = this.codedWidth = width;
    this.displayHeight = this.codedHeight = height as number;
    this.format = format ?? null;
  }
  close() {}
}

class FakeCanvas {
  width: number; height: number;
  constructor(width: number, height: number) { this.width = width; this.height = height; }
  getContext() {
    return {
      setTransform() {}, clearRect() {}, translate() {}, rotate() {}, drawImage() {},
      getImageData: (_x: number, _y: number, w: number, h: number) => ({ data: new Uint8ClampedArray(w * h * 4) }),
    };
  }
}

/** A device whose external-texture probe samples `probePixel` (or fails when null). */
function device(probePixel: number[] | null) {
  const native = { copy: vi.fn(), import: vi.fn(() => ({})), write: vi.fn() };
  const object = () => ({ createView: () => ({}), destroy: vi.fn(), getBindGroupLayout: () => ({}) });
  const gpu = {
    limits: { maxTextureDimension2D: 8192 },
    queue: { copyExternalImageToTexture: native.copy, writeTexture: native.write, submit: vi.fn() },
    importExternalTexture: native.import,
    createShaderModule: () => {
      if (!probePixel) throw new Error('shader refused');
      return {};
    },
    createRenderPipeline: object,
    createBindGroup: () => ({}),
    createSampler: () => ({}),
    createTexture: vi.fn(({ size }: { size: number[] }) => ({ width: size[0], height: size[1], createView: () => ({}), destroy: vi.fn() })),
    createBuffer: () => ({
      mapAsync: async () => {},
      getMappedRange: () => new Uint8Array([...(probePixel ?? [0, 0, 0, 0]), ...new Array(1020).fill(0)]).buffer,
      unmap: vi.fn(),
      destroy: vi.fn(),
    }),
    createCommandEncoder: () => ({
      beginRenderPass: () => ({ setPipeline() {}, setBindGroup() {}, draw() {}, end() {} }),
      copyTextureToBuffer() {},
      finish: () => ({}),
    }),
    addEventListener() {},
    lost: new Promise(() => {}),
  } as unknown as GPUDevice;
  guardGpuDevice(gpu, 'test');
  return { gpu, native };
}

const layerFor = (frame: FakeFrame) => ({ id: 'layer', effects: [], source: { videoFrame: frame, videoRotation: 0 } }) as never;
const collect = (gpu: GPUDevice, frame: FakeFrame) =>
  collectParallelVideoFrame(layerFor(frame), { textureManager: new TextureManager(gpu) } as never);

beforeEach(() => {
  installGpuConstants();
  vi.stubGlobal('VideoFrame', FakeFrame);
  vi.stubGlobal('OffscreenCanvas', FakeCanvas);
  vi.stubGlobal('ImageData', class {});
  sessionStorage.clear();
  resetGpuUploadGuardForTests();
});

describe('measuring how a device hands out external-texture alpha', () => {
  it('reads the test pixel as straight, premultiplied or unclear', () => {
    expect(classifyExternalAlphaSample([200, 100, 50, 128])).toBe('straight');
    expect(classifyExternalAlphaSample([199, 100, 50, 128])).toBe('straight');
    // Chrome on AMD RDNA 3 (Vulkan), 9.12.2026.
    expect(classifyExternalAlphaSample([100, 50, 25, 128])).toBe('premultiplied');
    expect(classifyExternalAlphaSample([0, 0, 0, 0])).toBe('unknown');
    expect(classifyExternalAlphaSample([150, 75, 37, 128])).toBe('unknown');
  });

  it('measures once per device and says so when it cannot', async () => {
    const premultiplied = device([100, 50, 25, 128]).gpu;
    expect(externalTextureAlphaMode(premultiplied)).toBe('unknown');
    await expect(measureExternalTextureAlpha(premultiplied)).resolves.toMatchObject({ mode: 'premultiplied', detail: expect.stringContaining('100,50,25,128') });
    expect(externalTextureAlphaMode(premultiplied)).toBe('premultiplied');
    await expect(measureExternalTextureAlpha(device(null).gpu)).resolves.toMatchObject({ mode: 'unknown', detail: expect.stringContaining('shader refused') });
  });

  it('names only formats with an alpha plane as alpha', () => {
    for (const format of ['RGBA', 'BGRA', 'I420A', 'I444AP10'] as VideoPixelFormat[]) expect(videoFrameFormatHasAlpha(format)).toBe(true);
    for (const format of ['I420', 'NV12', 'RGBX', 'BGRX', 'I444P10', null] as (VideoPixelFormat | null)[]) expect(videoFrameFormatHasAlpha(format)).toBe(false);
  });
});

describe('video frames with alpha on a device that premultiplies external textures', () => {
  it('copy alpha frames straight on the GPU, keep opaque frames on the unchanged zero-copy import', async () => {
    const { gpu, native } = device([100, 50, 25, 128]);
    await measureExternalTextureAlpha(gpu);
    native.import.mockClear();
    expect(collect(gpu, new FakeFrame(64, 32, 'I420'))).toMatchObject({ isVideo: true });
    expect(native.import).toHaveBeenCalledTimes(1);
    const alpha = new FakeFrame(64, 32, 'RGBA');
    expect(collect(gpu, alpha)).toMatchObject({ isVideo: false, sourceWidth: 64, sourceHeight: 32 });
    expect(native.import).toHaveBeenCalledTimes(1);
    expect(native.copy).toHaveBeenCalledWith({ source: alpha }, expect.anything(), [64, 32]);
  });

  it('import alpha frames zero-copy where the device keeps them straight', async () => {
    const { gpu, native } = device([200, 100, 50, 128]);
    await measureExternalTextureAlpha(gpu);
    native.import.mockClear();
    expect(collect(gpu, new FakeFrame(64, 32, 'RGBA'))).toMatchObject({ isVideo: true });
    expect(native.import).toHaveBeenCalledTimes(1);
    expect(native.copy).not.toHaveBeenCalled();
  });

  it('copy alpha frames while the device is unmeasured, never guessing straight', () => {
    const { gpu, native } = device([200, 100, 50, 128]);
    expect(collect(gpu, new FakeFrame(64, 32, 'BGRA'))).toMatchObject({ isVideo: false });
    expect(native.import).not.toHaveBeenCalled();
  });
});

describe('video elements on a device that premultiplies external textures', () => {
  const element = (frameFormat: VideoPixelFormat, src: string) => {
    const video = document.createElement('video');
    Object.defineProperties(video, {
      readyState: { value: 4 }, videoWidth: { value: 64 }, videoHeight: { value: 32 },
      currentSrc: { value: src }, frameFormat: { value: frameFormat },
    });
    return video;
  };

  it('copy a VP9 video with alpha (I420A), keep an opaque one (NV12) on the unchanged zero-copy import', async () => {
    const { gpu, native } = device([100, 50, 25, 128]);
    await measureExternalTextureAlpha(gpu);
    native.import.mockClear();
    const textures = new TextureManager(gpu);
    expect(textures.importVideoTexture(element('NV12', 'blob:opaque'))).not.toBeNull();
    expect(native.import).toHaveBeenCalledTimes(1);
    expect(textures.importVideoTexture(element('I420A', 'blob:alpha'))).toBeNull();
    expect(native.import).toHaveBeenCalledTimes(1);
  });
});

describe('export pixels for formats that keep alpha', () => {
  it('turn the premultiplied readback straight, leave opaque pixels bit for bit, and empty alpha black', () => {
    const pixels = new Uint8Array([
      12, 34, 56, 255, // opaque
      100, 50, 25, 128, // half: straight 199,100,50
      9, 9, 9, 0, // nothing left: transparent black
      1, 0, 0, 1, // tiny alpha
      130, 0, 0, 128, // rounding above alpha clamps
    ]);
    expect([...straightenExportAlpha(pixels)]).toEqual([12, 34, 56, 255, 199, 100, 50, 128, 0, 0, 0, 0, 255, 0, 0, 1, 255, 0, 0, 128]);
  });

  it('matte straight colour over black in BMP, which has no alpha', async () => {
    const image = { width: 2, height: 1, data: new Uint8ClampedArray([200, 100, 50, 128, 12, 34, 56, 255]) } as ImageData;
    const bmp = { id: 'bmp', label: 'BMP', mimeType: 'image/bmp', supportsAlpha: false, lossless: true };
    vi.stubGlobal('Blob', class { parts: ArrayBuffer[]; constructor(parts: ArrayBuffer[]) { this.parts = parts; } });
    const blob = await encodeImageDataToBlob(image, bmp, 1) as unknown as { parts: ArrayBuffer[] };
    const bytes = new Uint8Array(blob.parts[0]);
    expect([...bytes.slice(54, 60)]).toEqual([25, 50, 100, 56, 34, 12]);
  });

  it('round-trip every premultiplied value within one level', () => {
    for (let alpha = 1; alpha < 255; alpha += 7) {
      for (let colour = 0; colour < 256; colour += 5) {
        const premultiplied = Math.round((colour * alpha) / 255);
        const [straight] = straightenExportAlpha(new Uint8Array([premultiplied, 0, 0, alpha]));
        expect(Math.abs(Math.round((straight * alpha) / 255) - premultiplied)).toBeLessThanOrEqual(1);
      }
    }
  });
});
