import { prefersSoftwareTimelineCanvas } from '../../utils/canvasPlatform';
import { PREVIEW_BACKGROUND } from './previewTypes';

export const PREVIEW_ATLAS_WIDTH = 1024;
export const PREVIEW_ATLAS_HEIGHT = 512;
/** Already a multiple of the 256 bytes WebGPU requires per copied row. */
const BYTES_PER_ROW = PREVIEW_ATLAS_WIDTH * 4;

export interface PreviewTile { x: number; y: number; width: number; height: number }
/** `tile` takes one of the tiles passed to `read`. */
export interface PreviewAtlasPixels { tile(tile: PreviewTile): Promise<ImageBitmap>; close(): void }

/** Render target for one batch of thumbnails, and the way its pixels leave the GPU. */
export interface PreviewAtlasSurface {
  /** Target view for the next batch. */
  view(): GPUTextureView;
  /** Pixels of the batch whose render passes were submitted. */
  read(tiles: readonly PreviewTile[]): Promise<PreviewAtlasPixels>;
  dispose(): void;
}

/** GPU canvas transfer: no CPU copy, but Mesa can hand out blank bitmaps without any error. */
class CanvasAtlasSurface implements PreviewAtlasSurface {
  private canvas = new OffscreenCanvas(PREVIEW_ATLAS_WIDTH, PREVIEW_ATLAS_HEIGHT);
  private context: GPUCanvasContext;
  constructor(device: GPUDevice) {
    const context = this.canvas.getContext('webgpu');
    if (!context) throw new Error('Preview GPU canvas unavailable');
    context.configure({ device, format: 'rgba8unorm', alphaMode: 'premultiplied' });
    this.context = context;
  }
  view() { return this.context.getCurrentTexture().createView(); }
  async read(): Promise<PreviewAtlasPixels> {
    const atlas = this.canvas.transferToImageBitmap();
    return { tile: rect => createImageBitmap(atlas, rect.x, rect.y, rect.width, rect.height), close: () => atlas.close() };
  }
  dispose() { this.context.unconfigure(); }
}

/**
 * Cuts one tile out of the RGBA atlas bytes and lays it over the card background. The GPU canvas
 * path is blended as premultiplied pixels (rgb + background * (1 - alpha)); ImageData would be read
 * as straight alpha instead, so the same sum is done here and cards match on every platform.
 */
export function flattenPreviewTile(atlas: Uint8Array, bytesPerRow: number, rect: PreviewTile): Uint8ClampedArray<ArrayBuffer> {
  const pixels = new Uint8ClampedArray(rect.width * rect.height * 4);
  let write = 0;
  for (let y = 0; y < rect.height; y++) {
    let read = (rect.y + y) * bytesPerRow + rect.x * 4;
    for (let x = 0; x < rect.width; x++, read += 4, write += 4) {
      const uncovered = 1 - atlas[read + 3] / 255;
      pixels[write] = atlas[read] + PREVIEW_BACKGROUND.rgb[0] * uncovered;
      pixels[write + 1] = atlas[read + 1] + PREVIEW_BACKGROUND.rgb[1] * uncovered;
      pixels[write + 2] = atlas[read + 2] + PREVIEW_BACKGROUND.rgb[2] * uncovered;
      pixels[write + 3] = 255;
    }
  }
  return pixels;
}

/** Plain GPU texture read back through a mapped buffer (at most 2 MiB). No GPU canvas takes part. */
class ReadbackAtlasSurface implements PreviewAtlasSurface {
  private device: GPUDevice;
  private texture: GPUTexture;
  private buffer: GPUBuffer;
  constructor(device: GPUDevice) {
    this.device = device;
    this.texture = device.createTexture({ label: 'node-preview-atlas', size: [PREVIEW_ATLAS_WIDTH, PREVIEW_ATLAS_HEIGHT],
      format: 'rgba8unorm', usage: GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.COPY_SRC });
    this.buffer = device.createBuffer({ label: 'node-preview-readback', size: BYTES_PER_ROW * PREVIEW_ATLAS_HEIGHT,
      usage: GPUBufferUsage.COPY_DST | GPUBufferUsage.MAP_READ });
  }
  view() { return this.texture.createView(); }
  async read(tiles: readonly PreviewTile[]): Promise<PreviewAtlasPixels> {
    const rows = Math.max(...tiles.map(tile => tile.y + tile.height)), size = rows * BYTES_PER_ROW;
    const encoder = this.device.createCommandEncoder({ label: 'node-preview-readback' });
    encoder.copyTextureToBuffer({ texture: this.texture }, { buffer: this.buffer, bytesPerRow: BYTES_PER_ROW }, [PREVIEW_ATLAS_WIDTH, rows]);
    this.device.queue.submit([encoder.finish()]);
    await this.buffer.mapAsync(GPUMapMode.READ, 0, size);
    // Cut every tile before the first await: a device loss detaches the mapped memory, which then reads as black.
    const images = new Map<PreviewTile, ImageData>();
    try {
      const atlas = new Uint8Array(this.buffer.getMappedRange(0, size));
      for (const tile of tiles) images.set(tile, new ImageData(flattenPreviewTile(atlas, BYTES_PER_ROW, tile), tile.width, tile.height));
    } finally { this.buffer.unmap(); }
    return { tile: tile => createImageBitmap(images.get(tile)!), close: () => images.clear() };
  }
  dispose() { this.texture.destroy(); this.buffer.destroy(); }
}

export function createPreviewAtlasSurface(device: GPUDevice): PreviewAtlasSurface {
  return prefersSoftwareTimelineCanvas() || typeof OffscreenCanvas === 'undefined'
    ? new ReadbackAtlasSurface(device) : new CanvasAtlasSurface(device);
}
