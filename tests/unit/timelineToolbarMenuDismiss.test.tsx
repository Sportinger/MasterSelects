// Timeline toolbar menus close on Escape and hand focus back to their button.

import { describe, it, expect } from 'vitest';
import { useCallback, useRef, useState } from 'react';
import { fireEvent, render, screen } from '@testing-library/react';

import { useToolbarMenuDismiss } from '../../src/components/timeline/hooks/useToolbarMenuDismiss';
import { MetronomeButton } from '../../src/components/timeline/MetronomeButton';
import { RulerLanesMenu } from '../../src/components/timeline/RulerLanesMenu';

function Menu() {
  const [open, setOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const close = useCallback(() => setOpen(false), []);
  useToolbarMenuDismiss(open, close, containerRef, triggerRef);
  return (
    <div>
      <div ref={containerRef}>
        <button ref={triggerRef} onClick={() => setOpen(value => !value)}>Open</button>
        {open && <button>Inside</button>}
      </div>
      <button>Outside</button>
    </div>
  );
}

describe('useToolbarMenuDismiss', () => {
  it('closes on Escape and returns focus to the trigger', () => {
    render(<Menu />);
    fireEvent.click(screen.getByText('Open'));
    screen.getByText('Inside').focus();
    fireEvent.keyDown(document.activeElement ?? document, { key: 'Escape' });
    expect(screen.queryByText('Inside')).toBeNull();
    expect(document.activeElement).toBe(screen.getByText('Open'));
  });

  it('closes on a press outside and stays open on a press inside', () => {
    render(<Menu />);
    fireEvent.click(screen.getByText('Open'));
    fireEvent.mouseDown(screen.getByText('Inside'));
    expect(screen.getByText('Inside')).toBeTruthy();
    fireEvent.mouseDown(screen.getByText('Outside'));
    expect(screen.queryByText('Inside')).toBeNull();
  });

  it('ignores other keys', () => {
    render(<Menu />);
    fireEvent.click(screen.getByText('Open'));
    fireEvent.keyDown(document, { key: 'Enter' });
    expect(screen.getByText('Inside')).toBeTruthy();
  });
});

describe('timeline toolbar menus', () => {
  it('Metronome settings close on Escape', () => {
    render(<MetronomeButton />);
    const toggle = screen.getByLabelText('Metronome settings');
    fireEvent.click(toggle);
    expect(toggle.getAttribute('aria-expanded')).toBe('true');
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(toggle.getAttribute('aria-expanded')).toBe('false');
    expect(document.activeElement).toBe(toggle);
  });

  it('Rulers menu closes on Escape', () => {
    render(<RulerLanesMenu />);
    const toggle = screen.getByTitle('Ruler lanes');
    fireEvent.click(toggle);
    expect(toggle.getAttribute('aria-expanded')).toBe('true');
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(toggle.getAttribute('aria-expanded')).toBe('false');
    expect(document.activeElement).toBe(toggle);
  });
});
