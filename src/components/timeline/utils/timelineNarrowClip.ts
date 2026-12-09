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

/**
 * Low clips (Audio Focus, small track heights) leave little room on an edge. Below this height the edge
 * wins: fade handles start where the trim edge ends, keyframe ticks on the edge let the trim through, and
 * the in-clip audio edit bar folds into its count. Fades stay reachable in the menu and the inspector.
 */
export const COMPACT_CLIP_HEIGHT_PX = 56;

export function isCompactClipHeight(clipHeightPx: number): boolean {
  return clipHeightPx < COMPACT_CLIP_HEIGHT_PX;
}

/** Half the width of a keyframe tick's hit area (16 px). */
const KEYFRAME_TICK_HALF_WIDTH_PX = 8;

/** How far a finger's trim target reaches past the handle; keep in sync with `.shell-trim-handle::before` in TimelineClip.css. */
export const TRIM_TOUCH_SLOP_PX = 10;

/** The extra trim reach of the current primary pointer: TRIM_TOUCH_SLOP_PX for a finger, 0 for a mouse or pen. */
export function trimEdgeTouchSlopPx(): number {
  return typeof window !== 'undefined' && window.matchMedia?.('(pointer: coarse)').matches ? TRIM_TOUCH_SLOP_PX : 0;
}

/** How close to a clip edge a keyframe tick yields to the trim edge, in pixels; 0 on clips of normal height. */
export function compactClipEdgeGuardPx(clipHeightPx: number, trimHandleWidthPx: number, touchSlopPx = 0): number {
  return isCompactClipHeight(clipHeightPx) ? trimHandleWidthPx / 2 + touchSlopPx + KEYFRAME_TICK_HALF_WIDTH_PX : 0;
}

/**
 * On low clips the edge wins: fade handles start where the trim edge ends. Clips narrower than
 * NARROW_CLIP_PX have no fade handles at all, so there is always room for both.
 */
export function keepFadeHandlesOffLowClipEdges(
  fadeHandleX: { left: number; right: number },
  clip: { left: number; width: number; height: number; trimHandleWidth: number; fadeHandleSize: number; touchSlopPx?: number },
): { leftFadeHandleX: number; rightFadeHandleX: number } {
  if (!isCompactClipHeight(clip.height)) return { leftFadeHandleX: fadeHandleX.left, rightFadeHandleX: fadeHandleX.right };
  // With a finger the trim target reaches TRIM_TOUCH_SLOP_PX further into the clip; the fade handle starts after it.
  const edgeZone = clip.trimHandleWidth / 2 + (clip.touchSlopPx ?? 0);
  return {
    leftFadeHandleX: Math.max(clip.left + edgeZone, fadeHandleX.left),
    rightFadeHandleX: Math.min(clip.left + clip.width - edgeZone - clip.fadeHandleSize, fadeHandleX.right),
  };
}

export type ClipTrimEdge = 'left' | 'right';

/**
 * How far an edge's trim target reaches into the clip: half the handle plus a finger's slop, but never more
 * than a third of the clip, so on very short clips the middle third stays a move target and each edge keeps
 * its own third (2026-12-09). The same reach is used by the row's touch pointerdown and by the shell's slop.
 */
export function trimEdgeInwardReachPx(clipWidthPx: number, trimHandleWidthPx: number, touchSlopPx: number): number {
  return Math.max(0, Math.min(trimHandleWidthPx / 2 + touchSlopPx, clipWidthPx / 3));
}

/** The edge a pointer at `offsetPx` from the clip's left side trims, or null when it moves the clip. */
export function trimEdgeAtClipOffset(
  offsetPx: number,
  clipWidthPx: number,
  trimHandleWidthPx: number,
  touchSlopPx: number,
): ClipTrimEdge | null {
  const reach = trimEdgeInwardReachPx(clipWidthPx, trimHandleWidthPx, touchSlopPx);
  if (offsetPx < reach) return 'left';
  if (offsetPx > clipWidthPx - reach) return 'right';
  return null;
}

