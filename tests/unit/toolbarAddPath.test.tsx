import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('../../src/services/project/repository/lifecycle/activeRepositorySession', () => ({
  getActiveRepositorySession: () => ({
    location: { kind: 'fsa', handle: { kind: 'directory', name: 'Frida Trailer' } },
    opening: { writable: true, locationId: 'loc' },
    descriptor: { repositoryId: 'repo' },
  }),
}));

import { ToolbarAddPath } from '../../src/components/common/toolbar/ToolbarAddPath';
import { readEnteredPath } from '../../src/services/project/enteredProjectPath';
import type { ProjectPlace } from '../../src/services/project/saveLocations';

const key = { repositoryId: 'repo', locationId: 'loc' };
const picked: ProjectPlace = { kind: 'folder', segments: ['Frida Trailer'], source: 'picked-folder' };
function paste(target: EventTarget, types: Record<string, string>, files: File[] = []) {
  const event = new Event('paste', { bubbles: true }) as ClipboardEvent;
  Object.defineProperty(event, 'clipboardData', { value: { getData: (type: string) => types[type] ?? '', files } });
  act(() => { target.dispatchEvent(event); });
}

describe('Add path in the middle of the toolbar', () => {
  beforeEach(() => localStorage.clear());
  afterEach(cleanup);

  it('is a readable button whose field opens at once; Enter saves and closes', () => {
    render(<ToolbarAddPath place={picked} />);
    fireEvent.click(screen.getByRole('button', { name: 'Add path' }));
    const field = screen.getByRole('textbox', { name: /Path of the project folder/ });
    expect(document.activeElement).toBe(field);
    fireEvent.change(field, { target: { value: '/home/me/Videos/Shows/Frida Trailer' } });
    fireEvent.submit(field.closest('form')!);
    expect(readEnteredPath(key)).toBe('/home/me/Videos/Shows/Frida Trailer');
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('closes on Escape and on a click elsewhere', () => {
    render(<><ToolbarAddPath place={picked} /><p>outside</p></>);
    fireEvent.click(screen.getByRole('button', { name: 'Add path' }));
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(screen.queryByRole('dialog')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Add path' }));
    fireEvent.pointerDown(screen.getByText('outside'));
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('offers a fitting path pasted anywhere outside a text field, and only then', () => {
    render(<><ToolbarAddPath place={picked} /><input aria-label="other field" /></>);
    const other = screen.getByRole('textbox', { name: 'other field' });
    other.focus();
    paste(other, { 'text/plain': '/home/me/Shows/Frida Trailer' });
    expect(screen.queryByRole('dialog')).toBeNull();
    other.blur();
    paste(document.body, { 'text/plain': 'some text' });
    expect(screen.queryByRole('dialog')).toBeNull();
    paste(document.body, { 'text/plain': '"/home/me/Shows/Frida Trailer"' });
    expect(screen.getByRole('dialog', { name: 'Use the pasted path' }).textContent).toContain('Use /home/me/Shows/Frida Trailer as the project path?');
    fireEvent.click(screen.getByRole('button', { name: 'Use' }));
    expect(readEnteredPath(key)).toBe('/home/me/Shows/Frida Trailer');
  });

  it('says how to copy the path when the folder itself was copied (it arrives without a path)', () => {
    render(<ToolbarAddPath place={picked} />);
    paste(document.body, {}, [new File([], 'Frida Trailer')]);
    expect(screen.getByRole('status').textContent).toContain('A copied folder reaches the browser without its path.');
    expect(screen.getByRole('textbox', { name: /Path of the project folder/ })).toBeTruthy();
  });

  it('is not there once a full path is known', () => {
    render(<ToolbarAddPath place={{ kind: 'folder', segments: ['Shows', 'Frida Trailer'], source: 'entered-path', fullPath: '/x/Shows/Frida Trailer' }} />);
    expect(screen.queryByRole('button', { name: 'Add path' })).toBeNull();
  });
});
