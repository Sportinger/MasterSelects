import { cleanup, render } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ClipKeyframeTicks } from '../../src/components/timeline/components/ClipKeyframeTicks';
import { buildTimelineTrackClipShellGeometry } from '../../src/components/timeline/utils/timelineTrackGeometryAdapter';
import { COMPACT_CLIP_HEIGHT_PX, TRIM_TOUCH_SLOP_PX, compactClipEdgeGuardPx } from '../../src/components/timeline/utils/timelineNarrowClip';
import type { ClipInteractionShellRect } from '../../src/components/timeline/interactionShell/types';

// On low tracks (Audio Focus) the left edge of a clip was covered by the fade handle and keyframe
// ticks, and a drag on the edge made a fade instead of a trim. Below COMPACT_CLIP_HEIGHT_PX the edge wins.

afterEach(cleanup);

const INSET = 2;
const geometry = (clipHeight: number, options: { width?: number; fadeIn?: number; touchSlop?: number } = {}) => buildTimelineTrackClipShellGeometry({
  clip: { startTime: 1, duration: (options.width ?? 300) / 60 },
  timeToPixel: time => time * 60,
  baseHeight: clipHeight + INSET * 2,
  scrollX: 0,
  viewportWidth: 1600,
  canvasContentWidth: 4000,
  clipVerticalInsetPx: INSET,
  shellHandleWidthPx: 8,
  fadeHandleSizePx: 12,
  trimTouchSlopPx: options.touchSlop ?? 0,
  fade: { fadeInDuration: options.fadeIn ?? 0, fadeOutDuration: 0 },
});

const overlaps = (a?: ClipInteractionShellRect, b?: ClipInteractionShellRect) => !!a && !!b
  && a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;

describe('clip edges on low tracks', () => {
  it('keeps the fade handles out of the trim edges below the compact height', () => {
    const low = geometry(COMPACT_CLIP_HEIGHT_PX - 20);
    for (const edge of ['left', 'right'] as const) {
      expect(low.fadeHandles[edge], `${edge} fade handle`).toBeDefined();
      expect(overlaps(low.fadeHandles[edge], low.trimHandles[edge]), `${edge} fade covers the trim edge`).toBe(false);
    }
  });

  it('keeps the fade handles out of the wider trim target of a finger (TRIM_TOUCH_SLOP_PX) on low clips', () => {
    const low = geometry(30, { touchSlop: TRIM_TOUCH_SLOP_PX });
    const reach = (rect?: ClipInteractionShellRect) => rect && { ...rect, x: rect.x - TRIM_TOUCH_SLOP_PX, width: rect.width + 2 * TRIM_TOUCH_SLOP_PX };
    for (const edge of ['left', 'right'] as const) {
      expect(low.fadeHandles[edge], `${edge} fade handle`).toBeDefined();
      expect(overlaps(low.fadeHandles[edge], reach(low.trimHandles[edge])), `${edge} fade covers the finger target`).toBe(false);
    }
    const narrow = geometry(30, { width: 80, touchSlop: TRIM_TOUCH_SLOP_PX });
    expect(overlaps(narrow.fadeHandles.left, narrow.fadeHandles.right)).toBe(false);
    expect(compactClipEdgeGuardPx(30, 8, TRIM_TOUCH_SLOP_PX)).toBe(22);
  });

  it('leaves fade handles of tall clips at the corners, where they never took the whole edge', () => {
    const tall = geometry(COMPACT_CLIP_HEIGHT_PX + 10);
    expect(tall.fadeHandles.left?.x).toBe(tall.clip.x);
    expect(tall.fadeHandles.right?.x).toBe(tall.clip.x + tall.clip.width - 12);
  });

  it('keeps a fade handle at the end of an existing fade, and the narrowest clips with handles still fit both', () => {
    const faded = geometry(30, { fadeIn: 1 });
    expect(faded.fadeHandles.left?.x).toBe(faded.clip.x + 60 - 6);
    const narrow = geometry(30, { width: 80 });
    expect(overlaps(narrow.fadeHandles.left, narrow.fadeHandles.right)).toBe(false);
    expect(overlaps(narrow.fadeHandles.left, narrow.trimHandles.left)).toBe(false);
  });

  it('lets the trim edge take the pointer from keyframe ticks on the edge of a low clip', () => {
    const guard = compactClipEdgeGuardPx(30, 8);
    expect(guard).toBe(12);
    expect(compactClipEdgeGuardPx(COMPACT_CLIP_HEIGHT_PX, 8)).toBe(0);
    const result = render(<ClipKeyframeTicks
      groups={[{ time: 0, keyframeIds: ['start'] }, { time: 5, keyframeIds: ['middle'] }, { time: 10, keyframeIds: ['end'] }]}
      displayDuration={10}
      clipWidthPx={300}
      edgeGuardPx={guard}
      isTrackLocked={false}
      formatTime={String}
      onTickMouseDown={vi.fn()}
    />);
    const [start, middle, end] = result.getAllByRole('button');
    expect(start).toHaveClass('yields-to-edge');
    expect(middle).not.toHaveClass('yields-to-edge');
    expect(end).toHaveClass('yields-to-edge');
  });
});
