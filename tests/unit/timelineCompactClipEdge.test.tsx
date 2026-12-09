import { cleanup, render } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ClipKeyframeTicks } from '../../src/components/timeline/components/ClipKeyframeTicks';
import { buildTimelineTrackClipShellGeometry } from '../../src/components/timeline/utils/timelineTrackGeometryAdapter';
import { COMPACT_CLIP_HEIGHT_PX, TRIM_TOUCH_SLOP_PX, compactClipEdgeGuardPx, trimEdgeAtClipOffset, trimEdgeInwardReachPx } from '../../src/components/timeline/utils/timelineNarrowClip';
import type { PointerEvent as ReactPointerEvent } from 'react';
import { renderHook } from '@testing-library/react';
import { useTimelineTrackClipTouchRowEvent } from '../../src/components/timeline/hooks/useTimelineTrackClipTouchRowEvent';
import { ClipTrimHandles } from '../../src/components/timeline/interactionShell/ClipTrimHandles';
import { PhoneTrimHandles } from '../../src/components/mobileSkin/timeline/PhoneTrimHandles';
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

// A finger has no hover, so on touch the edge handles were often not mounted and a finger on the edge moved the
// clip (live, 390 px, 2026-12-09). The touch pointerdown now decides trim or move itself, by one rule.
describe('trim or move under a finger', () => {
  it('trims within the edge reach, moves in the middle, and keeps the middle third of short clips for moving', () => {
    const at = (offset: number, width: number, slop = TRIM_TOUCH_SLOP_PX) => trimEdgeAtClipOffset(offset, width, 8, slop);
    // A wide clip: half the 8 px handle plus the 10 px finger slop on each side.
    expect([at(1, 200), at(13.9, 200), at(14.1, 200), at(100, 200), at(185.9, 200), at(186.1, 200), at(199, 200)])
      .toEqual(['left', 'left', null, null, null, 'right', 'right']);
    // A mouse or pen gets no slop.
    expect([at(3, 200, 0), at(5, 200, 0), at(197, 200, 0)]).toEqual(['left', null, 'right']);
    // Short clips: each edge a third, the middle third moves.
    for (const width of [9, 24, 30]) {
      const reach = trimEdgeInwardReachPx(width, 8, TRIM_TOUCH_SLOP_PX);
      expect(reach, `${width} px`).toBeCloseTo(width / 3);
      expect([at(0.5, width), at(width / 2, width), at(width - 0.5, width)], `${width} px`).toEqual(['left', null, 'right']);
    }
  });

  const touchRow = (pointerType: string, clientX: number) => {
    const row = document.createElement('div');
    row.getBoundingClientRect = () => ({ left: 0, top: 0, right: 400, bottom: 40, width: 400, height: 40, x: 0, y: 0, toJSON: () => ({}) });
    document.body.appendChild(row);
    const onClipMouseDown = vi.fn();
    const onTrimStart = vi.fn();
    const { result, unmount } = renderHook(() => useTimelineTrackClipTouchRowEvent({
      handleTimelineToolPointerClick: vi.fn(() => false),
      hitTestClipAtClientX: vi.fn(() => 'clip-1'),
      onClipDoubleClick: vi.fn(),
      onClipMouseDown,
      setHoveredClipId: vi.fn(),
      // The clip spans 100..300 px in the row.
      touchTrim: { start: onTrimStart, edgeAt: (x, rowEl, _clipId, type) => trimEdgeAtClipOffset(
        x - rowEl.getBoundingClientRect().left - 100, 200, 8, type === 'touch' ? TRIM_TOUCH_SLOP_PX : 0) },
    }));
    result.current({
      pointerType, button: 0, pointerId: 3, clientX, clientY: 20, target: row, currentTarget: row,
      preventDefault: vi.fn(), stopPropagation: vi.fn(),
    } as unknown as ReactPointerEvent<HTMLDivElement>);
    unmount();
    row.remove();
    return { move: onClipMouseDown.mock.calls.length, trim: onTrimStart.mock.calls.map((call) => call[2]) };
  };

  it('starts the trim from the row when a finger lands on the edge, without hover handles', () => {
    expect(touchRow('touch', 108)).toEqual({ move: 0, trim: ['left'] });
    expect(touchRow('touch', 292)).toEqual({ move: 0, trim: ['right'] });
    expect(touchRow('touch', 200)).toEqual({ move: 1, trim: [] });
    expect(touchRow('pen', 108), 'a pen has no finger slop').toEqual({ move: 1, trim: [] });
    expect(touchRow('pen', 101)).toEqual({ move: 0, trim: ['left'] });
  });

  it('caps the finger target of the shell handles at a third of a short clip', () => {
    const { container } = render(<ClipTrimHandles
      context={{
        clip: { id: 'c', name: 'c', startTime: 0, duration: 1, inPoint: 0, outPoint: 1 },
        geometry: {
          clip: { x: 0, y: 0, width: 24, height: 40 },
          trimHandles: { left: { x: -1.5, y: 0, width: 3, height: 40 }, right: { x: 22.5, y: 0, width: 3, height: 40 } },
        },
        activeModules: { trim: { enabled: true, activeEdges: [] } },
      } as never}
    />);
    const inner = [...container.querySelectorAll<HTMLElement>('.shell-trim-handle')].map((el) => el.style.getPropertyValue('--trim-touch-inner'));
    expect(inner).toEqual(['6.5px', '6.5px']); // a third of 24 px is 8 px, minus half the 3 px handle
  });
});

describe('phone trim handles (/m)', () => {
  const handles = (widthPx: number) => {
    const { container, unmount } = render(<PhoneTrimHandles
      clip={{ id: 'c', name: 'c', trackId: 't', startTime: 1, duration: widthPx / 100, inPoint: 0, outPoint: widthPx / 100 } as never}
      zoom={100} laneHeight={24} windowStart={0} windowEnd={100} activeEdge={null}
    />);
    const rects = [...container.querySelectorAll<HTMLElement>('.phone-trim-handle')]
      .map((el) => ({ left: parseFloat(el.style.left), right: parseFloat(el.style.left) + parseFloat(el.style.width) }));
    unmount();
    return rects;
  };

  it('keeps the 44 px finger target on wide clips and the middle third of short clips free for moving', () => {
    expect(handles(200)).toEqual([{ left: 78, right: 122 }, { left: 278, right: 322 }]);
    const [start, end] = handles(30);
    expect(start).toEqual({ left: 78, right: 110 }); // 22 px outside, a third of 30 px inside
    expect(end).toEqual({ left: 120, right: 152 });
  });
});

