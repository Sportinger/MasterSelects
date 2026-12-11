import { useEffect, type RefObject } from 'react';

/**
 * Focuses an inline edit field and selects its text once each time a new item opens for editing.
 * Pass a key that names the opened item (null while closed), never the draft state itself: a key
 * that changes on every keystroke re-selected the text after each letter, so the next letter
 * replaced the word (K22, caption and transcript word editors).
 */
export function useFocusSelectOnOpen(inputRef: RefObject<HTMLInputElement | null>, openKey: string | null): void {
  useEffect(() => {
    if (openKey === null) return;
    const frame = window.requestAnimationFrame(() => {
      inputRef.current?.focus({ preventScroll: true });
      inputRef.current?.select();
    });
    return () => window.cancelAnimationFrame(frame);
  }, [inputRef, openKey]);
}
