import type { LayerSourceRect } from '../types/layers';

/**
 * Normalized source region of a clip (`clip.sourceRect`): x/y/width/height from 0 to 1,
 * origin at the top left of the source. In 2D the compositor stretches the region over the
 * unchanged layer; a 3D plane takes the region's size (see docs/Features/3D-Internals.md).
 */

/** Smallest side a source region may have, as a fraction of the source. */
export const MIN_SOURCE_RECT_SIZE = 0.0001;

const EDGE_TOLERANCE = 1e-6;

export type SourceRectParseResult =
  | { ok: true; rect: LayerSourceRect | undefined }
  | { ok: false; error: string };

export function isFullSourceRect(rect: LayerSourceRect): boolean {
  return Math.abs(rect.x) <= EDGE_TOLERANCE
    && Math.abs(rect.y) <= EDGE_TOLERANCE
    && Math.abs(rect.width - 1) <= EDGE_TOLERANCE
    && Math.abs(rect.height - 1) <= EDGE_TOLERANCE;
}

/**
 * Validates an authored source region. `null` clears it; the whole source is also stored as
 * cleared (undefined). Values outside the source are rejected rather than clamped.
 */
export function parseSourceRect(value: unknown): SourceRectParseResult {
  if (value === null) return { ok: true, rect: undefined };
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    return { ok: false, error: 'sourceRect must be an object { x, y, width, height } with values from 0 to 1, or null to clear it' };
  }
  const record = value as Record<string, unknown>;
  for (const field of ['x', 'y', 'width', 'height'] as const) {
    const fieldValue = record[field];
    if (typeof fieldValue !== 'number' || !Number.isFinite(fieldValue)) {
      return { ok: false, error: `sourceRect.${field} must be a finite number from 0 to 1` };
    }
  }
  const { x, y, width, height } = record as unknown as LayerSourceRect;
  if (x < 0 || y < 0) {
    return { ok: false, error: 'sourceRect.x and sourceRect.y must be >= 0 (normalized, origin top left)' };
  }
  if (width < MIN_SOURCE_RECT_SIZE || height < MIN_SOURCE_RECT_SIZE) {
    return { ok: false, error: `sourceRect.width and sourceRect.height must be at least ${MIN_SOURCE_RECT_SIZE} (normalized)` };
  }
  if (x + width > 1 + EDGE_TOLERANCE || y + height > 1 + EDGE_TOLERANCE) {
    return { ok: false, error: 'sourceRect must stay inside the source: x + width <= 1 and y + height <= 1' };
  }
  const rect = { x, y, width: Math.min(width, 1 - x), height: Math.min(height, 1 - y) };
  return { ok: true, rect: isFullSourceRect(rect) ? undefined : rect };
}

/**
 * Render-side reading of a stored region: the usable part inside the source, or undefined
 * for the whole source. `invalid` reports a stored region that could not be used at all.
 */
export function resolveRenderSourceRect(
  rect: LayerSourceRect | undefined,
): { rect: LayerSourceRect | undefined; invalid: boolean } {
  if (!rect) return { rect: undefined, invalid: false };
  const values = [rect.x, rect.y, rect.width, rect.height];
  if (!values.every(Number.isFinite)) return { rect: undefined, invalid: true };
  const x = Math.min(Math.max(rect.x, 0), 1);
  const y = Math.min(Math.max(rect.y, 0), 1);
  const width = Math.min(rect.width, 1 - x);
  const height = Math.min(rect.height, 1 - y);
  if (width < MIN_SOURCE_RECT_SIZE || height < MIN_SOURCE_RECT_SIZE) return { rect: undefined, invalid: true };
  const resolved = { x, y, width, height };
  return { rect: isFullSourceRect(resolved) ? undefined : resolved, invalid: false };
}
