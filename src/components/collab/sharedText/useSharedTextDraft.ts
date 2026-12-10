/**
 * The text a person edits in a textarea, kept apart from the stored text until it is committed. Others' typing that
 * arrives meanwhile is laid under the own unsent input instead of replacing it, the own caret and selection stay on
 * the same characters, and an IME composition is never interrupted. In a shared text field (`place`) every input is
 * committed at once, so it merges character by character with the others' typing (src/collab/text/), and Ctrl+Z
 * there takes back only this person's typing.
 */
import { useCallback, useEffect, useLayoutEffect, useRef, useState, type ChangeEvent, type RefObject } from 'react';
import { mapIndex, rebaseText, textEdits } from '../../../collab/text/textDiff';
import {
  ownTextCaretIn,
  shareTextCaret,
  undoSharedText,
  type TextPlace,
} from '../../../services/collab/text/collabText';

export interface SharedTextDraftOptions {
  /** Whose text it is (a clip id). Another owner starts over; the old owner's unsent input goes to the old owner. */
  owner: string;
  /** The stored text, as the store renders it. */
  value: string;
  /** The stored text right now, read when committing; undefined when the owner is gone. */
  read(owner: string): string | undefined;
  commit(owner: string, text: string): void;
  /** The shared text field, or null when nobody types in it together. */
  place: TextPlace | null;
  textareaRef: RefObject<TextField | null>;
  /** Delay before committing outside a shared field (a short pause keeps the preview cheap). */
  delayMs?: number;
  /** Outside a shared field, commit only when the field is left (a shared field commits every input). */
  commitOnBlur?: boolean;
  /** Cleans an input before it is shown (a single-line field drops line breaks). */
  normalize?(text: string): string;
  /** Nothing is committed (read-only field). */
  readOnly?: boolean;
}
type TextField = HTMLTextAreaElement | HTMLInputElement;
interface Draft {
  owner: string;
  /** What the field shows. */
  text: string;
  /** The stored text `text` was made from: what is not in it yet is own unsent input. */
  base: string;
}
interface Selection {
  start: number;
  end: number;
  direction: 'forward' | 'backward' | 'none';
  scrollTop: number;
}

/** Where the selection of `before` lies in `after`. */
export function mapSelection(before: string, after: string, start: number, end: number): { start: number; end: number } {
  const { edits } = textEdits(before, after);
  return { start: mapIndex(start, edits), end: mapIndex(end, edits) };
}
/** Caret after an own undo or redo: at the end of what changed, as a plain text field places it. */
function caretAtChange(before: string, after: string): number {
  const { edits } = textEdits(before, after),
    last = edits.at(-1);
  if (!last) return after.length;
  return mapIndex(last.at + last.remove, edits);
}
const undoDirection = (event: KeyboardEvent): 'undo' | 'redo' | null => {
  if (!(event.ctrlKey || event.metaKey) || event.altKey) return null;
  const key = event.key.toLowerCase();
  if (key === 'z') return event.shiftKey ? 'redo' : 'undo';
  return key === 'y' && event.ctrlKey && !event.shiftKey ? 'redo' : null;
};

export function useSharedTextDraft(options: SharedTextDraftOptions): {
  text: string;
  onChange(event: ChangeEvent<TextField>): void;
  /** Drops own input that was not committed yet (Escape in a field that commits on leaving). */
  revert(): void;
} {
  const { owner, value, textareaRef } = options;
  const [draft, setDraft] = useState<Draft>({ owner, text: value, base: value });
  const live = useRef(draft),
    latest = useRef(options),
    composing = useRef(false),
    undoing = useRef(false),
    timer = useRef<ReturnType<typeof setTimeout> | null>(null),
    restore = useRef<Selection | null>(null);
  useLayoutEffect(() => {
    latest.current = options;
  });

  const show = useCallback((next: Draft) => {
    live.current = next;
    setDraft(next);
  }, []);
  const focused = useCallback((): TextField | null => {
    const textarea = textareaRef.current;
    return textarea && textarea.ownerDocument.activeElement === textarea ? textarea : null;
  }, [textareaRef]);

  /** Sends the own caret with presence; only while the field shows exactly the shared text. */
  const shareCaret = useCallback(() => {
    const target = latest.current.place,
      textarea = focused();
    if (!target || !textarea || live.current.text !== live.current.base) return;
    const { selectionStart: start, selectionEnd: end, selectionDirection } = textarea;
    if (start === null || end === null) return;
    const [anchor, head] = selectionDirection === 'backward' ? [end, start] : [start, end];
    shareTextCaret(target.entity, target.path, anchor, head);
  }, [focused]);

  /** Shows `next` in place of what the field shows, keeping the caret on the same characters. */
  const replaceShown = useCallback(
    (next: Draft) => {
      const before = live.current.text,
        textarea = focused(),
        target = latest.current.place;
      if (textarea && next.text !== before) {
        const own = !undoing.current && target && next.text === next.base ? ownTextCaretIn(target) : null;
        let range: { start: number; end: number };
        if (undoing.current) {
          const at = caretAtChange(before, next.text);
          range = { start: at, end: at };
        } else if (own) range = { start: Math.min(own.anchor, own.head), end: Math.max(own.anchor, own.head) };
        else range = mapSelection(before, next.text, textarea.selectionStart ?? before.length, textarea.selectionEnd ?? before.length);
        const backward = own ? own.anchor > own.head : textarea.selectionDirection === 'backward';
        restore.current = {
          start: Math.min(range.start, next.text.length),
          end: Math.min(range.end, next.text.length),
          direction: backward ? 'backward' : 'forward',
          scrollTop: textarea.scrollTop,
        };
      }
      undoing.current = false;
      show(next);
    },
    [focused, show],
  );

  /** Commits the own input, laid onto what is stored now. */
  const flush = useCallback(() => {
    if (timer.current) clearTimeout(timer.current);
    timer.current = null;
    const current = live.current,
      { read, commit, readOnly } = latest.current;
    if (readOnly || composing.current) return;
    const stored = read(current.owner);
    if (stored === undefined) return;
    const text = rebaseText(current.base, current.text, stored);
    if (text !== current.text) replaceShown({ ...current, text, base: text });
    else live.current = { ...current, base: text };
    if (text !== stored) commit(current.owner, text);
    if (live.current.base !== current.base) setDraft(live.current);
    shareCaret();
  }, [replaceShown, shareCaret]);

  const schedule = useCallback(() => {
    const { place: target, delayMs = 0, commitOnBlur } = latest.current;
    if (!target && commitOnBlur) return;
    if (!target && delayMs > 0) {
      if (timer.current) clearTimeout(timer.current);
      timer.current = setTimeout(flush, delayMs);
    } else flush();
  }, [flush]);

  // The stored text changed (others typed, an own commit came back, another clip): follow it.
  useLayoutEffect(() => {
    const current = live.current;
    if (current.owner !== owner) {
      if (current.text !== current.base) flush();
      shareTextCaret(null);
      // The field shows `value` until the new owner's first input (the state still names the old owner).
      live.current = { owner, text: value, base: value };
      return;
    }
    // A running composition is not touched: it is laid onto the new text when it ends.
    if (value === current.base || composing.current) return;
    const text = rebaseText(current.base, current.text, value);
    replaceShown({ owner, text, base: value });
    if (text !== value) schedule();
  }, [owner, value, flush, replaceShown, schedule]);

  // After the field was given another text: put the caret back where it was.
  useLayoutEffect(() => {
    const textarea = textareaRef.current,
      selection = restore.current;
    if (!textarea || !selection || textarea.value !== live.current.text) return;
    restore.current = null;
    textarea.setSelectionRange(selection.start, selection.end, selection.direction);
    textarea.scrollTop = selection.scrollTop;
    shareCaret();
  });

  useEffect(() => {
    // Both kinds of field send the same events; one type keeps the listeners typed.
    const textarea = textareaRef.current as HTMLTextAreaElement | null;
    if (!textarea) return;
    const takeBack = (direction: 'undo' | 'redo') => {
      const target = latest.current.place;
      if (!target) return false;
      flush();
      undoing.current = true;
      if (!undoSharedText(target.entity, target.path, direction)) undoing.current = false;
      return true;
    };
    const onKeyDown = (event: KeyboardEvent) => {
      const direction = undoDirection(event);
      if (direction && takeBack(direction)) event.preventDefault();
    };
    // The browser's own undo (Edit menu, shake) would take back others' typing too.
    const onBeforeInput = (event: InputEvent) => {
      if (event.inputType !== 'historyUndo' && event.inputType !== 'historyRedo') return;
      if (takeBack(event.inputType === 'historyUndo' ? 'undo' : 'redo')) event.preventDefault();
    };
    const onCompositionStart = () => {
      composing.current = true;
    };
    const onCompositionEnd = () => {
      composing.current = false;
      // The last input event of the composition may follow; commit after it.
      queueMicrotask(() => {
        if (!composing.current) flush();
      });
    };
    const onBlur = () => {
      flush();
      shareTextCaret(null);
    };
    const onSelection = () => {
      if (focused()) shareCaret();
    };
    const doc = textarea.ownerDocument;
    textarea.addEventListener('keydown', onKeyDown);
    textarea.addEventListener('beforeinput', onBeforeInput);
    textarea.addEventListener('compositionstart', onCompositionStart);
    textarea.addEventListener('compositionend', onCompositionEnd);
    textarea.addEventListener('blur', onBlur);
    textarea.addEventListener('focus', onSelection);
    doc.addEventListener('selectionchange', onSelection);
    return () => {
      textarea.removeEventListener('keydown', onKeyDown);
      textarea.removeEventListener('beforeinput', onBeforeInput);
      textarea.removeEventListener('compositionstart', onCompositionStart);
      textarea.removeEventListener('compositionend', onCompositionEnd);
      textarea.removeEventListener('blur', onBlur);
      textarea.removeEventListener('focus', onSelection);
      doc.removeEventListener('selectionchange', onSelection);
    };
  }, [textareaRef, flush, focused, shareCaret]);

  // Leaving the field for good: unsent input is committed, the caret leaves presence.
  useEffect(
    () => () => {
      if (live.current.text !== live.current.base) flush();
      shareTextCaret(null);
    },
    [flush],
  );

  const onChange = useCallback(
    (event: ChangeEvent<TextField>) => {
      const { normalize } = latest.current;
      show({ ...live.current, text: normalize ? normalize(event.target.value) : event.target.value });
      if (composing.current || (event.nativeEvent as InputEvent).isComposing) return;
      schedule();
    },
    [schedule, show],
  );
  const revert = useCallback(() => {
    if (timer.current) clearTimeout(timer.current);
    timer.current = null;
    show({ ...live.current, text: live.current.base });
  }, [show]);
  return { text: draft.owner === owner ? draft.text : value, onChange, revert };
}
