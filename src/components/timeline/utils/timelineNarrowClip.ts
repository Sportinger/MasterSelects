/**
 * Narrow clips (zoomed out, short shots) keep most of their width as a move target: their fade handles
 * shrink into the very top corners and the pick whip is hidden (2026-11-17).
 */
export const NARROW_CLIP_PX = 80;
const MIN_NARROW_FADE_HANDLE_PX = 5;

/** The fade handle size for a clip of this width in pixels. */
export function narrowClipFadeHandleSize(clipWidthPx: number, fadeHandleSizePx: number): number {
  if (clipWidthPx >= NARROW_CLIP_PX) return fadeHandleSizePx;
  return Math.max(MIN_NARROW_FADE_HANDLE_PX, Math.min(fadeHandleSizePx, Math.round(clipWidthPx * 0.12)));
}
