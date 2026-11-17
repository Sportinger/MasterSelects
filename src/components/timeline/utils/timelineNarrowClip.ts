/**
 * Narrow clips (zoomed out, short shots) keep their width as a move target: below NARROW_CLIP_PX they
 * get no fade handles at all and only thin trim edges, and the pick whip is hidden; zooming in brings
 * the handles back. Corner-sized fade handles alone still left a 40 px clip with almost no grab area,
 * because a fade's handle sits at the fade's end, not at the corner (2026-11-17).
 */
export const NARROW_CLIP_PX = 80;
const MIN_NARROW_TRIM_HANDLE_PX = 3;

/** The fade handle size for a clip of this width in pixels; 0 means no fade handles. */
export function narrowClipFadeHandleSize(clipWidthPx: number, fadeHandleSizePx: number): number {
  return clipWidthPx >= NARROW_CLIP_PX ? fadeHandleSizePx : 0;
}

/** The trim edge width for a clip of this width in pixels. */
export function narrowClipTrimHandleWidth(clipWidthPx: number, handleWidthPx: number): number {
  if (clipWidthPx >= NARROW_CLIP_PX) return handleWidthPx;
  return clipWidthPx >= 30 ? Math.min(handleWidthPx, MIN_NARROW_TRIM_HANDLE_PX + 1) : MIN_NARROW_TRIM_HANDLE_PX;
}
