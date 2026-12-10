import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { CloudView } from '../../src/services/collab/cloudStorage';
import {
  formatSavedAgo,
  canChooseParent,
  lastPathSegments,
  middleEllipsis,
  projectPlaceOf,
} from '../../src/services/project/saveLocations';
import { buildSaveLocationRows, type SaveLocationInputs } from '../../src/components/common/toolbar/saveLocationRows';
import type { SaveStatus } from '../../src/components/common/toolbar/saveStatusModel';
import {
  hoverEnter,
  hoverLeave,
  resetSaveLocationsPopoverForTests,
  togglePinned,
  readSaveLocationsPopover,
} from '../../src/components/common/toolbar/saveLocationsPopover';
import { ToolbarSaveLocations } from '../../src/components/common/toolbar/ToolbarSaveLocations';

const folderHandle = { kind: 'directory', name: 'The Last Replay' } as FileSystemDirectoryHandle;
const saved: SaveStatus = { phase: 'saved', label: 'Saved', detail: 'Your changes are saved.' };

function cloudView(patch: Partial<CloudView> = {}): CloudView {
  return {
    balance: 0, bytes: 2 * 1024 * 1024, creditsPerMonth: 20, creditsThisMonth: 0, manages: true, months: 3,
    offeredTo: null, offeredToYou: false, paidThrough: null, payer: 'you', standing: 'paid',
    terms: { creditsPerGbMonth: 20, minimumCreditsPerMonth: 20 }, tier: 'edit', ...patch,
  };
}

function inputs(patch: Partial<SaveLocationInputs> = {}): SaveLocationInputs {
  return {
    cloud: { connection: 'offline', roomId: null, signedIn: true, view: undefined, waiting: 0 },
    place: projectPlaceOf({ kind: 'fsa', handle: folderHandle }),
    savedAt: 1_000,
    status: saved,
    ...patch,
  };
}

describe('save locations: what the code knows', () => {
  it('shows the last three levels of a native path and nothing invented for a picked folder', () => {
    expect(lastPathSegments('/home/me/Videos/Shows/The Last Replay')).toEqual(['Videos', 'Shows', 'The Last Replay']);
    expect(lastPathSegments('C:\\Users\\me\\Show')).toEqual(['Users', 'me', 'Show']);
    expect(projectPlaceOf({ kind: 'native', path: '/a/b/c/d' }).segments).toEqual(['b', 'c', 'd']);
    expect(projectPlaceOf({ kind: 'fsa', handle: folderHandle })).toEqual({
      kind: 'folder', segments: ['The Last Replay'], source: 'picked-folder',
    });
    expect(projectPlaceOf({ kind: 'fsa', handle: folderHandle }, { parent: { segments: ['Shows', 'The Last Replay'], key: 'projectsFolder' } }).segments)
      .toEqual(['Shows', 'The Last Replay']);
    // The real path from the helper wins over names from a chosen parent; then no "Choose parent folder" is offered.
    const helped = projectPlaceOf({ kind: 'fsa', handle: folderHandle }, {
      helperPath: '/home/me/Videos/Shows/The Last Replay', parent: { segments: ['Shows', 'The Last Replay'], key: 'projectsFolder' },
    });
    expect(helped).toEqual({ kind: 'folder', segments: ['Videos', 'Shows', 'The Last Replay'], source: 'helper-path', fullPath: '/home/me/Videos/Shows/The Last Replay' });
    vi.stubGlobal('showDirectoryPicker', vi.fn());
    expect(canChooseParent(helped)).toBe(false);
    expect(canChooseParent(projectPlaceOf({ kind: 'fsa', handle: folderHandle }))).toBe(true);
    vi.unstubAllGlobals();
    expect(canChooseParent(projectPlaceOf({ kind: 'fsa', handle: folderHandle }))).toBe(false);
    expect(projectPlaceOf({ kind: 'opfs', path: 'repository-scratch/x' }).source).toBe('browser-recovery');
    expect(projectPlaceOf({ kind: 'opfs', path: 'Show' }, { temporary: true }).source).toBe('browser-temporary');
  });

  it('shortens long names in the middle and says how long ago', () => {
    expect(middleEllipsis('A very long project name that goes on', 15)).toBe('A very …goes on');
    expect(middleEllipsis('Short', 15)).toBe('Short');
    expect(formatSavedAgo(0, 10_000)).toBe('just now');
    expect(formatSavedAgo(0, 5 * 60_000)).toBe('5 min ago');
    expect(formatSavedAgo(0, 3 * 3_600_000)).toBe('3 h ago');
  });
});

describe('save location rows', () => {
  it('lists the places that hold the project first and the others as Not here', () => {
    const rows = buildSaveLocationRows(inputs());
    expect(rows.map((row) => [row.kind, row.stateLabel])).toEqual([
      ['folder', 'Saved'], ['browser', 'Not here'], ['cloud', 'Not here'],
    ]);
    expect(rows[0]).toMatchObject({ where: 'The Last Replay', savedAt: 1_000 });
  });

  it('says honestly when folder access is paused, saving runs or saving failed', () => {
    const paused = { phase: 'unsaved', label: 'Access paused', detail: 'Folder access was paused.', reallow: true } as SaveStatus;
    expect(buildSaveLocationRows(inputs({ status: paused }))[0]).toMatchObject({ state: 'no-access', stateLabel: 'No access to the folder' });
    const saving = { phase: 'saving', label: 'Saving… - Browser local', detail: 'Saving.' } as SaveStatus;
    const browser = projectPlaceOf({ kind: 'opfs', path: 'Show' });
    expect(buildSaveLocationRows(inputs({ place: browser, status: saving }))[0]).toMatchObject({
      kind: 'browser', state: 'saving', where: 'Browser storage of this device',
    });
    const failed = { phase: 'failed', label: 'Save failed', detail: 'Disk gone.' } as SaveStatus;
    expect(buildSaveLocationRows(inputs({ status: failed }))[0]).toMatchObject({ state: 'failed', detail: 'Disk gone.' });
  });

  it('reads the cloud: checking, unreadable, off, kept with sizes and edits waiting', () => {
    const cloud = (patch: Partial<SaveLocationInputs['cloud']>) => buildSaveLocationRows(inputs({
      cloud: { connection: 'live', roomId: 'room-1', signedIn: true, view: undefined, waiting: 0, ...patch },
    })).find((row) => row.kind === 'cloud')!;
    expect(cloud({}).stateLabel).toBe('Checking…');
    expect(cloud({ view: null, signedIn: false }).detail).toMatch(/Sign in/);
    expect(cloud({ view: cloudView({ tier: 'off' }) })).toMatchObject({ state: 'not-here' });
    expect(cloud({ view: cloudView() })).toMatchObject({ state: 'saved', stateLabel: 'Up to date', where: 'Project' });
    expect(cloud({ view: cloudView(), waiting: 3 }).stateLabel).toBe('3 edits to send');
    expect(cloud({ view: cloudView(), connection: 'offline' }).stateLabel).toBe('Not connected');
    const media = cloud({ view: cloudView({ tier: 'originals', media: { bytes: 98 * 1024 * 1024, originalsOffAt: null } }) });
    expect(media).toMatchObject({ where: 'Project and media', detail: 'In the cloud: project 2.0 MB · media 98 MB.' });
  });
});

describe('Where this project is saved window', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    resetSaveLocationsPopoverForTests();
  });
  afterEach(() => {
    cleanup();
    resetSaveLocationsPopoverForTests();
    vi.useRealTimers();
  });

  function renderWithAnchor(action = { label: 'Save now', run: vi.fn(), disabled: false }) {
    render(
      <>
        <button data-save-locations-anchor="status" type="button">Saved</button>
        <ToolbarSaveLocations action={action} status={saved} />
      </>,
    );
    return action;
  }

  it('opens on mouse hover after a short delay and closes when the mouse leaves', () => {
    renderWithAnchor();
    act(() => hoverEnter('status', 'touch'));
    act(() => { vi.advanceTimersByTime(500); });
    expect(screen.queryByRole('dialog')).toBeNull();

    act(() => hoverEnter('status', 'mouse'));
    act(() => { vi.advanceTimersByTime(500); });
    const dialog = screen.getByRole('dialog', { name: 'Where this project is saved' });
    expect(within(dialog).getAllByRole('listitem')).toHaveLength(3);
    expect(within(dialog).queryByRole('button', { name: 'Close' })).toBeNull();

    act(() => hoverLeave('mouse'));
    act(() => { vi.advanceTimersByTime(500); });
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('stays open after a click, offers the chip action, and closes with Esc back to its opener', () => {
    const action = renderWithAnchor();
    act(() => togglePinned('status'));
    const dialog = screen.getByRole('dialog');
    expect(document.activeElement).toBe(dialog);
    act(() => hoverLeave('mouse'));
    act(() => { vi.advanceTimersByTime(500); });
    expect(screen.getByRole('dialog')).toBe(dialog);

    fireEvent.click(within(dialog).getByRole('button', { name: 'Save now' }));
    expect(action.run).toHaveBeenCalledOnce();

    fireEvent.keyDown(window, { key: 'Escape' });
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(readSaveLocationsPopover().anchor).toBeNull();
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Saved' }));
  });

  it('closes a pinned window on a click elsewhere', () => {
    renderWithAnchor();
    act(() => togglePinned('status'));
    fireEvent.pointerDown(document.body);
    expect(screen.queryByRole('dialog')).toBeNull();
  });
});
