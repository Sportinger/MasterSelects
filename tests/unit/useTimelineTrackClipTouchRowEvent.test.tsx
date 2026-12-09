import { act, renderHook } from '@testing-library/react';
import type { MouseEvent as ReactMouseEvent, PointerEvent as ReactPointerEvent } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { useTimelineTrackClipTouchRowEvent } from '../../src/components/timeline/hooks/useTimelineTrackClipTouchRowEvent';

function dispatchTouchPointerUp(clientX: number, clientY: number): void {
  const event = new MouseEvent('pointerup', { bubbles: true, cancelable: true, clientX, clientY });
  Object.defineProperties(event, {
    pointerId: { value: 17 },
    pointerType: { value: 'touch' },
    isPrimary: { value: true },
  });
  window.dispatchEvent(event);
}

afterEach(() => {
  vi.runOnlyPendingTimers();
  vi.useRealTimers();
  document.body.replaceChildren();
});

describe('timeline clip touch double tap', () => {
  it('opens the hit clip on the second tap instead of beginning another drag', () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-08-17T12:00:00Z'));
    const row = document.createElement('div');
    document.body.appendChild(row);
    const onClipDoubleClick = vi.fn();
    const onClipMouseDown = vi.fn();
    const { result, unmount } = renderHook(() => useTimelineTrackClipTouchRowEvent({
      handleTimelineToolPointerClick: vi.fn(() => false),
      hitTestClipAtClientX: vi.fn(() => 'nested-comp-clip'),
      onClipDoubleClick,
      onClipMouseDown,
      setHoveredClipId: vi.fn(),
    }));
    const pointerDown = () => result.current({
      pointerType: 'touch',
      button: 0,
      pointerId: 17,
      clientX: 50,
      clientY: 40,
      target: row,
      currentTarget: row,
      preventDefault: vi.fn(),
      stopPropagation: vi.fn(),
    } as unknown as ReactPointerEvent<HTMLDivElement>);

    act(pointerDown);
    act(() => dispatchTouchPointerUp(50, 40));
    act(() => vi.advanceTimersByTime(100));
    act(pointerDown);

    expect(onClipMouseDown).toHaveBeenCalledTimes(1);
    expect(onClipDoubleClick).toHaveBeenCalledTimes(1);
    expect(onClipDoubleClick).toHaveBeenCalledWith(
      expect.anything() as ReactMouseEvent<HTMLDivElement>,
      'nested-comp-clip',
    );

    unmount();
    row.remove();
  });
});

// Chrome's touch adjustment delivers a finger's pointerdown to a small control nearby (a fade handle in the
// corner, live 2026-12-09); the point the finger really touches decides (timelineTouchTarget.ts).
describe('timeline clip touch target', () => {
  function setup() {
    vi.useFakeTimers();
    const row = document.createElement('div');
    const shell = document.createElement('div');
    shell.className = 'clip-interaction-shell';
    const fade = document.createElement('div');
    fade.setAttribute('data-shell-fade-edge', 'left');
    const trim = document.createElement('div');
    trim.setAttribute('data-shell-trim-edge', 'left');
    shell.append(fade, trim);
    row.appendChild(shell);
    document.body.appendChild(row);
    const original = document.elementFromPoint;
    const onClipMouseDown = vi.fn();
    const { result, unmount } = renderHook(() => useTimelineTrackClipTouchRowEvent({
      handleTimelineToolPointerClick: vi.fn(() => false),
      hitTestClipAtClientX: vi.fn(() => 'clip'),
      onClipDoubleClick: vi.fn(),
      onClipMouseDown,
      setHoveredClipId: vi.fn(),
    }));
    const down = (target: Element) => {
      const event = { pointerType: 'touch', button: 0, pointerId: 3, clientX: 30, clientY: 20, target, currentTarget: row,
        preventDefault: vi.fn(), stopPropagation: vi.fn() };
      act(() => result.current(event as unknown as ReactPointerEvent<HTMLDivElement>));
      return event;
    };
    return { row, fade, trim, onClipMouseDown, down, done: () => { unmount(); document.elementFromPoint = original; } };
  }

  it('moves the clip when the touch was moved onto a fade handle it does not touch, and keeps the tap off the handle', () => {
    const t = setup();
    document.elementFromPoint = () => t.row;
    const event = t.down(t.fade);
    expect(t.onClipMouseDown).toHaveBeenCalledTimes(1);
    expect(event.preventDefault).toHaveBeenCalled();
    t.done();
  });

  it('a finger really on the fade handle acts on the clip (the handle follows the mouse only)', () => {
    const t = setup();
    document.elementFromPoint = () => t.fade;
    t.down(t.fade);
    expect(t.onClipMouseDown).toHaveBeenCalledTimes(1);
    t.done();
  });

  it('leaves a touch that really lies on a trim handle to the handle', () => {
    const t = setup();
    document.elementFromPoint = () => t.trim;
    t.down(t.row);
    expect(t.onClipMouseDown).not.toHaveBeenCalled();
    t.done();
  });
});

