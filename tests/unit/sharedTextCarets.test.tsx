// @vitest-environment jsdom
import { cleanup, render } from '@testing-library/react';
import { useRef } from 'react';
import { afterEach, expect, it, vi } from 'vitest';
import { SharedTextCarets } from '../../src/components/collab/sharedText/SharedTextCarets';

// Layout does not exist in jsdom: the caret of the second line, 22 px below the field's top edge.
vi.mock('../../src/components/collab/sharedText/textareaMarks', () => ({
  measureTextMark: (_field: unknown, _text: string, anchor: number) => ({ caret: { left: anchor, top: 22, width: 0, height: 16 }, selection: [] }),
  markVisible: () => true,
}));
vi.stubGlobal('ResizeObserver', class { observe() {} disconnect() {} });
afterEach(cleanup);

function Field({ at }: { at: number }) {
  const ref = useRef<HTMLTextAreaElement>(null);
  return <div className="shared-text-field"><textarea ref={ref} defaultValue={'Hello\nworld'} />
    <SharedTextCarets textareaRef={ref} text={'Hello\nworld'} carets={[{ id: 'ann', name: 'Ann', color: '#5c5', anchor: at, head: at }]} /></div>;
}

it('puts the name above the field over the caret, never on a line of text, and lets pointers through', () => {
  Object.defineProperty(HTMLTextAreaElement.prototype, 'clientWidth', { configurable: true, get: () => 200 });
  const { container, rerender } = render(<Field at={30} />);
  const caret = container.querySelector<HTMLElement>('.shared-text-caret')!, name = container.querySelector<HTMLElement>('.shared-text-caret-name')!;
  expect(caret.dataset.person).toBe('ann');
  expect(caret.style.top).toBe('22px');
  // Relative to the caret: back up to the field's top edge; the stylesheet lifts it by its own height above that edge.
  expect(name.style.top).toBe('-22px');
  expect(name.classList.contains('is-left')).toBe(false);
  expect(container.querySelector('.shared-text-carets')!.getAttribute('aria-hidden')).toBe('true');
  // In the right half the name opens to the left, so it stays over the field.
  rerender(<Field at={150} />);
  expect(container.querySelector('.shared-text-caret-name')!.classList.contains('is-left')).toBe(true);
});
