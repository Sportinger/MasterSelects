// Own pixel size of a solid clip. Without one a solid is as large as its composition
// (every solid made before sizes existed); with one its picture, and every effect on it,
// has exactly that many pixels, like an image of that size.

import type { SolidClipSize } from '../../types/timeline';
import { msg } from '../../i18n';

export const SOLID_CLIP_SIZE_MIN = 1;
export const SOLID_CLIP_SIZE_MAX = 16384;

export interface SolidClipSizePreset {
  id: string;
  label: string;
  width: number;
  height: number;
}

/** Common fixed sizes offered in Properties (PAL 768×576 is square-pixel 4:3 with 576 lines). */
export const SOLID_CLIP_SIZE_PRESETS: readonly SolidClipSizePreset[] = [
  { id: 'pal-square', label: msg('PAL 768×576'), width: 768, height: 576 },
  { id: 'pal', label: msg('PAL 720×576'), width: 720, height: 576 },
  { id: 'ntsc', label: msg('NTSC 640×480'), width: 640, height: 480 },
  { id: 'hd', label: msg('HD 1920×1080'), width: 1920, height: 1080 },
];

function sizeAxis(value: unknown): number | undefined {
  if (typeof value !== 'number' || !Number.isFinite(value)) return undefined;
  return Math.min(SOLID_CLIP_SIZE_MAX, Math.max(SOLID_CLIP_SIZE_MIN, Math.round(value)));
}

/** A valid size (whole pixels, 1..16384 per side) or undefined for "composition size". */
export function normalizeSolidClipSize(value: unknown): SolidClipSize | undefined {
  if (!value || typeof value !== 'object') return undefined;
  const width = sizeAxis((value as Partial<SolidClipSize>).width);
  const height = sizeAxis((value as Partial<SolidClipSize>).height);
  return width !== undefined && height !== undefined ? { width, height } : undefined;
}

export function solidClipSizesEqual(a: SolidClipSize | undefined, b: SolidClipSize | undefined): boolean {
  return a === b || (!!a && !!b && a.width === b.width && a.height === b.height);
}

/** Set on a solid canvas drawn at the clip's own size; the compositor then runs the solid's effects at that size. */
const OWN_SIZE_DATA_KEY = 'masterselectsSolidSize';

/** Marks (or unmarks) a solid canvas as drawn at the clip's own size, not the composition size. */
export function markSolidCanvasOwnSize(canvas: HTMLCanvasElement, size: SolidClipSize | undefined): void {
  if (!canvas.dataset) return;
  if (size) canvas.dataset[OWN_SIZE_DATA_KEY] = `${size.width}x${size.height}`;
  else delete canvas.dataset[OWN_SIZE_DATA_KEY];
}

/** True when this canvas is a solid drawn at an own size (solidSize). */
export function isSolidCanvasOwnSize(canvas: unknown): boolean {
  return Boolean((canvas as { dataset?: DOMStringMap } | null | undefined)?.dataset?.[OWN_SIZE_DATA_KEY]);
}
