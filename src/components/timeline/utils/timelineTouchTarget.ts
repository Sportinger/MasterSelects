/**
 * The element really under a finger or pen. Chrome's touch adjustment may deliver a touch's pointerdown to a
 * small control nearby: on a 40 px track a finger in the middle of a selected clip reached the 12 px fade
 * handle in its corner, and the clip could neither be moved nor trimmed (live, 2026-12-09). Timeline targets for
 * touch therefore follow the touch point itself. elementFromPoint also counts a control's ::before touch area.
 */
interface TouchPoint {
  clientX: number;
  clientY: number;
  target: EventTarget | null;
}

export function elementUnderTouch(event: TouchPoint): Element | null {
  const real = typeof document !== 'undefined' && typeof document.elementFromPoint === 'function'
    ? document.elementFromPoint(event.clientX, event.clientY)
    : null;
  return real ?? (event.target instanceof Element ? event.target : null);
}

/** False when the browser moved the touch onto `control` although the touch point lies outside it. */
export function touchIsOnControl(event: TouchPoint, control: Element): boolean {
  const real = elementUnderTouch(event);
  return real === null || control.contains(real);
}
