import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react';

const VIEWPORT_MARGIN_PX = 160;
const HIDDEN_RECHECK_MS = 1000;

/**
 * Whether the lane lies in (or near) its scrolling section right now, from live geometry; null
 * before layout (zero size). IntersectionObserver events alone can be missed, for example when
 * the section element is replaced or a lane is resized or reordered, which left lanes in view
 * stuck as empty placeholders.
 */
function laneInView(element: HTMLElement): boolean | null {
  const rect = element.getBoundingClientRect();
  if (rect.width === 0 && rect.height === 0) return null;
  const root = element.closest('.timeline-section-viewport');
  const bounds = root ? root.getBoundingClientRect() : { top: 0, bottom: window.innerHeight };
  return rect.bottom > bounds.top - VIEWPORT_MARGIN_PX && rect.top < bounds.bottom + VIEWPORT_MARGIN_PX;
}

interface TimelineTrackViewportProps {
  enabled: boolean;
  forceVisible: boolean;
  height: number;
  trackId: string;
  children: ReactNode;
}

/** Keep lane geometry for scrolling while unmounting offscreen GPU/worker owners. */
export function TimelineTrackViewport({
  enabled, forceVisible, height, trackId, children,
}: TimelineTrackViewportProps) {
  const ref = useRef<HTMLDivElement>(null);
  const [visible, setVisible] = useState(false);
  const canObserve = typeof IntersectionObserver !== 'undefined';
  useLayoutEffect(() => {
    if (!enabled || !canObserve || !ref.current) return;
    const element = ref.current;
    // Observe the scrolling section, not the whole document. A section can be
    // clipped by another panel while still lying inside the browser viewport.
    const root = element.closest('.timeline-section-viewport');
    let releaseTimer: ReturnType<typeof setTimeout> | undefined;
    const observer = new IntersectionObserver(([entry]) => {
      if (!entry) return;
      clearTimeout(releaseTimer);
      if (entry.isIntersecting) {
        setVisible(true);
      } else {
        // Brief reversals at the viewport edge should reuse the canvas/worker.
        // Sustained scrolling still releases resources shortly after exit,
        // unless the lane is in fact in view by then.
        releaseTimer = setTimeout(() => { if (laneInView(element) !== true) setVisible(false); }, 200);
      }
    }, { root, rootMargin: `${VIEWPORT_MARGIN_PX}px 0px` });
    observer.observe(element);
    if (laneInView(element) === true) setVisible(true);
    return () => { clearTimeout(releaseTimer); observer.disconnect(); };
  }, [canObserve, enabled]);

  // A placeholder re-checks its geometry now and then, so a missed observer event cannot hide a
  // lane that is on screen for good (reading one rect per hidden lane and second is cheap).
  useEffect(() => {
    if (!enabled || !canObserve || visible) return;
    const timer = setInterval(() => {
      const element = ref.current;
      if (element && laneInView(element) === true) setVisible(true);
    }, HIDDEN_RECHECK_MS);
    return () => clearInterval(timer);
  }, [canObserve, enabled, visible]);

  if (!enabled) return children;
  return (
    <div ref={ref} className="timeline-track-viewport" style={{ height, flexShrink: 0 }}>
      {visible || forceVisible || !canObserve ? children : (
        <div className="track-lane" data-track-id={trackId}
          data-dock-layout-child-anim-id={`timeline-track-lane:${trackId}`}
          data-virtualized="true" style={{ height }} />
      )}
    </div>
  );
}
