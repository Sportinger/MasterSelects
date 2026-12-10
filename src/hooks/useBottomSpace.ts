import { useCallback, useRef } from 'react';

/**
 * Keeps a CSS variable on the document at the height of an element anchored to the bottom of the screen, so other
 * bottom-anchored boxes (the transfers window, the "Copied into project" notice) sit above it instead of on it.
 * The variable is removed when the element goes; the CSS then uses its fallback.
 */
export function useBottomSpace(variable: `--${string}`): (element: HTMLElement | null) => void {
  const observer = useRef<ResizeObserver | null>(null);
  return useCallback(
    (element: HTMLElement | null) => {
      const root = document.documentElement.style;
      observer.current?.disconnect();
      observer.current = null;
      if (!element) {
        root.removeProperty(variable);
        return;
      }
      const measure = () => root.setProperty(variable, `${Math.ceil(element.getBoundingClientRect().height)}px`);
      measure();
      if (typeof ResizeObserver === 'undefined') return;
      observer.current = new ResizeObserver(measure);
      observer.current.observe(element);
    },
    [variable],
  );
}
