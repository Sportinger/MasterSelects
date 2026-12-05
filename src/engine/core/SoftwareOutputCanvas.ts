import { Logger } from '../../services/logger';
import { SoftwarePresentRgbaPass } from './softwarePresentRgba';
import {
  cancelSoftwarePaint,
  requestSoftwarePaint,
  type SoftwarePresentClient,
  type SoftwarePresentPriority,
} from './softwarePresentScheduler';

const log = Logger.create('SoftwareOutputCanvas');
const MAX_EDGE = 4096;
/**
 * Readbacks one canvas keeps queued on the GPU. With one, a frame rendered while the previous
 * readback was still running waited for it and was copied a whole readback later; with two,
 * every frame is copied right after its own render.
 */
const MAX_READBACKS_IN_FLIGHT = 2;

/** Strip WebGPU row padding and convert BGRA to the software canvas's RGBA layout. */
const LITTLE_ENDIAN = new Uint8Array(new Uint32Array([1]).buffer)[0] === 1;

/**
 * CPU fallback for presenting a BGRA readback when the GPU conversion pass is unavailable.
 * The normal path converts on the GPU (softwarePresentRgba) and paints the mapped buffer as is.
 */
export function softwareCanvasPixels(source: Uint8Array, width: number, height: number, bytesPerRow: number,
  bgra: boolean): Uint8ClampedArray<ArrayBuffer> {
  const pixels = new Uint8ClampedArray(width * height * 4);
  if (bgra && LITTLE_ENDIAN && source.byteOffset % 4 === 0 && bytesPerRow % 4 === 0) {
    // Copy and swap red/blue a whole pixel at a time.
    const sourceWords = new Uint32Array(source.buffer, source.byteOffset, Math.floor(source.byteLength / 4));
    const pixelWords = new Uint32Array(pixels.buffer);
    const wordsPerRow = bytesPerRow / 4;
    for (let y = 0; y < height; y++) {
      let read = y * wordsPerRow;
      let write = y * width;
      const end = write + width;
      while (write < end) {
        const value = sourceWords[read++];
        pixelWords[write++] = (value & 0xff00ff00) | ((value >>> 16) & 0xff) | ((value & 0xff) << 16);
      }
    }
    return pixels;
  }
  for (let y = 0; y < height; y++) {
    const row = source.subarray(y * bytesPerRow, y * bytesPerRow + width * 4);
    pixels.set(row, y * width * 4);
  }
  if (bgra) for (let i = 0; i < pixels.length; i += 4) {
    const blue = pixels[i]; pixels[i] = pixels[i + 2]; pixels[i + 2] = blue;
  }
  return pixels;
}

interface Readback {
  readonly buffer: GPUBuffer;
  readonly frame: number;
  readonly epoch: number;
  readonly width: number;
  readonly height: number;
  readonly bytesPerRow: number;
  /** True when the buffer holds RGBA bytes (converted on the GPU or an RGBA output). */
  readonly rgba: boolean;
}

export interface SoftwareOutputCanvasOptions {
  /** Primary canvases paint first in every frame; see softwarePresentScheduler. */
  presentPriority?: SoftwarePresentPriority;
}

/**
 * A GPU render target presented through a real main-thread 2D canvas on Linux/Mesa.
 * The renderer uses its normal output/slice passes; only final presentation reads back.
 *
 * Every frame is copied right after its render (up to MAX_READBACKS_IN_FLIGHT at once) into a
 * reused buffer. BGRA output is turned into RGBA on the GPU first, so the mapped buffer goes to
 * putImageData without a JavaScript pixel loop or a new array. Painting happens in the shared
 * animation-frame pass of softwarePresentScheduler: the newest finished frame, main preview first.
 * No GPU canvas or transferred OffscreenCanvas participates in screen composition.
 */
export class SoftwareOutputCanvas implements GPUCanvasContext, SoftwarePresentClient {
  readonly __brand = 'GPUCanvasContext' as const;
  readonly canvas: HTMLCanvasElement;
  presentPriority: SoftwarePresentPriority;
  private readonly paint: CanvasRenderingContext2D;
  private configuration: GPUCanvasConfigurationOut | null = null;
  private texture: GPUTexture | null = null;
  private rgbaPass: SoftwarePresentRgbaPass | null = null;
  private readonly freeBuffers: GPUBuffer[] = [];
  private readonly inFlight = new Set<GPUBuffer>();
  private ready: Readback | null = null;
  private epoch = 0;
  private frame = 0;
  private copyQueued = false;
  private copyPending = false;

  constructor(canvas: HTMLCanvasElement, options: SoftwareOutputCanvasOptions = {}) {
    this.canvas = canvas;
    this.presentPriority = options.presentPriority ?? 'primary';
    const paint = canvas.getContext('2d', { alpha: false, willReadFrequently: true });
    if (!paint) throw new Error('Software preview canvas is unavailable.');
    this.paint = paint;
  }

  setPresentPriority(priority: SoftwarePresentPriority): void {
    this.presentPriority = priority;
  }

  configure(configuration: GPUCanvasConfiguration): undefined {
    this.unconfigure();
    if (configuration.format !== 'bgra8unorm' && configuration.format !== 'rgba8unorm') {
      throw new Error('Software preview requires an 8-bit RGBA or BGRA output.');
    }
    // The GPU conversion pass samples BGRA output.
    const conversionUsage = configuration.format === 'bgra8unorm' ? GPUTextureUsage.TEXTURE_BINDING : 0;
    this.configuration = { ...configuration,
      usage: (configuration.usage ?? GPUTextureUsage.RENDER_ATTACHMENT) | GPUTextureUsage.COPY_SRC | conversionUsage,
      viewFormats: [...(configuration.viewFormats ?? [])], colorSpace: configuration.colorSpace ?? 'srgb',
      alphaMode: configuration.alphaMode ?? 'opaque' };
    // Created now, so the asynchronous pipeline is ready by the first frames.
    if (configuration.format === 'bgra8unorm') this.rgbaPass = new SoftwarePresentRgbaPass(configuration.device);
    const epoch = this.epoch;
    void configuration.device.lost?.then(() => { if (this.epoch === epoch) this.unconfigure(); });
    this.paint.fillStyle = '#000';
    this.paint.fillRect(0, 0, this.canvas.width, this.canvas.height);
    return undefined;
  }

  getConfiguration(): GPUCanvasConfigurationOut | null {
    return this.configuration ? { ...this.configuration, viewFormats: [...this.configuration.viewFormats] } : null;
  }

  getCurrentTexture(): GPUTexture {
    const configuration = this.configuration;
    if (!configuration) throw new Error('Software preview canvas is not configured.');
    const width = Math.max(1, Math.min(MAX_EDGE, this.canvas.width));
    const height = Math.max(1, Math.min(MAX_EDGE, this.canvas.height));
    if (this.canvas.width !== width) this.canvas.width = width;
    if (this.canvas.height !== height) this.canvas.height = height;
    if (!this.texture || this.texture.width !== width || this.texture.height !== height) {
      this.texture?.destroy();
      this.texture = configuration.device.createTexture({ label: 'software-preview-output', size: [width, height],
        format: configuration.format, usage: configuration.usage, viewFormats: configuration.viewFormats });
    }
    this.frame++;
    this.queueCopy();
    return this.texture;
  }

  private queueCopy(): void {
    if (this.copyQueued || !this.configuration) return;
    this.copyQueued = true;
    // getCurrentTexture runs during encoding. Defer the copy until its caller submits.
    queueMicrotask(() => {
      this.copyQueued = false;
      this.startReadback();
    });
  }

  private acquireBuffer(device: GPUDevice, size: number): GPUBuffer {
    while (this.freeBuffers.length > 0) {
      const buffer = this.freeBuffers.pop()!;
      if (buffer.size === size) return buffer;
      buffer.destroy();
    }
    return device.createBuffer({ label: 'software-preview-readback', size,
      usage: GPUBufferUsage.COPY_DST | GPUBufferUsage.MAP_READ });
  }

  private releaseBuffer(buffer: GPUBuffer, epoch: number): void {
    if (buffer.mapState === 'mapped') buffer.unmap();
    if (epoch !== this.epoch || this.freeBuffers.length >= MAX_READBACKS_IN_FLIGHT + 1) buffer.destroy();
    else this.freeBuffers.push(buffer);
  }

  private startReadback(): void {
    const configuration = this.configuration, texture = this.texture;
    if (!configuration || !texture) return;
    if (this.inFlight.size >= MAX_READBACKS_IN_FLIGHT) {
      this.copyPending = true;
      return;
    }
    this.copyPending = false;
    const { device } = configuration;
    const { width, height } = texture;
    const bytesPerRow = Math.ceil(width * 4 / 256) * 256;
    const epoch = this.epoch, frame = this.frame;
    let buffer: GPUBuffer | null = null;
    let rgba = configuration.format === 'rgba8unorm';
    try {
      buffer = this.acquireBuffer(device, bytesPerRow * height);
      const encoder = device.createCommandEncoder({ label: 'software-preview-copy' });
      let source = texture;
      const converted = rgba ? null : this.rgbaPass?.encode(encoder, texture);
      if (converted) { source = converted; rgba = true; }
      encoder.copyTextureToBuffer({ texture: source }, { buffer, bytesPerRow, rowsPerImage: height }, [width, height]);
      device.queue.submit([encoder.finish()]);
    } catch (error) {
      if (buffer) buffer.destroy();
      if (epoch === this.epoch && this.configuration) log.warn('Software preview readback failed', error);
      return;
    }
    const readback: Readback = { buffer, frame, epoch, width, height, bytesPerRow, rgba };
    this.inFlight.add(buffer);
    buffer.mapAsync(GPUMapMode.READ).then(
      () => this.finishReadback(readback),
      (error: unknown) => {
        this.inFlight.delete(readback.buffer);
        readback.buffer.destroy();
        if (readback.epoch === this.epoch && this.configuration) log.warn('Software preview presentation failed', error);
        this.continuePendingCopy();
      },
    );
  }

  private finishReadback(readback: Readback): void {
    this.inFlight.delete(readback.buffer);
    if (readback.epoch !== this.epoch || !this.configuration) {
      readback.buffer.destroy();
      return;
    }
    // Keep only the newest finished frame; an older one arriving late is dropped.
    if (this.ready && this.ready.frame > readback.frame) {
      this.releaseBuffer(readback.buffer, readback.epoch);
    } else {
      if (this.ready) this.releaseBuffer(this.ready.buffer, this.ready.epoch);
      this.ready = readback;
      requestSoftwarePaint(this);
    }
    this.continuePendingCopy();
  }

  private continuePendingCopy(): void {
    // A frame rendered while both readbacks were busy: copy the texture's newest content now.
    if (this.copyPending && this.configuration) this.startReadback();
  }

  /** Paints the newest finished readback (called by softwarePresentScheduler). */
  paintReadyFrame(): void {
    const readback = this.ready;
    this.ready = null;
    if (!readback) return;
    const configuration = this.configuration;
    try {
      if (!configuration || readback.epoch !== this.epoch || readback.buffer.mapState !== 'mapped'
        || readback.width !== this.canvas.width || readback.height !== this.canvas.height) return;
      const { width, height, bytesPerRow } = readback;
      const mapped = readback.buffer.getMappedRange();
      if (readback.rgba) {
        // The padded rows go to putImageData as they are; the dirty rectangle leaves out the padding.
        const image = new ImageData(new Uint8ClampedArray(mapped), bytesPerRow / 4, height, { colorSpace: configuration.colorSpace });
        this.paint.putImageData(image, 0, 0, 0, 0, width, height);
      } else {
        const pixels = softwareCanvasPixels(new Uint8Array(mapped), width, height, bytesPerRow, true);
        this.paint.putImageData(new ImageData(pixels, width, height, { colorSpace: configuration.colorSpace }), 0, 0);
      }
    } catch (error) {
      if (readback.epoch === this.epoch && this.configuration) log.warn('Software preview presentation failed', error);
    } finally {
      this.releaseBuffer(readback.buffer, readback.epoch);
    }
  }

  unconfigure(): undefined {
    this.epoch++;
    this.configuration = null;
    this.copyPending = false;
    cancelSoftwarePaint(this);
    this.texture?.destroy(); this.texture = null;
    this.rgbaPass?.destroy(); this.rgbaPass = null;
    if (this.ready) { this.ready.buffer.destroy(); this.ready = null; }
    for (const buffer of this.inFlight) buffer.destroy();
    this.inFlight.clear();
    for (const buffer of this.freeBuffers) buffer.destroy();
    this.freeBuffers.length = 0;
    return undefined;
  }
}

/** Sets the paint priority of a software-presented canvas context; other contexts ignore it. */
export function setSoftwarePresentPriority(context: GPUCanvasContext | null | undefined, priority: SoftwarePresentPriority): void {
  if (context instanceof SoftwareOutputCanvas) context.setPresentPriority(priority);
}
