import { useCallback, useEffect, useRef } from 'react';
import type {
  Dispatch,
  MouseEvent as ReactMouseEvent,
  PointerEvent as ReactPointerEvent,
  SetStateAction,
} from 'react';

import type { TimelineTrackProps } from '../types';
import { isTimelineActiveTarget } from '../utils/timelineActiveTargets';
import { elementUnderTouch } from '../utils/timelineTouchTarget';
import type { ClipTrimEdge } from '../utils/timelineNarrowClip';

interface TimelineTrackClipTouchRowEventArgs {
  handleTimelineToolPointerClick: (
    event: ReactMouseEvent<HTMLDivElement>,
    clipId: string,
  ) => boolean;
  hitTestClipAtClientX: (clientX: number, rowEl: HTMLElement) => string | null;
  onClipDoubleClick: TimelineTrackProps['onClipDoubleClick'];
  onClipMouseDown: TimelineTrackProps['onClipMouseDown'];
  onTouchPointerHandled?: (clientX: number, clientY: number) => void;
  setHoveredClipId: Dispatch<SetStateAction<string | null>>;
  touchTrim?: ClipTouchTrim;
}

/** Trim from the row: which edge a finger or pen at this point trims (null moves the clip), and the trim start. */
export interface ClipTouchTrim {
  edgeAt: (clientX: number, rowEl: HTMLElement, clipId: string, pointerType: string) => ClipTrimEdge | null;
  start: TimelineTrackProps['onTrimStart'];
}

interface CompletedClipTouchTap {
  clipId: string;
  completedAt: number;
  x: number;
  y: number;
}

const TOUCH_DOUBLE_TAP_INTERVAL_MS = 320;
const TOUCH_DOUBLE_TAP_DISTANCE_PX = 36;
const TOUCH_TAP_MAX_DURATION_MS = 240;
const TOUCH_TAP_MOVE_TOLERANCE_PX = 12;

function suppressTouchDoubleTapCompatibilityEvents(): void {
  const suppress = (event: MouseEvent) => {
    event.preventDefault();
    event.stopImmediatePropagation();
  };
  const remove = () => {
    document.removeEventListener('click', suppress, true);
    document.removeEventListener('dblclick', suppress, true);
  };
  document.addEventListener('click', suppress, true);
  document.addEventListener('dblclick', suppress, true);
  window.setTimeout(remove, 400);
}

export function useTimelineTrackClipTouchRowEvent({
  handleTimelineToolPointerClick,
  hitTestClipAtClientX,
  onClipDoubleClick,
  onClipMouseDown,
  onTouchPointerHandled,
  setHoveredClipId,
  touchTrim,
}: TimelineTrackClipTouchRowEventArgs) {
  const previousTapRef = useRef<CompletedClipTouchTap | null>(null);
  const cancelTapTrackingRef = useRef<(() => void) | null>(null);

  useEffect(() => () => cancelTapTrackingRef.current?.(), []);

  return useCallback((event: ReactPointerEvent<HTMLDivElement>) => {
    // Touch and pen do not produce a usable mousemove stream on iPad Safari.
    // Mouse input stays on the row's mouse handler for secondary-button tools.
    if (event.pointerType === 'mouse' || event.button !== 0) return;
    // The touch point decides, not the element the browser adjusted the touch onto (timelineTouchTarget.ts).
    // A fade handle follows the mouse only, so a finger on it trims or moves like the clip under it.
    const target = elementUnderTouch(event);
    if (isTimelineActiveTarget(target) && !target?.closest('[data-shell-fade-edge]')) return;
    // The row handles this touch: a control the browser moved it onto must not also get the tap's mouse events.
    if (isTimelineActiveTarget(event.target)) event.preventDefault();
    const hit = hitTestClipAtClientX(event.clientX, event.currentTarget);
    if (!hit) return;
    const clipId = hit;
    onTouchPointerHandled?.(event.clientX, event.clientY);
    setHoveredClipId(clipId);

    const startedAt = Date.now();
    const previousTap = previousTapRef.current;
    const isDoubleTap = previousTap !== null
      && previousTap.clipId === clipId
      && startedAt - previousTap.completedAt <= TOUCH_DOUBLE_TAP_INTERVAL_MS
      && Math.hypot(event.clientX - previousTap.x, event.clientY - previousTap.y) <= TOUCH_DOUBLE_TAP_DISTANCE_PX;

    if (isDoubleTap) {
      previousTapRef.current = null;
      cancelTapTrackingRef.current?.();
      event.preventDefault();
      event.stopPropagation();
      suppressTouchDoubleTapCompatibilityEvents();
      onClipDoubleClick(event as unknown as ReactMouseEvent<HTMLDivElement>, clipId);
      return;
    }

    cancelTapTrackingRef.current?.();
    const pointerId = event.pointerId;
    const startX = event.clientX;
    const startY = event.clientY;
    let moved = false;

    const cleanup = () => {
      window.removeEventListener('pointermove', handlePointerMove, true);
      window.removeEventListener('pointerup', handlePointerUp, true);
      window.removeEventListener('pointercancel', handlePointerCancel, true);
      if (cancelTapTrackingRef.current === cleanup) cancelTapTrackingRef.current = null;
    };
    function handlePointerMove(pointerEvent: PointerEvent) {
      if (pointerEvent.pointerId !== pointerId) return;
      if (Math.hypot(pointerEvent.clientX - startX, pointerEvent.clientY - startY) > TOUCH_TAP_MOVE_TOLERANCE_PX) {
        moved = true;
      }
    }
    function handlePointerUp(pointerEvent: PointerEvent) {
      if (pointerEvent.pointerId !== pointerId) return;
      cleanup();
      const completedAt = Date.now();
      previousTapRef.current = !moved && completedAt - startedAt <= TOUCH_TAP_MAX_DURATION_MS
        ? { clipId, completedAt, x: pointerEvent.clientX, y: pointerEvent.clientY }
        : null;
    }
    function handlePointerCancel(pointerEvent: PointerEvent) {
      if (pointerEvent.pointerId !== pointerId) return;
      cleanup();
      previousTapRef.current = null;
    }

    window.addEventListener('pointermove', handlePointerMove, true);
    window.addEventListener('pointerup', handlePointerUp, true);
    window.addEventListener('pointercancel', handlePointerCancel, true);
    cancelTapTrackingRef.current = cleanup;

    if (handleTimelineToolPointerClick(event, clipId)) return;
    // A finger has no hover, so the edge handles may not be mounted yet: decide trim or move here, at the
    // touch itself, by the same reach the handles use (see trimEdgeAtClipOffset).
    const edge = touchTrim?.edgeAt(event.clientX, event.currentTarget, clipId, event.pointerType);
    if (touchTrim && edge) {
      event.stopPropagation();
      touchTrim.start(event as unknown as ReactMouseEvent, clipId, edge);
      return;
    }
    onClipMouseDown(event, clipId);
  }, [
    handleTimelineToolPointerClick,
    hitTestClipAtClientX,
    onClipDoubleClick,
    onClipMouseDown,
    onTouchPointerHandled,
    setHoveredClipId,
    touchTrim,
  ]);
}
