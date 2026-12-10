import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('../../src/services/project/repository/lifecycle/activeRepositorySession', () => ({
  getActiveRepositorySession: () => ({
    location: { kind: 'fsa', handle: { kind: 'directory', name: 'Frida Trailer' } },
    opening: { writable: true, locationId: 'loc' },
    descriptor: { repositoryId: 'repo' },
  }),
}));

const removePathFile = vi.hoisted(() => vi.fn(async () => true));
vi.mock('../../src/services/project/projectPathFile', () => ({ removePathFile, PATH_FILE_PATH: '.masterselects/local/project-path.txt' }));

import { ProjectPathEntry } from '../../src/components/common/toolbar/ProjectPathEntry';
import { resetParentFolderNoticeForTests, useParentFolderNotice } from '../../src/components/common/toolbar/parentFolderChoice';
import {
  checkEnteredPath, enteredPathsVersion, projectPathFromPaste, readEnteredPath, removeEnteredPath, saveEnteredPath,
} from '../../src/services/project/enteredProjectPath';
import { projectPlaceOf, type ProjectPlace } from '../../src/services/project/saveLocations';

const key = { repositoryId: 'repo', locationId: 'loc' };
const handle = { kind: 'directory', name: 'Frida Trailer' } as unknown as FileSystemDirectoryHandle;
function Notice() {
  const notice = useParentFolderNotice();
  return notice ? <p data-testid="notice">{notice.text}</p> : null;
}

describe('the path of a picked project folder, as the user entered it', () => {
  beforeEach(() => {
    localStorage.clear();
    resetParentFolderNoticeForTests();
  });
  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
  });

  it('cleans a pasted path and checks what it can: a full path ending in the folder name', () => {
    expect(checkEnteredPath('  "/home/me/Videos/Shows/Frida Trailer/"  ', 'Frida Trailer')).toEqual({ ok: true, path: '/home/me/Videos/Shows/Frida Trailer' });
    expect(checkEnteredPath('file:///home/me/Shows/Frida%20Trailer', 'Frida Trailer')).toEqual({ ok: true, path: '/home/me/Shows/Frida Trailer' });
    expect(checkEnteredPath('file:///C:/Users/me/Frida%20Trailer', 'Frida Trailer')).toEqual({ ok: true, path: 'C:\\Users\\me\\Frida Trailer' });
    expect(checkEnteredPath('D:\\Shows\\Frida Trailer', 'Frida Trailer').ok).toBe(true);
    expect(checkEnteredPath('Shows/Frida Trailer', 'Frida Trailer')).toMatchObject({ ok: false, reason: 'not-absolute' });
    expect(checkEnteredPath('   ', 'Frida Trailer')).toMatchObject({ ok: false, reason: 'empty' });
    expect(checkEnteredPath('/home/me/Other', 'Frida Trailer')).toMatchObject({
      ok: false, reason: 'other-name', message: 'This path ends in “Other”, but the project folder is called “Frida Trailer”.',
    });
  });

  it('finds a fitting path in pasted text (Copy as path, a file address), nothing in other text', () => {
    const data = (types: Record<string, string>) => ({ getData: (type: string) => types[type] ?? '' });
    expect(projectPathFromPaste(data({ 'text/plain': '"C:\\Shows\\Frida Trailer"' }), 'Frida Trailer')).toBe('C:\\Shows\\Frida Trailer');
    expect(projectPathFromPaste(data({ 'text/uri-list': '# copied\nfile:///home/me/Frida%20Trailer' }), 'Frida Trailer')).toBe('/home/me/Frida Trailer');
    expect(projectPathFromPaste(data({ 'text/plain': '/home/me/Other' }), 'Frida Trailer')).toBeNull();
    expect(projectPathFromPaste(data({ 'text/plain': 'Frida Trailer' }), 'Frida Trailer')).toBeNull();
    expect(projectPathFromPaste(null, 'Frida Trailer')).toBeNull();
  });

  it('wins over the helper, parent levels and the name, and shows the last three levels', () => {
    const place = projectPlaceOf({ kind: 'fsa', handle }, {
      enteredPath: '/home/me/Videos/Shows/Frida Trailer', helperPath: '/elsewhere/Frida Trailer', parent: { segments: ['Shows', 'Frida Trailer'], key: 'p' },
    });
    expect(place).toEqual({ kind: 'folder', segments: ['Videos', 'Shows', 'Frida Trailer'], source: 'entered-path', fullPath: '/home/me/Videos/Shows/Frida Trailer' });
    expect(projectPlaceOf({ kind: 'fsa', handle }, { helperPath: '/elsewhere/Frida Trailer' }).source).toBe('helper-path');
  });

  it('adds a path from the window; another last name is kept only with Use anyway', () => {
    const picked = projectPlaceOf({ kind: 'fsa', handle });
    render(<><ProjectPathEntry place={picked} /><Notice /></>);
    fireEvent.click(screen.getByRole('button', { name: 'Add the path' }));
    const field = screen.getByRole('textbox', { name: /Path of the project folder/ });
    expect(document.activeElement).toBe(field);
    fireEvent.change(field, { target: { value: '/home/me/Other' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    expect(screen.getByRole('alert').textContent).toContain('ends in “Other”');
    expect(readEnteredPath(key)).toBeNull();
    const before = enteredPathsVersion();
    fireEvent.click(screen.getByRole('button', { name: 'Use anyway' }));
    expect(readEnteredPath(key)).toBe('/home/me/Other');
    expect(enteredPathsVersion()).toBe(before + 1);
    expect(screen.getByTestId('notice').textContent).toBe('Path saved in this browser. It is not part of the project.');
  });

  it('names a path recorded in the folder honestly, and Remove deletes it from this browser and the folder', async () => {
    saveEnteredPath(key, '/old/Frida Trailer');
    const place = projectPlaceOf({ kind: 'fsa', handle }, { filePath: '/home/me/Shows/Frida Trailer' });
    render(<><ProjectPathEntry place={place} /><Notice /></>);
    expect(screen.getByText(/Path as last recorded in this folder/)).toBeTruthy();
    expect(screen.getByText('/home/me/Shows/Frida Trailer')).toBeTruthy();
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Remove' })); });
    expect(removePathFile).toHaveBeenCalledOnce();
    expect(readEnteredPath(key)).toBeNull();
    expect(screen.getByTestId('notice').textContent).toBe('Path removed from this browser and from the project folder.');
  });

  it('shows an entered path whole, honestly named, with Copy path, Change and Remove', async () => {
    const writeText = vi.fn(async () => {});
    vi.stubGlobal('navigator', { ...navigator, clipboard: { writeText } });
    saveEnteredPath(key, '/home/me/Videos/Shows/Frida Trailer');
    const place: ProjectPlace = projectPlaceOf({ kind: 'fsa', handle }, { enteredPath: readEnteredPath(key) });
    const { rerender } = render(<><ProjectPathEntry place={place} /><Notice /></>);
    expect(screen.getByText(/Path as you entered it/)).toBeTruthy();
    expect(screen.getByText('/home/me/Videos/Shows/Frida Trailer')).toBeTruthy();
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Copy path' })); });
    expect(writeText).toHaveBeenCalledWith('/home/me/Videos/Shows/Frida Trailer');
    expect(screen.getByTestId('notice').textContent).toBe('Path copied.');

    fireEvent.click(screen.getByRole('button', { name: 'Change' }));
    expect((screen.getByRole('textbox') as HTMLInputElement).value).toBe('/home/me/Videos/Shows/Frida Trailer');
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    rerender(<><ProjectPathEntry place={place} /><Notice /></>);
    fireEvent.click(screen.getByRole('button', { name: 'Remove' }));
    expect(readEnteredPath(key)).toBeNull();
    removeEnteredPath(key);
  });
});
