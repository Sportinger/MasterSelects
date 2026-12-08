import { drawCodecFrame } from '../../../services/mediaRuntime/codec/drawCodecFrame';
import { getRenderableImageBlob } from '../../../services/rawImage/rawImageDecode';
// Thumbnail creation and deduplication

import { THUMBNAIL_TIMEOUT } from '../constants';
import { projectFileService } from '../../../services/project/ProjectFileService';
import { projectDB } from '../../../services/projectDB';
import { Logger } from '../../../services/logger';
import { createThumbnailMediaObjectUrl } from '../../../services/project/mediaObjectUrlManager';
import { flags } from '../../../engine/featureFlags';
import { isCodecProviderPlan, selectRuntimeFrameProviderPlan } from '../../../services/mediaRuntime/providerSelection';
import { getCodecProviderDescriptor } from '../../../services/mediaRuntime/codec/codecProviderDescriptors';

const log = Logger.create('Thumbnail');

const THUMBNAIL_MAX_WIDTH = 256;
const THUMBNAIL_MAX_HEIGHT = 192;
const THUMBNAIL_QUALITY = 0.68;
const isBlobUrl = (value?: string): value is string => typeof value === 'string' && value.startsWith('blob:');

/**
 * Create thumbnail for video or image.
 */
export async function createThumbnail(
  file: File,
  type: 'video' | 'image',
  videoMetadata?: { videoCodecId?: string; duration?: number; rotation?: number },
): Promise<string | undefined> {
  return new Promise((resolve, reject) => {
    if (type === 'image') {
      void createImageThumbnail(file).then(resolve, reject);
      return;
    }

    if (type === 'video') {
      const providerPlan = selectRuntimeFrameProviderPlan({
        videoCodecId: videoMetadata?.videoCodecId,
        turboResEnabled: flags.turboResProRes,
      });
      if (isCodecProviderPlan(providerPlan)) {
        const targetTime = getVideoThumbnailTargetTime(videoMetadata?.duration ?? 0);
        const oneFramePromise = getCodecProviderDescriptor(providerPlan.backend)
          .decodeOneFrame(file, providerPlan, targetTime);
        void oneFramePromise
          .then(async (frame) => {
            try {
              return await drawThumbnailFromSource(
                frame,
                frame.displayWidth || frame.codedWidth,
                frame.displayHeight || frame.codedHeight,
                videoMetadata?.rotation ?? 0,
              );
            } finally {
              frame.close();
            }
          })
          .then(resolve, (error) => {
            log.warn('Provider video thumbnail failed', { file: file.name, error });
            resolve(undefined);
          });
        return;
      }
      void createVideoThumbnail(file).then(resolve);
    } else {
      resolve(undefined);
    }
  });
}

function getVideoThumbnailTargetTime(duration: number): number {
  if (!Number.isFinite(duration) || duration <= 0) {
    return 0;
  }

  const safeEnd = Math.max(0, duration - 0.05);
  const preferred = Math.max(0.12, duration * 0.5);
  return Math.min(safeEnd, preferred);
}

function createVideoThumbnail(file: File): Promise<string | undefined> {
  return new Promise((resolve) => {
    const video = document.createElement('video');
    const url = URL.createObjectURL(file);
    let resolved = false;
    let targetTime = 0;
    let seekFallbackId: number | null = null;

    const cleanup = () => {
      clearTimeout(timeoutId);
      if (seekFallbackId !== null) {
        window.clearTimeout(seekFallbackId);
      }
      video.pause();
      video.removeEventListener('loadedmetadata', onLoadedMetadata);
      video.removeEventListener('loadeddata', onLoadedData);
      video.removeEventListener('seeked', onSeeked);
      video.removeEventListener('error', onError);
      video.removeAttribute('src');
      try {
        video.load();
      } catch {
        // Ignore detached video cleanup errors.
      }
      URL.revokeObjectURL(url);
    };

    const finish = (thumbnailUrl: string | undefined) => {
      if (resolved) return;
      resolved = true;
      cleanup();
      resolve(thumbnailUrl);
    };

    const drawCurrentFrame = () => {
      if (video.readyState < 2) return;
      void drawThumbnailFromSource(video, video.videoWidth || 16, video.videoHeight || 9)
        .then(finish, () => finish(undefined));
    };

    const onLoadedMetadata = () => {
      targetTime = getVideoThumbnailTargetTime(video.duration);
      if (targetTime <= 0) {
        drawCurrentFrame();
        return;
      }

      try {
        video.currentTime = targetTime;
      } catch {
        drawCurrentFrame();
      }

      seekFallbackId = window.setTimeout(drawCurrentFrame, 1200);
    };

    const onLoadedData = () => {
      if (targetTime <= 0 || Math.abs(video.currentTime - targetTime) < 0.12) {
        drawCurrentFrame();
      }
    };

    const onSeeked = () => {
      drawCurrentFrame();
    };

    const onError = () => {
      finish(undefined);
    };

    const timeoutId = window.setTimeout(() => {
      log.warn('Video thumbnail timeout:', file.name);
      finish(undefined);
    }, THUMBNAIL_TIMEOUT);

    video.muted = true;
    video.playsInline = true;
    video.preload = 'auto';
    video.addEventListener('loadedmetadata', onLoadedMetadata, { once: true });
    video.addEventListener('loadeddata', onLoadedData);
    video.addEventListener('seeked', onSeeked);
    video.addEventListener('error', onError, { once: true });
    video.src = url;
    video.load();
  });
}

async function createImageThumbnail(file: File): Promise<string | undefined> {
  const imageBlob = await getRenderableImageBlob(file);
  if (typeof createImageBitmap === 'function') {
    try {
      const bitmap = await createImageBitmap(imageBlob);
      try {
        return await drawThumbnailFromSource(bitmap, bitmap.width, bitmap.height);
      } finally {
        bitmap.close();
      }
    } catch {
      // Fall back to HTMLImageElement decoding for formats createImageBitmap cannot decode.
    }
  }

  return new Promise((resolve) => {
    const image = new Image();
    const url = URL.createObjectURL(imageBlob);

    const timeout = setTimeout(() => {
      log.warn('Image thumbnail timeout:', file.name);
      cleanup();
      resolve(undefined);
    }, THUMBNAIL_TIMEOUT);

    const cleanup = () => {
      clearTimeout(timeout);
      URL.revokeObjectURL(url);
      image.onload = null;
      image.onerror = null;
    };

    image.onload = () => {
      const width = image.naturalWidth || image.width;
      const height = image.naturalHeight || image.height;
      if (!width || !height) {
        cleanup();
        resolve(undefined);
        return;
      }

      void drawThumbnailFromSource(image, width, height)
        .then(resolve)
        .finally(cleanup);
    };

    image.onerror = () => {
      cleanup();
      resolve(undefined);
    };

    image.decoding = 'async';
    image.src = url;
  });
}

async function drawThumbnailFromSource(
  source: CanvasImageSource,
  sourceWidth: number,
  sourceHeight: number,
  rotation = 0,
): Promise<string | undefined> {
  const swapsAxes = rotation === 90 || rotation === 270;
  const size = getThumbnailCanvasSize(swapsAxes ? sourceHeight : sourceWidth, swapsAxes ? sourceWidth : sourceHeight);
  const canvas = document.createElement('canvas');
  canvas.width = size.width;
  canvas.height = size.height;
  const ctx = canvas.getContext('2d');

  if (!ctx) return undefined;

  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'medium';
  drawCodecFrame(ctx, source, canvas.width, canvas.height, rotation);
  return canvasToThumbnailUrl(canvas);
}

function getThumbnailCanvasSize(sourceWidth: number, sourceHeight: number): { width: number; height: number } {
  if (!Number.isFinite(sourceWidth) || !Number.isFinite(sourceHeight) || sourceWidth <= 0 || sourceHeight <= 0) {
    return { width: THUMBNAIL_MAX_WIDTH, height: Math.round(THUMBNAIL_MAX_WIDTH * 9 / 16) };
  }

  const scale = Math.min(
    THUMBNAIL_MAX_WIDTH / sourceWidth,
    THUMBNAIL_MAX_HEIGHT / sourceHeight,
    1,
  );

  return {
    width: Math.max(1, Math.round(sourceWidth * scale)),
    height: Math.max(1, Math.round(sourceHeight * scale)),
  };
}

async function canvasToThumbnailUrl(canvas: HTMLCanvasElement): Promise<string> {
  const webp = await canvasToBlob(canvas, 'image/webp', THUMBNAIL_QUALITY);
  if (webp?.type === 'image/webp' && webp.size > 0) {
    return URL.createObjectURL(webp);
  }

  const jpeg = await canvasToBlob(canvas, 'image/jpeg', THUMBNAIL_QUALITY);
  if (jpeg && jpeg.size > 0) {
    return URL.createObjectURL(jpeg);
  }

  return canvas.toDataURL('image/jpeg', THUMBNAIL_QUALITY);
}

export async function createManagedThumbnailUrl(
  mediaId: string,
  thumbnailUrl: string | undefined
): Promise<string | undefined> {
  if (!thumbnailUrl) {
    return undefined;
  }

  try {
    const blob = await fetchThumbnailBlob(thumbnailUrl);
    if (!blob || blob.size <= 0) {
      return thumbnailUrl;
    }

    const managedUrl = createThumbnailMediaObjectUrl(mediaId, blob);
    if (isBlobUrl(thumbnailUrl) && managedUrl !== thumbnailUrl) {
      URL.revokeObjectURL(thumbnailUrl);
    }
    return managedUrl;
  } catch (error) {
    log.warn('Failed to manage thumbnail URL:', error);
    return thumbnailUrl;
  }
}

function canvasToBlob(canvas: HTMLCanvasElement, type: string, quality: number): Promise<Blob | null> {
  return new Promise((resolve) => {
    canvas.toBlob(resolve, type, quality);
  });
}

/**
 * Handle thumbnail deduplication - check for existing, save new.
 * UNIFIED: Replaces 3 duplicate blocks in original code.
 */
export async function handleThumbnailDedup(
  fileHash: string | undefined,
  thumbnailUrl: string | undefined,
  mediaId?: string
): Promise<string | undefined> {
  if (!fileHash) {
    return mediaId ? createManagedThumbnailUrl(mediaId, thumbnailUrl) : thumbnailUrl;
  }

  try {
    let existingBlob: Blob | null = null;

    if (projectFileService.isProjectOpen()) {
      existingBlob = await projectFileService.getThumbnail(fileHash);
    }

    if (!existingBlob || existingBlob.size <= 0) {
      const storedThumbnail = await projectDB.getThumbnail(fileHash);
      existingBlob = storedThumbnail?.blob ?? null;
    }

    if (existingBlob && existingBlob.size > 0) {
      log.debug('Reusing existing for hash:', fileHash.slice(0, 8));
      if (isBlobUrl(thumbnailUrl)) {
        URL.revokeObjectURL(thumbnailUrl);
      }
      if (projectFileService.isProjectOpen()) {
        void projectFileService.saveThumbnail(fileHash, existingBlob);
      }
      return mediaId
        ? createThumbnailMediaObjectUrl(mediaId, existingBlob)
        : URL.createObjectURL(existingBlob);
    }

    // Save new thumbnail
    if (thumbnailUrl) {
      const blob = await fetchThumbnailBlob(thumbnailUrl);
      if (blob && blob.size > 0) {
        await projectDB.saveThumbnail({
          fileHash,
          blob,
          createdAt: Date.now(),
        });
        if (projectFileService.isProjectOpen()) {
          await projectFileService.saveThumbnail(fileHash, blob);
        }
        log.debug('Saved thumbnail cache:', fileHash.slice(0, 8));
      }
    }
  } catch (e) {
    log.warn('Dedup error:', e);
  }

  return mediaId ? createManagedThumbnailUrl(mediaId, thumbnailUrl) : thumbnailUrl;
}

/**
 * Fetch thumbnail blob from data URL or blob URL.
 */
async function fetchThumbnailBlob(url: string): Promise<Blob | null> {
  if (url.startsWith('data:') || url.startsWith('blob:')) {
    const response = await fetch(url);
    return response.blob();
  }
  return null;
}
