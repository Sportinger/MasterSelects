// Texture creation and caching for images and video frames

import { Logger } from '../../services/logger';
import { copyVideoFrameUpright, fitTextureSize, mustCopyVideo } from './gpuUploadGuard';
import { getCanvasVersion } from '../../services/canvasVersion';
import {
  getCanvasSourceSize,
  getTextCanvasFrame,
  getTextCanvasTextureRect,
  type NormalizedTextureRect,
} from '../../services/text/textCanvasFrameRegistry';

const log = Logger.create('TextureManager');

function isDynamicCanvas(canvas: HTMLCanvasElement): boolean {
  return Boolean(canvas.dataset.masterselectsDynamic);
}

// Text and solid runtimes bump the canvas version on every draw. Other dynamic
// canvases may be redrawn in place without a version and must still upload.
function isVersionedCanvas(canvas: HTMLCanvasElement): boolean {
  return canvas.dataset.masterselectsDynamic === 'text' || canvas.dataset.masterselectsDynamic === 'solid';
}

export class TextureManager {
  private device: GPUDevice;

  // Cached image textures (created from HTMLImageElement)
  private imageTextures: Map<HTMLImageElement, GPUTexture> = new Map();

  // Cached canvas textures (created from HTMLCanvasElement - for text clips)
  // Canvas reference changes when text properties change, so caching by reference is safe
  private canvasTextures: Map<HTMLCanvasElement, GPUTexture> = new Map();
  private canvasTextureSizes: Map<HTMLCanvasElement, { width: number; height: number }> = new Map();
  private canvasTextureVersions: Map<HTMLCanvasElement, string> = new Map();
  // Source-sized copies of cropped text rasters, built only for passes that need them.
  private expandedCanvasTextures: Map<HTMLCanvasElement, { texture: GPUTexture; view: GPUTextureView; key: string }> = new Map();

  // Cached image texture views
  private cachedImageViews: Map<GPUTexture, GPUTextureView> = new Map();

  // Reusable dynamic textures keyed by layer ID (for NativeDecoder frames)
  private dynamicTextures: Map<string, { texture: GPUTexture; view: GPUTextureView; width: number; height: number }> = new Map();

  // Video frame textures (rendered from external textures)
  private videoFrameTextures: Map<string, GPUTexture> = new Map();
  private videoFrameViews: Map<string, GPUTextureView> = new Map();
  // Upright copies of decoded frames this device cannot import, by layer key
  private copiedVideoFrames: Map<string, { texture: GPUTexture; view: GPUTextureView; frame: VideoFrame | null; usedAt: number }> = new Map();
  private externalTextureImportFailureAt = new WeakMap<object, number>();

  constructor(device: GPUDevice) {
    this.device = device;
  }

  private shouldLogExternalTextureImportFailure(source: object): boolean {
    const now = performance.now();
    const lastFailureAt = this.externalTextureImportFailureAt.get(source) ?? 0;
    if (now - lastFailureAt < 2000) {
      return false;
    }
    this.externalTextureImportFailureAt.set(source, now);
    return true;
  }

  // Create GPU texture from HTMLImageElement
  createImageTexture(image: HTMLImageElement): GPUTexture | null {
    // Use naturalWidth/naturalHeight for images not added to DOM (like proxy frames)
    const width = image.naturalWidth || image.width;
    const height = image.naturalHeight || image.height;

    if (width === 0 || height === 0) return null;

    // Check cache first
    const cached = this.imageTextures.get(image);
    if (cached) return cached;

    try {
      const size = fitTextureSize(this.device, width, height);
      const texture = this.device.createTexture({
        size,
        format: 'rgba8unorm',
        usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST | GPUTextureUsage.RENDER_ATTACHMENT,
      });

      this.device.queue.copyExternalImageToTexture(
        { source: image },
        { texture },
        size
      );

      this.imageTextures.set(image, texture);
      return texture;
    } catch (e) {
      log.error('Failed to create image texture', e);
      return null;
    }
  }

  // Create GPU texture from HTMLCanvasElement (for text clips)
  // Cached by canvas reference - text clips create new canvas when properties change
  createCanvasTexture(canvas: HTMLCanvasElement): GPUTexture | null {
    const width = canvas.width;
    const height = canvas.height;

    if (width === 0 || height === 0) return null;

    // Check cache first
    const cached = this.canvasTextures.get(canvas);
    if (cached) {
      const cachedSize = this.canvasTextureSizes.get(canvas);
      if (cachedSize?.width !== width || cachedSize?.height !== height) {
        this.removeCanvasTexture(canvas);
      } else {
        if (!isDynamicCanvas(canvas)) {
          return cached;
        }

        if (isVersionedCanvas(canvas) && this.canvasTextureVersions.get(canvas) === getCanvasVersion(canvas)) {
          return cached;
        }

        if (this.updateCanvasTexture(canvas)) {
          return cached;
        }

        this.removeCanvasTexture(canvas);
      }
    }

    try {
      const size = fitTextureSize(this.device, width, height);
      const texture = this.device.createTexture({
        size,
        format: 'rgba8unorm',
        usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST | GPUTextureUsage.RENDER_ATTACHMENT,
      });

      this.device.queue.copyExternalImageToTexture(
        { source: canvas },
        { texture },
        size
      );

      this.canvasTextures.set(canvas, texture);
      this.canvasTextureSizes.set(canvas, { width, height });
      this.canvasTextureVersions.set(canvas, getCanvasVersion(canvas));
      return texture;
    } catch (e) {
      log.error('Failed to create canvas texture', e);
      return null;
    }
  }

  // Re-upload canvas content to an existing cached GPU texture
  // Used when canvas pixels changed (e.g. text re-rendered) but reference is the same
  updateCanvasTexture(canvas: HTMLCanvasElement): boolean {
    const size = fitTextureSize(this.device, canvas.width, canvas.height);
    if (size.width === 0 || size.height === 0) return false;

    const texture = this.canvasTextures.get(canvas);
    if (!texture) return false;

    try {
      this.device.queue.copyExternalImageToTexture(
        { source: canvas },
        { texture },
        size
      );
      this.canvasTextureVersions.set(canvas, getCanvasVersion(canvas));
      return true;
    } catch (e) {
      log.error('Failed to update canvas texture', e);
      return false;
    }
  }

  /**
   * Texture data for a canvas layer source. A cropped text raster keeps its small
   * texture and reports where it sits inside its composition-sized source.
   */
  createCanvasSourceTexture(canvas: HTMLCanvasElement): {
    textureView: GPUTextureView;
    sourceWidth: number;
    sourceHeight: number;
    textureRect?: NormalizedTextureRect;
    expandTextureToSource?: () => GPUTextureView | null;
  } | null {
    const texture = this.createCanvasTexture(canvas);
    if (!texture) return null;
    const { width, height } = getCanvasSourceSize(canvas);
    const textureRect = getTextCanvasTextureRect(canvas);
    return {
      textureView: this.getImageView(texture),
      sourceWidth: width,
      sourceHeight: height,
      ...(textureRect
        ? { textureRect, expandTextureToSource: () => this.getSourceSizedCanvasTextureView(canvas) }
        : {}),
    };
  }

  /** Composition-sized pixels of a canvas source; cropped text is placed at its offset. */
  getSourceSizedCanvasTextureView(canvas: HTMLCanvasElement): GPUTextureView | null {
    const frame = getTextCanvasFrame(canvas);
    if (!frame) {
      const texture = this.createCanvasTexture(canvas);
      return texture ? this.getImageView(texture) : null;
    }
    const key = `${getCanvasVersion(canvas)}:${frame.x},${frame.y},${canvas.width}x${canvas.height}:${frame.frameWidth}x${frame.frameHeight}`;
    const cached = this.expandedCanvasTextures.get(canvas);
    if (cached?.key === key) return cached.view;
    cached?.texture.destroy();
    try {
      // New textures start transparent, so only the cropped pixels need copying.
      const texture = this.device.createTexture({
        size: [frame.frameWidth, frame.frameHeight],
        format: 'rgba8unorm',
        usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST | GPUTextureUsage.RENDER_ATTACHMENT,
      });
      if (canvas.width > 0 && canvas.height > 0) {
        this.device.queue.copyExternalImageToTexture(
          { source: canvas },
          { texture, origin: { x: frame.x, y: frame.y } },
          [canvas.width, canvas.height],
        );
      }
      const view = texture.createView();
      this.expandedCanvasTextures.set(canvas, { texture, view, key });
      return view;
    } catch (e) {
      this.expandedCanvasTextures.delete(canvas);
      log.error('Failed to expand cropped canvas texture', e);
      return null;
    }
  }

  // Get cached canvas texture
  getCachedCanvasTexture(canvas: HTMLCanvasElement): GPUTexture | undefined {
    return this.canvasTextures.get(canvas);
  }

  // Create or reuse GPU texture from ImageBitmap (for native helper decoded frames).
  // When a key is provided, reuses the existing texture if dimensions match,
  // avoiding GPU memory growth from creating 30+ textures/second.
  createImageBitmapTexture(bitmap: ImageBitmap, key?: string): GPUTexture | null {
    const width = bitmap.width;
    const height = bitmap.height;

    if (width === 0 || height === 0) return null;

    // Fast path: reuse existing texture for this key
    if (key) {
      const existing = this.dynamicTextures.get(key);
      if (existing && existing.width === width && existing.height === height) {
        try {
          this.device.queue.copyExternalImageToTexture(
            { source: bitmap },
            { texture: existing.texture },
            fitTextureSize(this.device, width, height)
          );
          return existing.texture;
        } catch {
          // Texture became invalid (device lost, etc.) — fall through to create new
          this.dynamicTextures.delete(key);
        }
      } else if (existing) {
        // Dimensions changed — destroy old texture
        existing.texture.destroy();
        this.dynamicTextures.delete(key);
      }
    }

    try {
      const size = fitTextureSize(this.device, width, height);
      const texture = this.device.createTexture({
        size,
        format: 'rgba8unorm',
        usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST | GPUTextureUsage.RENDER_ATTACHMENT,
      });

      this.device.queue.copyExternalImageToTexture(
        { source: bitmap },
        { texture },
        size
      );

      // Cache for reuse if key provided
      if (key) {
        const view = texture.createView();
        this.dynamicTextures.set(key, { texture, view, width, height });
      }

      return texture;
    } catch (e) {
      log.error('Failed to create ImageBitmap texture', e);
      return null;
    }
  }

  // Get cached view for a dynamic texture (avoids creating new view every frame)
  getDynamicTextureView(key: string): GPUTextureView | null {
    return this.dynamicTextures.get(key)?.view ?? null;
  }

  // Remove a dynamic texture entry (e.g. when clip is removed or downgraded from NH)
  removeDynamicTexture(key: string): void {
    const entry = this.dynamicTextures.get(key);
    if (entry) {
      entry.texture.destroy();
      this.dynamicTextures.delete(key);
    }
  }

  // Get or create a view for a texture
  getImageView(texture: GPUTexture): GPUTextureView {
    let view = this.cachedImageViews.get(texture);
    if (!view) {
      view = texture.createView();
      this.cachedImageViews.set(texture, view);
    }
    return view;
  }

  // Get cached image texture
  getCachedImageTexture(image: HTMLImageElement): GPUTexture | undefined {
    return this.imageTextures.get(image);
  }

  // Import external texture - true zero-copy from video decoder
  // Supports both HTMLVideoElement and VideoFrame (from WebCodecs)
  // NOTE (Linux/Mesa): importExternalTexture can return an invalid-but-not-null
  // texture on open-source Mesa drivers (issue #46) — it does not throw and is
  // not caught below. See docs/Features/Linux-Mesa-GPU.md (mode 4).
  importVideoTexture(source: HTMLVideoElement | VideoFrame): GPUExternalTexture | null {
    // Check if source is valid
    if (source instanceof HTMLVideoElement) {
      // readyState >= 2 means HAVE_CURRENT_DATA (has at least one frame)
      if (source.readyState < 2 || source.videoWidth === 0 || source.videoHeight === 0) {
        log.debug('Video not ready', { readyState: source.readyState, width: source.videoWidth, height: source.videoHeight });
        return null;
      }
      // Chromium can report HAVE_ENOUGH_DATA immediately after play() while
      // the first decoder frame still has no GPU backing resource. Let the
      // next render tick retry once playback has actually produced a frame.
      if (!source.paused && source.getVideoPlaybackQuality?.().totalVideoFrames === 0) {
        return null;
      }
    } else if (source instanceof VideoFrame) {
      // Guard against closed VideoFrames — passing a closed frame to
      // importExternalTexture crashes the GPU process (STATUS_BREAKPOINT).
      const frame = source as VideoFrame & { closed?: boolean };
      if (frame.closed || source.codedWidth === 0 || source.codedHeight === 0) {
        return null;
      }
    } else {
      return null;
    }
    // No zero-copy import (Firefox, oversized, broken driver import): collectors copy instead.
    if (mustCopyVideo(this.device, source)) return null;

    try {
      const texture = this.device.importExternalTexture({ source });
      log.debug('External texture imported successfully');
      return texture;
    } catch (e) {
      // Log the actual error - this is critical for debugging Linux/Vulkan issues
      if (this.shouldLogExternalTextureImportFailure(source)) {
        // Chromium reports a video (e.g. a live camera right after it starts)
        // whose current frame has no GPU backing yet; the next tick retries.
        if (e instanceof DOMException && /doesn't have back resource/i.test(e.message)) {
          log.warn('Video frame not yet available for external texture import; retrying next frame', e.message);
        } else {
          log.error('Failed to import external texture', e);
        }
      }
      return null;
    }
  }

  /**
   * Upright copy of a decoded frame when this device cannot import it. Null when the
   * frame is importable (a failed import then is transient) or already closed.
   * `key` names the layer; the view is valid until the key receives another frame.
   */
  copyVideoFrameTexture(frame: VideoFrame, key: string, rotation = 0): GPUTextureView | null {
    if (!frame.codedWidth || !mustCopyVideo(this.device, frame)) return null;
    const now = performance.now();
    const sideways = Math.abs(Math.round(rotation / 90)) % 2 === 1;
    const { width, height } = fitTextureSize(this.device,
      sideways ? frame.displayHeight : frame.displayWidth, sideways ? frame.displayWidth : frame.displayHeight);
    let entry = this.copiedVideoFrames.get(key);
    if (entry && (entry.texture.width !== width || entry.texture.height !== height)) {
      entry.texture.destroy();
      this.copiedVideoFrames.delete(key);
      entry = undefined;
    }
    try {
      if (!entry) {
        const texture = this.createRenderTexture(width, height, GPUTextureUsage.COPY_DST);
        entry = { texture, view: texture.createView(), frame: null, usedAt: now };
        this.copiedVideoFrames.set(key, entry);
      }
      entry.usedAt = now;
      if (entry.frame !== frame) {
        copyVideoFrameUpright(this.device, frame, entry.texture, rotation);
        entry.frame = frame;
      }
    } catch (error) {
      if (this.shouldLogExternalTextureImportFailure(frame)) log.error('Failed to copy a video frame for the GPU', error);
      return null;
    }
    for (const [otherKey, other] of this.copiedVideoFrames) {
      if (now - other.usedAt < 5000) continue;
      other.texture.destroy();
      this.copiedVideoFrames.delete(otherKey);
    }
    return entry.view;
  }

  // Create a render target texture
  createRenderTexture(width: number, height: number, extraUsage: GPUTextureUsageFlags = 0): GPUTexture {
    return this.device.createTexture({
      size: [width, height],
      format: 'rgba8unorm',
      usage: GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_SRC | extraUsage,
    });
  }

  // Create a texture from ImageData
  createTextureFromImageData(imageData: ImageData): GPUTexture {
    const texture = this.device.createTexture({
      size: [imageData.width, imageData.height],
      format: 'rgba8unorm',
      usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST | GPUTextureUsage.RENDER_ATTACHMENT,
    });

    this.device.queue.writeTexture(
      { texture },
      imageData.data,
      {
        bytesPerRow: imageData.width * 4,
        rowsPerImage: imageData.height,
      },
      [imageData.width, imageData.height]
    );

    return texture;
  }

  // Clear all caches
  clearCaches(): void {
    // Destroy all cached textures to free VRAM immediately
    for (const texture of this.imageTextures.values()) {
      texture.destroy();
    }
    for (const texture of this.canvasTextures.values()) {
      texture.destroy();
    }
    for (const texture of this.videoFrameTextures.values()) {
      texture.destroy();
    }
    this.imageTextures.clear();
    this.canvasTextures.clear();
    this.canvasTextureSizes.clear();
    this.canvasTextureVersions.clear();
    for (const entry of this.expandedCanvasTextures.values()) entry.texture.destroy();
    this.expandedCanvasTextures.clear();
    this.cachedImageViews.clear();
    this.videoFrameTextures.clear();
    this.videoFrameViews.clear();
    // Dynamic textures are explicitly destroyed since we own them
    for (const entry of this.dynamicTextures.values()) {
      entry.texture.destroy();
    }
    this.dynamicTextures.clear();
    for (const entry of this.copiedVideoFrames.values()) entry.texture.destroy();
    this.copiedVideoFrames.clear();
  }

  // Remove a specific image from cache
  removeImageTexture(image: HTMLImageElement): void {
    const texture = this.imageTextures.get(image);
    if (texture) {
      texture.destroy();
      this.imageTextures.delete(image);
      this.cachedImageViews.delete(texture);
    }
  }

  // Remove a specific canvas from cache
  removeCanvasTexture(canvas: HTMLCanvasElement): void {
    this.expandedCanvasTextures.get(canvas)?.texture.destroy();
    this.expandedCanvasTextures.delete(canvas);
    const texture = this.canvasTextures.get(canvas);
    if (texture) {
      texture.destroy();
      this.canvasTextures.delete(canvas);
      this.canvasTextureSizes.delete(canvas);
      this.canvasTextureVersions.delete(canvas);
      this.cachedImageViews.delete(texture);
    }
  }

  destroy(): void {
    this.clearCaches();
  }
}
