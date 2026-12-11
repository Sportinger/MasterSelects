import { fitTextureSize, noteGpuImportFailure } from '../gpuUploadGuard';
import {
  frameIndexForTime,
  getScrubbingKey,
  getScrubbingKeyForFrame,
  getScrubbingKeyTime,
  SCRUB_CACHE_FPS,
} from './cacheKeys';
import { shouldStageHtmlVideoFrame } from '../videoFrameCopyPolicy';
import { mayLabelPausedCopy } from '../presentedVideoFrames';
import { ScrubRamCache } from './scrubRamCache';

type ScrubbingTextureEntry = {
  texture: GPUTexture;
  view: GPUTextureView;
  bytes: number;
};

/**
 * A cached scrub frame. width/height are the uploaded texture's size (possibly
 * downscaled to maxDimension, same aspect as the source). sourceWidth/Height are
 * the video's own size at capture time: the size to place the frame with when the
 * element showing it has not loaded its metadata yet. The texture size has the
 * right aspect but a reduced scale, so it is only the last resort.
 */
export interface ScrubCachedFrameEntry {
  view: GPUTextureView;
  mediaTime: number;
  width?: number;
  height?: number;
  sourceWidth?: number;
  sourceHeight?: number;
}

interface SourceSize { width: number; height: number }

export interface ScrubTextureCacheSnapshot {
  count: number;
  maxFrames: number;
  bytes: number;
  maxBytes: number;
  evictions: number;
}

/** Main-thread milliseconds per played frame that capturing frames for the scrub cache may cost on average. */
const PLAYBACK_CAPTURE_BUDGET_MS = 1.5;
const PLAYBACK_CAPTURE_MAX_SKIP = 30;

export class ScrubTextureCache {
  private readonly device: GPUDevice;
  private readonly cache: Map<string, ScrubbingTextureEntry> = new Map();
  // Keep enough paused/scrub context for responsive seeking without allowing
  // discontinuous montage source ranges to consume most of the GPU budget.
  private readonly maxFrames = 192;
  private readonly maxBytes = 192 * 1024 * 1024;
  readonly maxDimension = 960;
  private bytes = 0;
  private evictions = 0;
  private allocations = 0;
  private reuses = 0;
  private releases = 0;
  private pendingCaptures = new Set<string>();
  private playbackCallbacks = new Map<HTMLVideoElement, () => void>();
  /** Playback frames still to pass after an expensive capture (see capturePlaybackImage). */
  private playbackCaptureSkip = 0;
  private playbackCaptureCostMs = 0;
  private playbackCapturesSkipped = 0;
  private readonly ram = new ScrubRamCache();
  private pendingUploads = new Map<string, ScrubbingTextureEntry>();
  /** Intrinsic video size per src (captured frames may be downscaled; RAM frames carry no size). */
  private readonly sourceSizes = new Map<string, SourceSize>();
  private generation = 0;
  private lost = false;
  private gpuFailureLimit = Infinity;

  private readonly onChanged?: () => void;
  constructor(device: GPUDevice, onChanged?: () => void) {
    this.device = device; this.onChanged = onChanged;
    void device.lost?.then(() => { this.lost = true; this.clear(); });
  }

  setRamBudget(bytes: number): void {
    this.ram.setBudget(bytes);
    if (bytes === 0) for (const stop of this.playbackCallbacks.values()) stop();
    this.onChanged?.();
  }
  getRamSnapshot() { return this.ram.getSnapshot(); }

  hasFrame(videoSrc: string, frameIndex: number): boolean {
    const key = getScrubbingKeyForFrame(videoSrc, frameIndex);
    return this.cache.has(key) || this.ram.has(key) || this.pendingUploads.has(key);
  }

  // Rendering may reuse its layer data. Follow decoded frames and video restarts
  // directly, including temporary pauses while the playback sync code seeks.
  cachePlaybackFrame(video: HTMLVideoElement): void {
    if (this.lost || this.ram.getSnapshot().maxBytes === 0) return;
    if (typeof video.requestVideoFrameCallback !== 'function') {
      if (!video.paused) this.capturePlaybackImage(video, video.currentTime);
      return;
    }
    if (this.playbackCallbacks.has(video)) return;
    let handle: number | undefined;
    const pause = () => {
      if (handle !== undefined) video.cancelVideoFrameCallback(handle);
      handle = undefined;
    };
    const start = () => {
      if (video.paused || handle !== undefined || this.lost || this.ram.getSnapshot().maxBytes === 0) return;
      handle = video.requestVideoFrameCallback((_now, metadata) => {
        handle = undefined;
        if (!video.paused && !this.lost && this.ram.getSnapshot().maxBytes > 0) {
          this.capturePlaybackImage(video, metadata.mediaTime);
          start();
        }
      });
    };
    this.playbackCallbacks.set(video, () => {
      pause();
      video.removeEventListener('pause', pause);
      video.removeEventListener('play', start);
      this.playbackCallbacks.delete(video);
    });
    video.addEventListener('pause', pause);
    video.addEventListener('play', start);
    start();
  }

  stopPlaybackCapture(video: HTMLVideoElement): void {
    this.playbackCallbacks.get(video)?.();
  }

  private capturePlaybackImage(video: HTMLVideoElement, time: number): void {
    // One conversion in flight: slow readback skips frames instead of queuing work.
    if (video.seeking || this.pendingCaptures.size > 0 || this.pendingUploads.size > 0) return;
    // The capture must never cost playback its frame rate. createImageBitmap of a video converts synchronously on
    // some drivers (about 6 ms per 1080p frame on Linux/Vulkan, 13 % of the main thread while playing), so an
    // expensive capture lets the next frames pass: on average at most PLAYBACK_CAPTURE_BUDGET_MS per frame.
    if (this.playbackCaptureSkip > 0) {
      this.playbackCaptureSkip -= 1;
      this.playbackCapturesSkipped += 1;
      return;
    }
    const started = performance.now();
    // Playback runs this for every decoded frame: keep the CPU readback in the worker.
    this.cacheFrameAtTime(video, time, { offMainThread: true });
    this.playbackCaptureCostMs = performance.now() - started;
    this.playbackCaptureSkip = Math.min(PLAYBACK_CAPTURE_MAX_SKIP, Math.floor(this.playbackCaptureCostMs / PLAYBACK_CAPTURE_BUDGET_MS));
  }

  /** What capturing playback frames costs the main thread, and how many frames it let pass for that. */
  getPlaybackCaptureStats(): { lastCostMs: number; skipped: number } {
    return { lastCostMs: this.playbackCaptureCostMs, skipped: this.playbackCapturesSkipped };
  }

  /**
   * `offMainThread` always stages an ImageBitmap: it goes to the GPU directly and
   * its RAM copy is read back in the capture worker instead of on the main thread.
   */
  cacheFrameAtTime(video: HTMLVideoElement, time: number, options: { offMainThread?: boolean } = {}): void {
    if (video.videoWidth === 0 || video.readyState < 2) return;
    // Only a presented frame may fill a time slot of a paused preview element (see presentedVideoFrames).
    if (!mayLabelPausedCopy(video, time)) return;

    const target = this.computeSize(video.videoWidth, video.videoHeight);
    const needsDownscale = target.width !== video.videoWidth || target.height !== video.videoHeight;

    const shouldCreateBitmap =
      typeof createImageBitmap === 'function' &&
      (options.offMainThread === true || needsDownscale || shouldStageHtmlVideoFrame(video));

    if (!shouldCreateBitmap) {
      this.addFrameFromSource(video, video.src, time, video.videoWidth, video.videoHeight);
      return;
    }

    const videoSrc = video.src;
    if (!videoSrc) return;
    const sourceSize = { width: video.videoWidth, height: video.videoHeight };
    this.rememberSourceSize(videoSrc, sourceSize);
    const key = getScrubbingKey(videoSrc, time);
    if (this.hasFrame(videoSrc, frameIndexForTime(time)) || this.pendingCaptures.has(key)) return;

    this.pendingCaptures.add(key);
    const generation = this.generation;
    const bitmapOptions = needsDownscale
      ? {
          resizeWidth: target.width,
          resizeHeight: target.height,
          resizeQuality: 'medium' as const,
        }
      : undefined;
    void createImageBitmap(video, bitmapOptions)
      .then((bitmap) => {
        if (generation !== this.generation || this.lost) { bitmap.close(); return; }
        if (options.offMainThread) {
          this.addBackgroundFrame(bitmap, videoSrc, time, true, sourceSize); // takes ownership
          return;
        }
        try {
          this.addFrameFromSource(bitmap, videoSrc, time, bitmap.width, bitmap.height, true, sourceSize);
        } finally { bitmap.close(); }
      })
      .catch(() => { /* frame unavailable - skip */ })
      .finally(() => {
        this.pendingCaptures.delete(key);
      });
  }

  /**
   * width/height are the size of `source`. Pass sourceSize when `source` is an
   * already downscaled bitmap; a video element's own size is taken as is.
   */
  addFrameFromSource(
    source: HTMLVideoElement | ImageBitmap,
    videoSrc: string,
    time: number,
    width: number,
    height: number,
    notify = true,
    sourceSize?: SourceSize,
  ): boolean {
    if (!videoSrc || width <= 0 || height <= 0 || this.lost) return false;
    const knownSourceSize = sourceSize ?? ('videoWidth' in source ? { width, height } : undefined);
    if (knownSourceSize) this.rememberSourceSize(videoSrc, knownSourceSize);

    const key = getScrubbingKey(videoSrc, time);
    if (this.cache.has(key)) {
      this.reuses += 1;
      return false;
    }

    const target = this.computeSize(width, height);
    this.ram.capture(key, source, target.width, target.height);
    const pixels = this.ram.get(key);
    // CPU pixels are already resized; direct fallback keeps its original geometry.
    return this.upload(key, pixels ?? source, pixels?.width ?? width, pixels?.height ?? height, notify);
  }

  /**
   * Background neighbour frames: the already resized bitmap goes straight to the
   * GPU, and its CPU copy is read back off the main thread. Takes ownership of
   * the bitmap. sourceSize: the video's own size (the bitmap is downscaled).
   */
  addBackgroundFrame(bitmap: ImageBitmap, videoSrc: string, time: number, notify: boolean, sourceSize?: SourceSize): boolean {
    if (!videoSrc || bitmap.width <= 0 || bitmap.height <= 0 || this.lost) { bitmap.close(); return false; }
    if (sourceSize) this.rememberSourceSize(videoSrc, sourceSize);
    const key = getScrubbingKey(videoSrc, time);
    if (this.cache.has(key)) { this.reuses += 1; bitmap.close(); return false; }
    const uploaded = this.upload(key, bitmap, bitmap.width, bitmap.height, notify);
    this.ram.captureDetached(key, bitmap);
    return uploaded;
  }

  getCachedFrame(videoSrc: string, time: number): GPUTextureView | null {
    return this.getCachedFrameEntry(videoSrc, time)?.view ?? null;
  }

  getCachedFrameEntry(
    videoSrc: string,
    time: number
  ): ScrubCachedFrameEntry | null {
    const key = getScrubbingKey(videoSrc, time);
    const entry = this.cache.get(key);
    if (entry) {
      return this.touchEntry(videoSrc, key, entry);
    }
    const pixels = this.ram.get(key);
    if (pixels) this.upload(key, pixels, pixels.width, pixels.height);
    return null;
  }

  getNearestCachedFrame(
    videoSrc: string,
    time: number,
    maxDistanceFrames: number = 6
  ): GPUTextureView | null {
    return this.getNearestCachedFrameEntry(videoSrc, time, maxDistanceFrames)?.view ?? null;
  }

  getNearestCachedFrameEntry(
    videoSrc: string,
    time: number,
    maxDistanceFrames: number = 6
  ): ScrubCachedFrameEntry | null {
    const exact = this.getCachedFrameEntry(videoSrc, time);
    if (exact) {
      return exact;
    }

    const baseFrame = frameIndexForTime(time);
    // A RAM-only neighbour starts its GPU upload but must not end the search:
    // the frame just displayed is often a resident neighbour one step further,
    // and returning null here made playback fall back to a much older frame.
    let ramUploadStarted = false;
    for (let distance = 1; distance <= maxDistanceFrames; distance++) {
      const previousKey = getScrubbingKey(videoSrc, (baseFrame - distance) / SCRUB_CACHE_FPS);
      const previous = this.cache.get(previousKey);
      if (previous) {
        return this.touchEntry(videoSrc, previousKey, previous);
      }

      const nextKey = getScrubbingKey(videoSrc, (baseFrame + distance) / SCRUB_CACHE_FPS);
      const next = this.cache.get(nextKey);
      if (next) {
        return this.touchEntry(videoSrc, nextKey, next);
      }
      if (ramUploadStarted) continue;
      for (const key of [previousKey, nextKey]) {
        const pixels = this.ram.get(key);
        if (pixels) { this.upload(key, pixels, pixels.width, pixels.height); ramUploadStarted = true; break; }
      }
    }

    return null;
  }

  getCachedRanges(videoSrc: string): Array<{ start: number; end: number }> {
    if (!videoSrc) return [];

    const prefix = `${videoSrc}:`;
    const frameIndices = new Set<number>();
    for (const key of [...this.cache.keys(), ...this.ram.keys()]) {
      if (!key.startsWith(prefix)) continue;
      frameIndices.add(frameIndexForTime(getScrubbingKeyTime(key)));
    }

    if (frameIndices.size === 0) return [];

    const sorted = [...frameIndices].toSorted((a, b) => a - b);
    const ranges: Array<{ startFrame: number; endFrame: number }> = [
      { startFrame: sorted[0], endFrame: sorted[0] },
    ];

    for (let i = 1; i < sorted.length; i++) {
      const frameIndex = sorted[i];
      const current = ranges[ranges.length - 1];
      if (frameIndex <= current.endFrame + 1) {
        current.endFrame = frameIndex;
      } else {
        ranges.push({ startFrame: frameIndex, endFrame: frameIndex });
      }
    }

    return ranges.map((range) => ({
      start: range.startFrame / SCRUB_CACHE_FPS,
      end: (range.endFrame + 1) / SCRUB_CACHE_FPS,
    }));
  }

  getSnapshot(): ScrubTextureCacheSnapshot {
    return {
      count: this.cache.size,
      maxFrames: this.maxFrames,
      bytes: this.bytes,
      maxBytes: this.maxBytes,
      evictions: this.evictions,
    };
  }

  clear(videoSrc?: string): void {
    this.generation++;
    for (const [video, stop] of this.playbackCallbacks) {
      if (videoSrc && video.src !== videoSrc) continue;
      stop();
    }
    this.pendingCaptures.clear();
    this.ram.clear(videoSrc);
    if (videoSrc) this.sourceSizes.delete(videoSrc);
    else this.sourceSizes.clear();
    for (const [key, entry] of this.pendingUploads) {
      if (videoSrc && !key.startsWith(`${videoSrc}:`)) continue;
      entry.texture.destroy();
      this.pendingUploads.delete(key);
    }
    this.onChanged?.();
    if (videoSrc) {
      const prefix = `${videoSrc}:`;
      for (const key of [...this.cache.keys()]) {
        if (key.startsWith(prefix)) {
          const entry = this.cache.get(key);
          if (entry) {
            this.bytes -= entry.bytes;
            entry.texture.destroy();
            this.releases += 1;
          }
          this.cache.delete(key);
        }
      }
      return;
    }

    for (const entry of this.cache.values()) {
      entry.texture.destroy();
    }
    this.releases += this.cache.size;
    this.cache.clear();
    this.bytes = 0;
  }

  computeSize(width: number, height: number): { width: number; height: number } {
    const longest = Math.max(width, height);
    if (longest <= this.maxDimension || longest <= 0) {
      return { width, height };
    }
    const scale = this.maxDimension / longest;
    const scaledWidth = Math.max(2, Math.round((width * scale) / 2) * 2);
    const scaledHeight = Math.max(2, Math.round((height * scale) / 2) * 2);
    return { width: scaledWidth, height: scaledHeight };
  }

  private rememberSourceSize(videoSrc: string, size: SourceSize): void {
    if (!videoSrc || !(size.width > 0) || !(size.height > 0)) return;
    const known = this.sourceSizes.get(videoSrc);
    if (known?.width !== size.width || known?.height !== size.height) {
      this.sourceSizes.set(videoSrc, { width: size.width, height: size.height });
    }
  }

  private touchEntry(
    videoSrc: string,
    key: string,
    entry: ScrubbingTextureEntry
  ): ScrubCachedFrameEntry {
    this.cache.delete(key);
    this.cache.set(key, entry);
    this.reuses += 1;
    const sourceSize = this.sourceSizes.get(videoSrc);
    return {
      view: entry.view,
      mediaTime: getScrubbingKeyTime(key),
      width: entry.texture.width,
      height: entry.texture.height,
      ...(sourceSize ? { sourceWidth: sourceSize.width, sourceHeight: sourceSize.height } : {}),
    };
  }

  private evictIfNeeded(incoming = 0): void {
    const pendingBytes = [...this.pendingUploads.values()].reduce((sum, entry) => sum + entry.bytes, 0);
    while (this.cache.size + this.pendingUploads.size >= this.maxFrames ||
      this.bytes + pendingBytes + incoming > Math.min(this.maxBytes, this.gpuFailureLimit)) {
      const oldestKey = this.cache.keys().next().value;
      if (!oldestKey) break;

      const oldest = this.cache.get(oldestKey);
      if (oldest) {
        this.bytes -= oldest.bytes;
        this.evictions++;
        this.releases += 1;
        oldest.texture.destroy();
      }
      this.cache.delete(oldestKey);
    }
  }

  /** Publish textures only after WebGPU's asynchronous error scopes confirm success. */
  /** notify=false publishes silently: background neighbours do not change the displayed frame. */
  private upload(key: string, source: HTMLVideoElement | ImageBitmap | ImageData,
    sourceWidth: number, sourceHeight: number, notify = true): boolean {
    const { width, height } = fitTextureSize(this.device, sourceWidth, sourceHeight);
    const bytes = width * height * 4;
    if (this.lost || this.pendingUploads.has(key) || this.pendingUploads.size >= 4 ||
      bytes > Math.min(this.maxBytes, this.gpuFailureLimit)) return false;
    this.evictIfNeeded(bytes);
    let entry: ScrubbingTextureEntry | undefined;
    let allocated: GPUTexture | undefined;
    this.device.pushErrorScope('out-of-memory');
    this.device.pushErrorScope('validation');
    try {
      const texture = this.device.createTexture({ size: [width, height], format: 'rgba8unorm',
        usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST | GPUTextureUsage.RENDER_ATTACHMENT });
      allocated = texture;
      entry = { texture, view: texture.createView(), bytes };
      if ('data' in source) {
        this.device.queue.writeTexture({ texture }, source.data as Uint8ClampedArray<ArrayBuffer>,
          { bytesPerRow: width * 4 }, [width, height]);
      } else {
        this.device.queue.copyExternalImageToTexture({ source }, { texture }, [width, height]);
      }
      this.pendingUploads.set(key, entry);
    } catch {
      allocated?.destroy();
      entry = undefined;
    }
    const candidate = entry;
    const scopes = [this.device.popErrorScope(), this.device.popErrorScope()];
    void Promise.all(scopes).then(([validation, memory]) => {
      noteGpuImportFailure(validation?.message);
      if (!candidate || this.pendingUploads.get(key) !== candidate) return;
      this.pendingUploads.delete(key);
      if (validation || memory || this.lost || this.bytes + bytes > this.gpuFailureLimit) {
        candidate.texture.destroy();
        if (memory) {
          this.gpuFailureLimit = Math.floor(Math.min(this.maxBytes, this.gpuFailureLimit,
            this.bytes + bytes) * 0.75);
          this.evictIfNeeded();
        }
      } else {
        this.cache.set(key, candidate);
        this.bytes += bytes;
        this.allocations++;
      }
      if (notify || memory) this.onChanged?.();
    }).catch(() => {
      if (candidate && this.pendingUploads.get(key) === candidate) {
        this.pendingUploads.delete(key);
        candidate.texture.destroy();
      }
    });
    return !!candidate;
  }

  getRuntimeCacheSnapshot(): {
    entries: number;
    bytes: number;
    allocations: number;
    reuses: number;
    evictions: number;
    releases: number;
  } {
    return {
      entries: this.cache.size,
      bytes: this.bytes,
      allocations: this.allocations,
      reuses: this.reuses,
      evictions: this.evictions,
      releases: this.releases,
    };
  }
}
