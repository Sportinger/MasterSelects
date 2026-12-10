/**
 * The others' carets and selections drawn over a textarea, each with the person's name and color. Laid over the
 * field as its sibling; measured after every change of text, size or scrolling. The name tag stands above the field
 * (over the caret's column), so it covers no text; it takes no pointer events. `data-person` lets the presence frame
 * of the field leave out the same name.
 */
import { useLayoutEffect, useRef, type RefObject } from 'react';
import { markVisible, measureTextMark, type MarkRect } from './textareaMarks';
import type { RemoteCaret } from './useRemoteTextCarets';
import './sharedText.css';

const place = (element: HTMLElement, rect: MarkRect): void => {
  Object.assign(element.style, {
    left: `${rect.left}px`,
    top: `${rect.top}px`,
    width: `${rect.width}px`,
    height: `${rect.height}px`,
  });
};

/** Draws `carets` over `textareaRef`, whose shown text is `text`. Renders nothing without carets. */
export function SharedTextCarets({
  textareaRef,
  carets,
  text,
}: {
  textareaRef: RefObject<HTMLTextAreaElement | HTMLInputElement | null>;
  carets: readonly RemoteCaret[];
  text: string;
}) {
  const layerRef = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const textarea = textareaRef.current,
      layer = layerRef.current;
    if (!textarea || !layer) return;
    const draw = () => {
      Object.assign(layer.style, {
        left: `${textarea.offsetLeft}px`,
        top: `${textarea.offsetTop}px`,
        width: `${textarea.offsetWidth}px`,
        height: `${textarea.offsetHeight}px`,
      });
      const doc = layer.ownerDocument,
        parts: HTMLElement[] = [];
      for (const caret of carets) {
        const mark = measureTextMark(textarea, text, caret.anchor, caret.head);
        if (!mark) continue;
        for (const rect of mark.selection.filter(rect => markVisible(rect, textarea))) {
          const selection = doc.createElement('div');
          selection.className = 'shared-text-selection';
          selection.style.background = caret.color;
          place(selection, rect);
          parts.push(selection);
        }
        if (!markVisible(mark.caret, textarea)) continue;
        const line = doc.createElement('div'),
          name = doc.createElement('span');
        line.className = 'shared-text-caret';
        line.dataset.person = caret.id;
        line.style.background = caret.color;
        place(line, { ...mark.caret, width: 2 });
        // The name stands above the field's top edge, over the caret's column: it never covers a letter, in any line.
        name.className = mark.caret.left > textarea.clientWidth / 2 ? 'shared-text-caret-name is-left' : 'shared-text-caret-name';
        name.style.top = `${-mark.caret.top}px`;
        name.style.background = caret.color;
        name.textContent = caret.name;
        line.append(name);
        parts.push(line);
      }
      layer.replaceChildren(...parts);
    };
    draw();
    const resized = new ResizeObserver(draw);
    resized.observe(textarea);
    textarea.addEventListener('scroll', draw);
    return () => {
      resized.disconnect();
      textarea.removeEventListener('scroll', draw);
    };
  }, [textareaRef, carets, text]);
  if (!carets.length) return null;
  return <div ref={layerRef} className="shared-text-carets" aria-hidden="true" />;
}
