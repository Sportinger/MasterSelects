/**
 * Device-wide guard for pixels that enter the GPU from the browser (video, VideoFrame,
 * ImageBitmap, canvas, image). Two kinds of source must not reach the browser's
 * shared-texture import:
 *
 * - sources larger than the device's `maxTextureDimension2D`. The import fails inside
 *   the driver layer and can take the device with it. They are scaled down on the CPU.
 * - every source, once this browser has shown that it cannot import its own shared
 *   images (Linux/Vulkan: "Requested allocation size ... is smaller than the image
 *   requires"). Pixels then go through a software 2D canvas and `writeTexture`. The
 *   verdict is kept for the tab session, so it survives device recovery and reloads.
 *
 * Both are logged and shown in the preview, never applied silently.
 *
 * Video frames that do go in are kept until the GPU has read them (`videoFrameGpuHold.ts`).
 */
import { Logger } from '../../services/logger';
import { mustCopyVideoForAlpha } from './externalTextureAlpha';
import { supportsExternalTextures } from './externalTextureSupport';
import { installVideoFrameGpuHold } from './videoFrameGpuHold';
import { t } from '../../i18n';

const log = Logger.create('GpuUploadGuard');

const STORAGE_KEY = 'masterselects.gpuSharedImportBlocked';
const DEFAULT_MAX_DIMENSION = 8192;
const IMPORT_FAILURE = /smaller than the image requires|MemoryServiceImplementationOpaqueFD/i;

export interface TextureSize { width: number; height: number }

const guarded = new WeakSet<GPUDevice>();
const reportedSizes = new Set<string>();
const listeners = new Set<() => void>();
/** Replaced, never mutated, so it works as a `useSyncExternalStore` snapshot. */
let notices: readonly string[] = [];
let blockedReason: string | null | undefined;

function addNotice(text: string): void {
  notices = [...notices, text];
  for (const listener of listeners) listener();
}

export function subscribeGpuUploadNotices(listener: () => void): () => void {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}

export const getGpuUploadNotices = (): readonly string[] => notices;

const COPY_NOTICE = t('This graphics driver cannot share video frames with the editor. Frames are copied instead, so playback can be slower.');

/** True once this tab session has seen the browser fail to import its own shared images. */
export function isSharedImportBlocked(): boolean {
  if (blockedReason === undefined) {
    try { blockedReason = globalThis.sessionStorage?.getItem(STORAGE_KEY) ?? null; } catch { blockedReason = null; }
    if (blockedReason) {
      log.warn('Shared GPU image import stays off: it failed earlier in this tab session; frames are copied through the CPU', blockedReason);
      const notice = COPY_NOTICE;
      queueMicrotask(() => addNotice(notice));
    }
  }
  return !!blockedReason;
}

/** Feed every GPU error and loss message here; returns true when it is the shared-import failure. */
export function noteGpuImportFailure(message: string | undefined): boolean {
  if (!message || !IMPORT_FAILURE.test(message)) return false;
  if (isSharedImportBlocked()) return true;
  blockedReason = message.slice(0, 400);
  let remembered = true;
  try { globalThis.sessionStorage?.setItem(STORAGE_KEY, blockedReason); } catch { remembered = false; }
  log.warn('The browser cannot import its shared images into WebGPU; frames are copied through the CPU for this session', {
    reason: blockedReason, remembered,
  });
  addNotice(COPY_NOTICE);
  return true;
}

export function resetGpuUploadGuardForTests(): void {
  blockedReason = undefined;
  notices = [];
  reportedSizes.clear();
}

function maxDimension(device: GPUDevice): number {
  return device.limits?.maxTextureDimension2D || DEFAULT_MAX_DIMENSION;
}

/**
 * Texture size for a source: its own size, or scaled down to the device limit.
 * Report the original size to layout code; only the texture gets smaller.
 */
export function fitTextureSize(device: GPUDevice, width: number, height: number): TextureSize {
  const limit = maxDimension(device);
  const largest = Math.max(width, height);
  if (!(largest > limit)) return { width, height };
  const scale = limit / largest;
  const size = { width: Math.max(1, Math.floor(width * scale)), height: Math.max(1, Math.floor(height * scale)) };
  const key = `${width}x${height}:${limit}`;
  if (!reportedSizes.has(key)) {
    reportedSizes.add(key);
    log.warn(`A ${width}x${height} source exceeds this GPU's ${limit} px texture limit and is scaled to ${size.width}x${size.height}`);
    addNotice(`A ${width} x ${height} source is larger than this graphics card supports (${limit} px) and is shown at ${size.width} x ${size.height}.`);
  }
  return size;
}

/** Pixel size of a source, and the largest side of the surface behind it (coded size of a video frame). */
function sourceGeometry(source: object): TextureSize & { surface: number } {
  const s = source as Partial<Record<'displayWidth' | 'displayHeight' | 'codedWidth' | 'codedHeight' | 'videoWidth' | 'videoHeight'
    | 'naturalWidth' | 'naturalHeight' | 'width' | 'height', number>>;
  const width = s.displayWidth ?? s.videoWidth ?? (s.naturalWidth || s.width) ?? 0;
  const height = s.displayHeight ?? s.videoHeight ?? (s.naturalHeight || s.height) ?? 0;
  return { width, height, surface: Math.max(width, height, s.codedWidth ?? 0, s.codedHeight ?? 0) };
}

/** Whether this device cannot import a video source zero-copy at all (no support, broken driver import, too large). */
export function cannotImportVideo(device: GPUDevice, source: HTMLVideoElement | VideoFrame): boolean {
  return !supportsExternalTextures(device) || isSharedImportBlocked() || sourceGeometry(source).surface > maxDimension(device);
}

/** Whether a video source has to be copied: it cannot be imported, or not with straight alpha. */
export function mustCopyVideo(device: GPUDevice, source: HTMLVideoElement | VideoFrame): boolean {
  return cannotImportVideo(device, source) || mustCopyVideoForAlpha(device, source);
}

type Canvas2D = CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D;
let scratch: { canvas: OffscreenCanvas | HTMLCanvasElement; context: Canvas2D; colorSpace: PredefinedColorSpace } | null = null;

/** One reused software canvas; `willReadFrequently` keeps its pixels out of GPU memory. */
function scratchContext(width: number, height: number, colorSpace: PredefinedColorSpace): Canvas2D {
  if (!scratch || scratch.colorSpace !== colorSpace) {
    const canvas = typeof OffscreenCanvas !== 'undefined'
      ? new OffscreenCanvas(width, height)
      : Object.assign(document.createElement('canvas'), { width, height });
    const context = canvas.getContext('2d', { willReadFrequently: true, colorSpace }) as Canvas2D | null;
    if (!context) throw new Error('No 2D canvas available to copy pixels for the GPU');
    scratch = { canvas, context, colorSpace };
  }
  const { canvas, context } = scratch;
  if (canvas.width !== width || canvas.height !== height) { canvas.width = width; canvas.height = height; }
  context.setTransform(1, 0, 0, 1, 0, 0);
  context.clearRect(0, 0, width, height);
  return context;
}

function extent(size: GPUExtent3DStrict): TextureSize {
  if (Symbol.iterator in size) { const [width, height = 1] = size; return { width, height }; }
  return { width: size.width, height: size.height ?? 1 };
}

function origin(value: GPUOrigin2DStrict | undefined): { x: number; y: number } {
  if (!value) return { x: 0, y: 0 };
  if (Symbol.iterator in value) { const [x = 0, y = 0] = value; return { x, y }; }
  return { x: value.x ?? 0, y: value.y ?? 0 };
}

/** The pixels of a 2D canvas in the layout `copyExternalImageToTexture` would have written. */
function writeCanvasPixels(queue: GPUQueue, context: Canvas2D, size: TextureSize, destination: GPUCopyExternalImageDestInfo): void {
  const format = destination.texture.format;
  if (!/^(rgba|bgra)8unorm(-srgb)?$/.test(format)) throw new Error(`CPU pixel copy does not support ${format} textures`);
  const { data } = context.getImageData(0, 0, size.width, size.height);
  const swap = format.startsWith('bgra');
  if (destination.premultipliedAlpha || swap) for (let i = 0; i < data.length; i += 4) {
    if (destination.premultipliedAlpha) for (let c = i; c < i + 3; c++) data[c] = data[c] * data[i + 3] / 255;
    if (swap) { const red = data[i]; data[i] = data[i + 2]; data[i + 2] = red; }
  }
  const { texture, mipLevel, origin: at, aspect } = destination;
  queue.writeTexture({ texture, mipLevel, origin: at, aspect }, data as Uint8ClampedArray<ArrayBuffer>,
    { bytesPerRow: size.width * 4, rowsPerImage: size.height }, size);
}

/** Copies a video frame upright into `texture`, whose size may be smaller than the frame. */
export function copyVideoFrameUpright(device: GPUDevice, frame: VideoFrame, texture: GPUTexture, rotation: number): void {
  const { width, height } = texture;
  const context = scratchContext(width, height, 'srgb');
  const turn = ((Math.round(rotation / 90) % 4) + 4) % 4;
  const [w, h] = turn % 2 ? [height, width] : [width, height];
  context.translate(width / 2, height / 2);
  context.rotate(turn * Math.PI / 2);
  context.drawImage(frame, -w / 2, -h / 2, w, h);
  writeCanvasPixels(device.queue, context, { width, height }, { texture });
}

/** Install once per device, right after `requestDevice`. */
export function installGpuUploadGuard(device: GPUDevice): void {
  const queue = device.queue as GPUQueue | undefined;
  if (guarded.has(device) || typeof queue?.copyExternalImageToTexture !== 'function') return;
  guarded.add(device);
  device.addEventListener?.('uncapturederror', event => {
    noteGpuImportFailure((event as GPUUncapturedErrorEvent).error?.message);
  });
  void device.lost?.then(info => { noteGpuImportFailure(info?.message); });

  const hold = typeof queue.submit === 'function' && typeof queue.onSubmittedWorkDone === 'function'
    ? installVideoFrameGpuHold(queue) : null;
  const copyNative = queue.copyExternalImageToTexture.bind(queue);
  queue.copyExternalImageToTexture = (from, to, copySize) => {
    const geometry = sourceGeometry(from.source);
    const oversized = geometry.surface > maxDimension(device);
    if (!oversized && !isSharedImportBlocked()) {
      copyNative(from, to, copySize);
      hold?.untilQueueDone(from.source);
      return;
    }
    const size = extent(copySize);
    const context = scratchContext(size.width, size.height, to.colorSpace ?? 'srgb');
    if (from.flipY) context.setTransform(1, 0, 0, -1, 0, size.height);
    if (from.source instanceof ImageData) context.putImageData(from.source, -origin(from.origin).x, -origin(from.origin).y);
    // A source beyond the limit has no full-size copy: its whole picture is scaled into the copy area.
    else if (oversized) context.drawImage(from.source, 0, 0, size.width, size.height);
    else {
      const { x, y } = origin(from.origin);
      context.drawImage(from.source, x, y, size.width, size.height, 0, 0, size.width, size.height);
    }
    writeCanvasPixels(queue, context, size, to);
  };

  if (typeof device.importExternalTexture !== 'function') return;
  const importNative = device.importExternalTexture.bind(device);
  device.importExternalTexture = descriptor => {
    // Alpha alone does not forbid an import; callers that need straight colour ask mustCopyVideo.
    if (cannotImportVideo(device, descriptor.source as HTMLVideoElement | VideoFrame)) {
      throw new Error('This video frame cannot be imported by the GPU and must be copied');
    }
    const texture = importNative(descriptor);
    hold?.untilSubmitted(descriptor.source);
    return texture;
  };
}
