/**
 * Where characters of a textarea are on screen, measured with a hidden copy of the field that wraps the text the
 * same way. Positions are relative to the textarea's border box and follow its scrolling.
 */

/** A textarea or a single-line input: the copy measures both. */
export type TextField = HTMLTextAreaElement | HTMLInputElement;

export interface MarkRect {
  left: number;
  top: number;
  width: number;
  height: number;
}
export interface TextMark {
  /** The caret: a line of the text's height. */
  caret: MarkRect;
  /** The selected text, one rectangle per line; empty for a caret. */
  selection: MarkRect[];
}

const COPIED = [
  'boxSizing', 'width', 'height', 'overflowX', 'overflowY',
  'borderTopWidth', 'borderRightWidth', 'borderBottomWidth', 'borderLeftWidth', 'borderStyle',
  'paddingTop', 'paddingRight', 'paddingBottom', 'paddingLeft',
  'fontStyle', 'fontVariant', 'fontWeight', 'fontStretch', 'fontSize', 'fontSizeAdjust', 'lineHeight', 'fontFamily',
  'textAlign', 'textTransform', 'textIndent', 'letterSpacing', 'wordSpacing', 'tabSize',
  'whiteSpace', 'overflowWrap', 'wordBreak', 'direction',
] as const;

/** A hidden copy of `textarea` holding `text`, with the characters from `start` to `end` in a span. */
function mirror(textarea: TextField, text: string, start: number, end: number) {
  const doc = textarea.ownerDocument,
    view = doc.defaultView,
    style = view?.getComputedStyle(textarea);
  const copy = doc.createElement('div');
  if (style) for (const name of COPIED) copy.style[name] = style[name];
  // The copy has no scrollbar: it is narrower by the field's scrollbar so that lines wrap at the same place.
  const borders = style ? parseFloat(style.borderLeftWidth) + parseFloat(style.borderRightWidth) : 0,
    scrollbar = Math.max(0, textarea.offsetWidth - textarea.clientWidth - (borders || 0));
  Object.assign(copy.style, {
    position: 'absolute',
    visibility: 'hidden',
    top: '0',
    left: '-9999px',
    boxSizing: 'border-box',
    whiteSpace: textarea instanceof HTMLInputElement ? 'pre' : 'pre-wrap',
    overflow: 'hidden',
    width: `${textarea.offsetWidth - scrollbar}px`,
    height: `${textarea.offsetHeight}px`,
  });
  copy.append(doc.createTextNode(text.slice(0, start)));
  const span = doc.createElement('span');
  // A caret still needs a box of the line's height.
  span.textContent = text.slice(start, end) || '​';
  copy.append(span, doc.createTextNode(text.slice(end) || ' '));
  doc.body.append(copy);
  return { copy, span };
}

/** The caret at `head` and the selection between `anchor` and `head` in `text` as the textarea shows it. */
export function measureTextMark(textarea: TextField, text: string, anchor: number, head: number): TextMark | null {
  const start = Math.min(anchor, head),
    end = Math.max(anchor, head);
  const { copy, span } = mirror(textarea, text, start, end);
  try {
    const origin = copy.getBoundingClientRect(),
      dx = textarea.scrollLeft,
      dy = textarea.scrollTop;
    // A single-line input centers its line vertically; the copy puts it at the top.
    const single = textarea instanceof HTMLInputElement;
    const relative = (rect: DOMRect): MarkRect => ({
      left: rect.left - origin.left - dx,
      top: single ? (textarea.offsetHeight - rect.height) / 2 : rect.top - origin.top - dy,
      width: rect.width,
      height: rect.height,
    });
    const rects = [...span.getClientRects()].map(relative);
    if (!rects.length) return null;
    const first = rects[0]!,
      last = rects.at(-1)!;
    const caret =
      start === end || head === start
        ? { left: first.left, top: first.top, width: 0, height: first.height }
        : { left: last.left + last.width, top: last.top, width: 0, height: last.height };
    return { caret, selection: start === end ? [] : rects.filter(rect => rect.width > 0) };
  } finally {
    copy.remove();
  }
}

/** Whether a mark is inside the visible part of the field (a scrolled-away caret is not drawn). */
export const markVisible = (rect: MarkRect, textarea: TextField): boolean =>
  rect.top + rect.height > 0 && rect.top < textarea.clientHeight && rect.left >= -1 && rect.left <= textarea.clientWidth + 1;
