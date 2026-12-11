import { useEffect, useRef, type RefObject } from 'react';

/**
 * Closes an open menu or popover on a pointer press outside it or on Escape.
 * Escape hands keyboard focus back to the button that opened the menu, so the
 * user can keep navigating with the keyboard. Without an explicit trigger, the
 * element inside the container that had focus when the menu opened is used.
 */
export function useMenuDismiss(
  open: boolean,
  close: () => void,
  containerRef: RefObject<HTMLElement | null>,
  triggerRef?: RefObject<HTMLElement | null>,
): void {
  const openerRef = useRef<HTMLElement | null>(null);

  useEffect(() => {
    if (!open) {
      openerRef.current = null;
      return;
    }
    const active = document.activeElement;
    openerRef.current = active instanceof HTMLElement && containerRef.current?.contains(active) ? active : null;
  }, [open, containerRef]);

  useEffect(() => {
    if (!open) return undefined;
    const handlePointerDown = (event: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(event.target as Node)) close();
    };
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      // A field inside the menu that gives Escape its own meaning (restore its value) keeps it; the next Escape closes.
      if (event.target instanceof Element && event.target.closest('[data-own-escape]')) return;
      event.preventDefault();
      event.stopPropagation();
      close();
      (triggerRef?.current ?? openerRef.current)?.focus({ preventScroll: true });
    };
    document.addEventListener('mousedown', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown, true);
    return () => {
      document.removeEventListener('mousedown', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown, true);
    };
  }, [open, close, containerRef, triggerRef]);
}
