import { act, cleanup, render } from '@testing-library/react';
import { useEffect } from 'react';
import { afterEach, expect, it, vi } from 'vitest';
import { TimelineTrackViewport } from '../../src/components/timeline/components/TimelineTrackViewport';

afterEach(() => { cleanup(); vi.useRealTimers(); vi.unstubAllGlobals(); });

it('releases offscreen lane resources while preserving scroll geometry and remounts on entry', () => {
  vi.useFakeTimers();
  let notify: IntersectionObserverCallback = () => {};
  const release = vi.fn();
  const acquire = vi.fn();
  vi.stubGlobal('IntersectionObserver', class {
    constructor(callback: IntersectionObserverCallback) { notify = callback; }
    observe() {}
    disconnect() {}
  });
  function ResourceOwner() { useEffect(() => { acquire(); return release; }, []); return <canvas />; }
  const view = render(<TimelineTrackViewport enabled forceVisible={false} height={64} trackId="video-1"><ResourceOwner /></TimelineTrackViewport>);
  expect(acquire).not.toHaveBeenCalled();
  expect((view.container.firstChild as HTMLElement).style.height).toBe('64px');
  const visibility = (isIntersecting: boolean) => act(() => notify([{ isIntersecting } as IntersectionObserverEntry], {} as IntersectionObserver));
  visibility(true);
  expect(acquire).toHaveBeenCalledTimes(1);
  visibility(false);
  expect(release).not.toHaveBeenCalled();
  visibility(true);
  act(() => vi.advanceTimersByTime(250));
  expect(acquire).toHaveBeenCalledTimes(1);
  expect(release).not.toHaveBeenCalled();
  visibility(false);
  act(() => vi.advanceTimersByTime(200));
  expect(release).toHaveBeenCalledTimes(1);
  expect(view.container.querySelector('[data-track-id="video-1"]')).not.toBeNull();
  visibility(true);
  expect(acquire).toHaveBeenCalledTimes(2);
});

it('keeps offscreen lanes interactive during gestures and falls back without IntersectionObserver', () => {
  vi.stubGlobal('IntersectionObserver', class { observe() {} disconnect() {} });
  const view = render(<TimelineTrackViewport enabled forceVisible height={30} trackId="video-1"><button>Clip</button></TimelineTrackViewport>);
  expect(view.getByText('Clip')).toBeTruthy();
  vi.stubGlobal('IntersectionObserver', undefined);
  view.rerender(<TimelineTrackViewport enabled forceVisible={false} height={30} trackId="video-1"><button>Clip</button></TimelineTrackViewport>);
  expect(view.getByText('Clip')).toBeTruthy();
});

it('pins a dragged lane without allocating render resources for its offscreen neighbours', () => {
  vi.stubGlobal('IntersectionObserver', class { observe() {} disconnect() {} });
  let liveResources = 0;
  function ResourceOwner() {
    useEffect(() => { liveResources++; return () => { liveResources--; }; }, []);
    return <canvas />;
  }
  const rows = (dragged: number | null) => Array.from({ length: 100 }, (_, index) => (
    <TimelineTrackViewport key={index} enabled forceVisible={index === dragged}
      height={30} trackId={`track-${index}`}><ResourceOwner /></TimelineTrackViewport>
  ));
  const view = render(<>{rows(null)}</>);
  expect(liveResources).toBe(0);
  view.rerender(<>{rows(50)}</>);
  expect(liveResources).toBe(1);
  expect(view.container.querySelectorAll('[data-track-id]')).toHaveLength(99);
  view.rerender(<>{rows(null)}</>);
  expect(liveResources).toBe(0);
});

it('shows a lane that is on screen even when the observer never reports it (2026-11-16 stuck title lanes)', () => {
  vi.useFakeTimers();
  let notify: IntersectionObserverCallback = () => {};
  vi.stubGlobal('IntersectionObserver', class {
    constructor(callback: IntersectionObserverCallback) { notify = callback; }
    observe() {}
    disconnect() {}
  });
  let inView = true;
  const rect = () => ({ top: inView ? 100 : 5000, bottom: inView ? 160 : 5060, left: 0, right: 500, width: 500, height: 60, x: 0, y: inView ? 100 : 5000, toJSON() {} }) as DOMRect;
  const spy = vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(function (this: HTMLElement) {
    return this.classList.contains('timeline-track-viewport') ? rect() : ({ top: 0, bottom: 400, left: 0, right: 500, width: 500, height: 400, x: 0, y: 0, toJSON() {} } as DOMRect);
  });
  try {
    const view = render(<TimelineTrackViewport enabled forceVisible={false} height={60} trackId="video-titel"><button>Title clip</button></TimelineTrackViewport>);
    // On screen at mount: shown without waiting for an observer event.
    expect(view.queryByText('Title clip')).toBeTruthy();
    // A stale "not intersecting" event does not hide a lane that is still on screen.
    act(() => notify([{ isIntersecting: false } as IntersectionObserverEntry], {} as IntersectionObserver));
    act(() => vi.advanceTimersByTime(250));
    expect(view.queryByText('Title clip')).toBeTruthy();
    // Really scrolled away: released, then shown again by the periodic check without any event.
    inView = false;
    act(() => notify([{ isIntersecting: false } as IntersectionObserverEntry], {} as IntersectionObserver));
    act(() => vi.advanceTimersByTime(250));
    expect(view.queryByText('Title clip')).toBeNull();
    inView = true;
    act(() => vi.advanceTimersByTime(1100));
    expect(view.queryByText('Title clip')).toBeTruthy();
  } finally {
    spy.mockRestore();
  }
});
