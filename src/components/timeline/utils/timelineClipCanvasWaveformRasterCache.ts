import { prefersSoftwareTimelineCanvas } from './timelineCanvasPlatform';

const MAX_RASTER_BYTES = 32 * 1024 * 1024;
const MAX_RASTER_ENTRIES = 512;
const MAX_BACKING_SIZE = 4096;
// Per source, one entry per clip key: multicam pieces share a source and must not evict each other.
const sourceEntries = new WeakMap<object, Map<string, RasterEntry>>();
const objectIds = new WeakMap<object, number>();
const rasters = new Map<RasterEntry, HTMLCanvasElement>();
let nextObjectId = 1;
let rasterBytes = 0;

interface RasterEntry {
  signature: readonly unknown[];
  bytes: number;
  height: number;
  /** Source time range the raster shows, when the caller gave one (enables stale reuse). */
  range?: { start: number; end: number };
}

/** Below this share of the requested range covered, a stale raster is not worth showing. */
const MIN_STALE_COVERAGE = 0.6;

/**
 * Draws the last raster of this clip mapped onto a new source time range, without repainting.
 * Used while the timeline zoom changes: the waveform moves and stretches with the zoom at the cost
 * of one drawImage and is painted sharp again once the zoom settles. Returns false when no raster
 * covers enough of the range; the caller then paints normally.
 */
export function drawStaleTimelineWaveformRaster(input: {
  ctx: CanvasRenderingContext2D;
  source: object;
  key: string;
  x: number; top: number; width: number; height: number;
  range: { start: number; end: number };
}): boolean {
  const entry = sourceEntries.get(input.source)?.get(input.key);
  const canvas = entry ? rasters.get(entry) : undefined;
  const cached = entry?.range;
  const { start, end } = input.range;
  if (!entry || !canvas || !cached || entry.height !== input.height || end <= start || cached.end <= cached.start) return false;
  const overlapStart = Math.max(start, cached.start);
  const overlapEnd = Math.min(end, cached.end);
  if ((overlapEnd - overlapStart) / (end - start) < MIN_STALE_COVERAGE) return false;
  const cachedSpan = cached.end - cached.start;
  const span = end - start;
  const sx = (overlapStart - cached.start) / cachedSpan * canvas.width;
  const sw = (overlapEnd - overlapStart) / cachedSpan * canvas.width;
  const dx = input.x + (overlapStart - start) / span * input.width;
  const dw = (overlapEnd - overlapStart) / span * input.width;
  if (!(sw > 0) || !(dw > 0)) return false;
  input.ctx.drawImage(canvas, sx, 0, sw, canvas.height, dx, input.top, dw, input.height);
  return true;
}

/** Dependencies use numeric IDs so the LRU never keeps source analysis alive. */
export function getWaveformRasterObjectId(value: object | null | undefined): number {
  if (!value) return 0;
  let id = objectIds.get(value);
  if (id === undefined) { id = nextObjectId++; objectIds.set(value, id); }
  return id;
}

export function drawCachedTimelineWaveformRaster(input: {
  ctx: CanvasRenderingContext2D;
  source: object;
  /** Distinguishes several clips drawing the same source (default: one entry per source). */
  key?: string;
  /** Width the raster is painted at; drawn stretched to `width` (zoom steps reuse one raster). */
  rasterWidth?: number;
  /** Source time range the raster shows; lets a zoom gesture reuse it via drawStaleTimelineWaveformRaster. */
  range?: { start: number; end: number };
  dependencies: readonly unknown[];
  x: number; top: number; width: number; height: number;
  paint: (ctx: CanvasRenderingContext2D) => void;
}): boolean {
  const { ctx, source, x, top, width, height } = input;
  if (!ctx.canvas || typeof document === 'undefined' || ctx.globalAlpha !== 1
    || ctx.globalCompositeOperation !== 'source-over' || ctx.filter !== 'none'
    || ctx.shadowBlur > 0) return false;
  const dpr = typeof window === 'undefined' ? 1 : Math.min(window.devicePixelRatio || 1, 2);
  const rasterWidth = input.rasterWidth ?? width;
  const backingWidth = Math.ceil(rasterWidth * dpr);
  const backingHeight = Math.ceil(height * dpr);
  if (!Number.isFinite(backingWidth) || !Number.isFinite(backingHeight)
    || backingWidth <= 0 || backingHeight <= 0 || backingWidth > MAX_BACKING_SIZE || backingHeight > MAX_BACKING_SIZE) return false;
  const bytes = backingWidth * backingHeight * 4;
  if (bytes > MAX_RASTER_BYTES) return false;
  const signature = [rasterWidth, height, dpr, ...input.dependencies];
  const key = input.key ?? '';
  let entries = sourceEntries.get(source);
  if (!entries) { entries = new Map(); sourceEntries.set(source, entries); }
  let entry = entries.get(key);
  let canvas = entry && signature.length === entry.signature.length
    && signature.every((value, index) => Object.is(value, entry!.signature[index]))
    ? rasters.get(entry)
    : undefined;
  if (!canvas) {
    try {
      canvas = document.createElement('canvas');
      canvas.width = backingWidth;
      canvas.height = backingHeight;
      const rasterCtx = canvas.getContext('2d', prefersSoftwareTimelineCanvas() ? { willReadFrequently: true } : undefined);
      if (!rasterCtx) return false;
      rasterCtx.setTransform(dpr, 0, 0, dpr, 0, 0);
      input.paint(rasterCtx);
    } catch { return false; }
    if (entry && rasters.has(entry)) {
      const previous = rasters.get(entry)!;
      rasters.delete(entry);
      rasterBytes -= entry.bytes;
      previous.width = 0;
      previous.height = 0;
    }
    entry = { signature, bytes, height, range: input.range };
    entries.set(key, entry);
    rasterBytes += bytes;
  } else {
    rasters.delete(entry!);
  }
  rasters.set(entry!, canvas);
  while (rasterBytes > MAX_RASTER_BYTES || rasters.size > MAX_RASTER_ENTRIES) {
    const oldest = rasters.keys().next().value as RasterEntry;
    const discarded = rasters.get(oldest)!;
    rasters.delete(oldest);
    rasterBytes -= oldest.bytes;
    // Release backing pixels immediately instead of waiting for browser GC.
    discarded.width = 0;
    discarded.height = 0;
  }
  ctx.drawImage(canvas, 0, 0, backingWidth, backingHeight, x, top, width, height);
  return true;
}
