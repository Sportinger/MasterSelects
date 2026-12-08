import { useEffect, useRef, type RefObject } from 'react';

/** Keeps the keyboard inside an open dialog: Tab goes round its controls, Escape closes it, editor shortcuts rest. The frame needs tabIndex -1. */
export function useDialogKeys(dialog: RefObject<HTMLElement | null>, onClose: () => void): void {
  const close = useRef(onClose);
  useEffect(() => { close.current = onClose; });
  useEffect(() => {
    // On the window: a focused button that gets disabled drops the focus to the page, and the keys would reach the editor.
    const onKeyDown = (event: KeyboardEvent) => {
      const frame = dialog.current;
      if (!frame) return;
      const inside = frame.contains(document.activeElement);
      event.stopPropagation(); // editor shortcuts do not act behind the dialog
      if (event.key === 'Escape') { event.preventDefault(); close.current(); return; }
      if (!inside) { event.preventDefault(); frame.focus(); return; }
      if (event.key !== 'Tab') return;
      const controls = [...frame.querySelectorAll<HTMLElement>('button:not(:disabled), input:not(:disabled), select:not(:disabled)')], first = controls[0], last = controls.at(-1);
      if (event.shiftKey && (document.activeElement === first || document.activeElement === frame)) { event.preventDefault(); last?.focus(); }
      else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first?.focus(); }
    };
    window.addEventListener('keydown', onKeyDown, true);
    return () => window.removeEventListener('keydown', onKeyDown, true);
  }, [dialog]);
}
