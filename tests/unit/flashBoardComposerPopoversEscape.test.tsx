import { act, fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { useFlashBoardComposerPopovers } from '../../src/components/panels/flashboard/useFlashBoardComposerPopovers';

function Harness() {
  const { popover, popoverRef, togglePopover } = useFlashBoardComposerPopovers();
  return (
    <div>
      <div ref={popoverRef}>
        <button type="button" onClick={() => togglePopover('chatModelClass')}>Model</button>
        {popover === 'chatModelClass' && <div role="menu" aria-label="Chat model route">Slow</div>}
      </div>
      <button type="button">Outside</button>
    </div>
  );
}

describe('FlashBoard composer popovers', () => {
  it('closes the chat model menu on Escape and returns focus to its button', () => {
    render(<Harness />);
    const trigger = screen.getByRole('button', { name: 'Model' });
    trigger.focus();
    fireEvent.click(trigger);
    expect(screen.getByRole('menu', { name: 'Chat model route' })).toBeTruthy();
    screen.getByRole('button', { name: 'Outside' }).focus();
    act(() => { fireEvent.keyDown(document, { key: 'Escape' }); });
    expect(screen.queryByRole('menu', { name: 'Chat model route' })).toBeNull();
    expect(document.activeElement).toBe(trigger);
  });

  it('still closes on a pointer press outside', () => {
    render(<Harness />);
    fireEvent.click(screen.getByRole('button', { name: 'Model' }));
    act(() => { fireEvent.mouseDown(screen.getByRole('button', { name: 'Outside' })); });
    expect(screen.queryByRole('menu')).toBeNull();
  });
});
