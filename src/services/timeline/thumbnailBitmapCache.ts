import {
  canRetainThumbnailJob,
  createThumbnailBitmapResourceDescriptor,
  getThumbnailBitmapDecodeJobId,
  getThumbnailBitmapResourceId,
  releaseThumbnailRuntimeResource,
  reportThumbnailBitmapDecodeJob,
  reportThumbnailBitmapResource,
} from './thumbnailRuntimeReporting';
import { timelineRuntimeCoordinator } from './timelineRuntimeCoordinator';

// Decoded ImageBitmap cache for timeline thumbnails.
//
// thumbnailCacheService owns blob URLs for source thumbnails. Canvas renderers
// need decoded ImageBitmaps, but those decoded resources must be closed when
// source thumbnails are evicted or the media source is deleted.

const MAX_BITMAPS = 600;

const cache = new Map<string, ImageBitmap>(); // insertion order = LRU order
const inflight = new Set<string>();
const invalidatedUrls = new Set<string>();
const sourceUrls = new Map<string, Set<string>>();
const urlSources = new Map<string, Set<string>>();
// A refused decode is asked again on every paint of every visible thumbnail; with a full budget
// that cost ~40 ms per zoom frame in a 950-clip project. Refusals wait briefly before a retry.
const REFUSAL_RETRY_MS = 500;
const refusedUntil = new Map<string, number>();
const MAX_REFUSALS_TRACKED = 4096;

function noteRefusal(url: string): void {
  if (refusedUntil.size >= MAX_REFUSALS_TRACKED) refusedUntil.clear();
  refusedUntil.set(url, performance.now() + REFUSAL_RETRY_MS);
}

export function getThumbnailBitmap(url: string): ImageBitmap | null {
  const bmp = cache.get(url);
  if (bmp) {
    cache.delete(url);
    cache.set(url, bmp);
    return bmp;
  }
  return null;
}

export function hasThumbnailBitmap(url: string): boolean {
  return cache.has(url);
}

export function ensureThumbnailBitmap(
  url: string,
  onReady: () => void,
  mediaFileId?: string,
): void {
  registerThumbnailBitmapSource(url, mediaFileId);
  if (cache.has(url) || inflight.has(url) || invalidatedUrls.has(url)) return;
  const retryAt = refusedUntil.get(url);
  if (retryAt !== undefined) {
    if (performance.now() < retryAt) return;
    refusedUntil.delete(url);
  }

  const jobId = getThumbnailBitmapDecodeJobId(url);
  const jobAdmission = canRetainThumbnailJob({
    jobId,
    jobKind: 'thumbnail-bitmap-decode',
    mediaFileId,
    thumbnailUrl: url,
  });
  if (!jobAdmission.admitted) {
    unlinkUrl(url);
    noteRefusal(url);
    return;
  }

  const resource = createThumbnailBitmapResourceDescriptor(url, mediaFileId);
  const bitmapAdmission = timelineRuntimeCoordinator.canRetainResource(resource);
  if (!bitmapAdmission.admitted) {
    unlinkUrl(url);
    noteRefusal(url);
    return;
  }

  inflight.add(url);
  reportThumbnailBitmapDecodeJob(url, mediaFileId);
  fetch(url)
    .then((r) => r.blob())
    .then((blob) => createImageBitmap(blob))
    .then((bmp) => {
      inflight.delete(url);
      releaseThumbnailRuntimeResource(getThumbnailBitmapDecodeJobId(url));
      if (invalidatedUrls.has(url)) {
        invalidatedUrls.delete(url);
        bmp.close();
        return;
      }

      const admission = timelineRuntimeCoordinator.canRetainResource(resource);
      if (!admission.admitted) {
        bmp.close();
        unlinkUrl(url);
        return;
      }

      cache.set(url, bmp);
      reportThumbnailBitmapResource(url, mediaFileId);
      enforceBitmapLimit();
      onReady();
    })
    .catch(() => {
      inflight.delete(url);
      releaseThumbnailRuntimeResource(getThumbnailBitmapDecodeJobId(url));
    });
}

export function registerThumbnailBitmapSource(
  url: string,
  mediaFileId: string | undefined,
): void {
  if (!mediaFileId) return;

  let urls = sourceUrls.get(mediaFileId);
  if (!urls) {
    urls = new Set();
    sourceUrls.set(mediaFileId, urls);
  }
  urls.add(url);

  let sources = urlSources.get(url);
  if (!sources) {
    sources = new Set();
    urlSources.set(url, sources);
  }
  sources.add(mediaFileId);
}

export function closeByThumbnailUrls(urls: Iterable<string>): void {
  for (const url of [...urls]) {
    if (inflight.has(url)) {
      invalidatedUrls.add(url);
      releaseThumbnailRuntimeResource(getThumbnailBitmapDecodeJobId(url));
    }
    inflight.delete(url);
    closeCachedUrl(url);
    unlinkUrl(url);
  }
}

export function closeSource(mediaFileId: string): void {
  const urls = sourceUrls.get(mediaFileId);
  if (!urls) return;
  closeByThumbnailUrls([...urls]);
}

export function clearThumbnailBitmapCache(): void {
  closeByThumbnailUrls([...cache.keys()]);
  for (const url of inflight) {
    invalidatedUrls.add(url);
    releaseThumbnailRuntimeResource(getThumbnailBitmapDecodeJobId(url));
  }
  inflight.clear();
  sourceUrls.clear();
  urlSources.clear();
  refusedUntil.clear();
}

export function getThumbnailBitmapCacheSize(): number {
  return cache.size;
}

function enforceBitmapLimit(): void {
  while (cache.size > MAX_BITMAPS) {
    const oldest = cache.keys().next().value;
    if (oldest === undefined) return;
    closeCachedUrl(oldest);
    unlinkUrl(oldest);
  }
}

function closeCachedUrl(url: string): void {
  const bmp = cache.get(url);
  cache.delete(url);
  releaseThumbnailRuntimeResource(getThumbnailBitmapResourceId(url));
  bmp?.close();
}

function unlinkUrl(url: string): void {
  const sources = urlSources.get(url);
  if (sources) {
    for (const mediaFileId of sources) {
      const urls = sourceUrls.get(mediaFileId);
      urls?.delete(url);
      if (urls?.size === 0) {
        sourceUrls.delete(mediaFileId);
      }
    }
  }
  urlSources.delete(url);
}
