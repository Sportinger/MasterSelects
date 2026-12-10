import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

// The toolbar reads the active repository session: the writer coordinator decides
// whether journal records are confirmed, pending, or failed.
const state = vi.hoisted(() => ({
  session: null as null | {
    location: { kind: 'fsa' | 'opfs' };
    opening: { writable: boolean };
    coordinator: { getStatus: () => { confirmedSequence: number; appliedSequence: number; queuedBytes: number; error: Error | null } };
  },
  status: { confirmedSequence: 0, appliedSequence: 0, queuedBytes: 0, error: null as Error | null },
  lifecycleError: null as string | null,
  scratch: false,
}));
vi.mock('../../src/services/project/repository/lifecycle/editorRepositoryLifecycle', () => ({
  getActiveRepositorySession: () => state.session,
  getRepositoryLifecycleState: () => ({ error: state.lifecycleError }),
  isScratchRepository: () => state.scratch,
}));
import { ToolbarSaveStatus } from '../../src/components/common/toolbar/ToolbarSaveStatus';
import { resetSaveLocationsPopoverForTests } from '../../src/components/common/toolbar/saveLocationsPopover';

function openSession(kind: 'fsa' | 'opfs' = 'fsa', writable = true): void {
  state.session = {
    location: { kind },
    opening: { writable },
    coordinator: { getStatus: () => state.status },
  };
}

describe('toolbar persistent save status', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    state.session = null;
    state.status = { confirmedSequence: 0, appliedSequence: 0, queuedBytes: 0, error: null };
    state.lifecycleError = null;
    state.scratch = false;
  });
  afterEach(() => { cleanup(); resetSaveLocationsPopoverForTests(); vi.useRealTimers(); });
  const refresh = () => act(() => { vi.advanceTimersByTime(500); });
  const label = () => screen.getByRole('status').textContent;
  const button = () => screen.getByRole('button') as HTMLButtonElement;

  it('keeps failures visible, offers retry, and clears only on success', () => {
    openSession();
    const onSave = vi.fn();
    render(<ToolbarSaveStatus onSave={onSave} />);
    expect(label()).toBe('Saved');
    state.status = { ...state.status, appliedSequence: 1 };
    refresh();
    expect(label()).toBe('Saving…');
    state.status = { ...state.status, error: new Error('Folder access was revoked') };
    refresh();
    expect(label()).toBe('Save failed');
    expect(button().title).toBe('Folder access was revoked');
    act(() => { vi.advanceTimersByTime(60_000); });
    expect(label()).toBe('Save failed');
    expect(button().disabled).toBe(false);
    fireEvent.click(button());
    expect(onSave).toHaveBeenCalledOnce();
    state.status = { confirmedSequence: 1, appliedSequence: 1, queuedBytes: 0, error: null };
    refresh();
    expect(label()).toBe('Saved');
  });

  it('reports lifecycle failures even when the writer has no error', () => {
    openSession('opfs');
    state.lifecycleError = 'Workspace could not be written';
    render(<ToolbarSaveStatus onSave={vi.fn()} />);
    expect(label()).toBe('Save failed - Browser local');
    expect(button().title).toBe('Workspace could not be written');
  });

  it('disables retry during a write and preserves new edits made during it', () => {
    openSession();
    state.status = { confirmedSequence: 1, appliedSequence: 2, queuedBytes: 0, error: null };
    render(<ToolbarSaveStatus onSave={vi.fn()} />);
    expect(button().disabled).toBe(true);
    // A new edit lands while the first write is still pending.
    state.status = { ...state.status, appliedSequence: 3, queuedBytes: 128 };
    refresh();
    state.status = { ...state.status, confirmedSequence: 2 };
    refresh();
    expect(label()).toBe('Saving…');
    expect(button().disabled).toBe(true);
    state.status = { confirmedSequence: 3, appliedSequence: 3, queuedBytes: 0, error: null };
    refresh();
    expect(label()).toBe('Saved');
    expect(button().disabled).toBe(false);
  });

  it('does not present an uncreated project as saved', () => {
    render(<ToolbarSaveStatus onSave={vi.fn()} />);
    expect(label()).toBe('Preparing recovery…');
    expect(button().title).toContain('not saved yet');
    state.lifecycleError = 'Browser writing is unsupported';
    refresh();
    expect(label()).toBe('Recovery unavailable');
    expect(button().dataset.phase).toBe('failed');
    expect(button().title).toContain('Changes are not saved');
  });

  it('labels the browser scratch repository as recovery instead of a saved project', () => {
    openSession('opfs');
    state.scratch = true;
    render(<ToolbarSaveStatus onSave={vi.fn()} />);
    expect(label()).toBe('Browser recovery');
    expect(button().title).toContain('Choose Save to select a project folder');
  });

  it('says when the browser may clear a project, because it refused to protect its storage', async () => {
    vi.stubGlobal('navigator', { storage: { persisted: async () => false } });
    openSession('opfs');
    render(<ToolbarSaveStatus onSave={vi.fn()} onSaveAs={vi.fn()} onExportArchive={vi.fn()} />);
    await act(async () => { await vi.advanceTimersByTimeAsync(4000); });
    expect(label()).toBe('Saved - Browser local, may be cleared');
    expect(button().title).toContain('Move to a folder');
    vi.unstubAllGlobals();
  });

  it('disables saving for a read-only tab', () => {
    openSession('fsa', false);
    render(<ToolbarSaveStatus onSave={vi.fn()} />);
    expect(label()).toBe('Read-only');
    expect(button().disabled).toBe(true);
  });

  it('names deleted project files and offers Save As instead of a retry that cannot work', async () => {
    const { RepositoryError } = await import('../../src/services/project/repository/contracts');
    openSession('opfs');
    const onSave = vi.fn(); const onSaveAs = vi.fn();
    render(<ToolbarSaveStatus onSave={onSave} onSaveAs={onSaveAs} onExportArchive={vi.fn()} />);
    state.status = { ...state.status, error: new RepositoryError('missing', 'A requested file or directory could not be found') };
    refresh();
    expect(label()).toBe('Project files missing');
    expect(button().title).toContain('moved or deleted on disk');
    fireEvent.click(button());
    expect(onSaveAs).toHaveBeenCalledOnce();
    expect(onSave).not.toHaveBeenCalled();
  });

  it('says plainly that browser storage is full and what helps, instead of the raw browser message', async () => {
    const { RepositoryError } = await import('../../src/services/project/repository/contracts');
    openSession('opfs');
    const onSave = vi.fn();
    render(<ToolbarSaveStatus onSave={onSave} onSaveAs={vi.fn()} onExportArchive={vi.fn()} />);
    state.status = { ...state.status, error: new RepositoryError('quota', 'The quota has been exceeded.') };
    refresh();
    expect(label()).toBe('Storage full - Browser local');
    expect(button().title).toMatch(/^Browser storage is full, so your latest changes are not saved\. They are still in this tab\./);
    expect(button().title).not.toContain('quota has been exceeded');
    fireEvent.click(button());
    expect(onSave).toHaveBeenCalledOnce();
  });

  it('warns before a browser-local save fails when little storage is left, and offers Save As', async () => {
    let free = 300 * 1024 ** 2;
    vi.stubGlobal('navigator', { storage: { persisted: async () => true, estimate: async () => ({ quota: 10 * 1024 ** 3, usage: 10 * 1024 ** 3 - free }) } });
    openSession('opfs');
    const onSaveAs = vi.fn();
    render(<ToolbarSaveStatus onSave={vi.fn()} onSaveAs={onSaveAs} onExportArchive={vi.fn()} />);
    await act(async () => { await vi.advanceTimersByTimeAsync(4000); });
    expect(label()).toBe('Saved - storage almost full');
    expect(button().title).toContain('about 300 MB left');
    fireEvent.click(button());
    expect(onSaveAs).toHaveBeenCalledOnce();

    free = 5 * 1024 ** 3;
    await act(async () => { await vi.advanceTimersByTimeAsync(31_000); });
    expect(label()).toBe('Saved - Browser local');
    vi.unstubAllGlobals();
  });

  it('does not warn about browser storage for a project in a folder', async () => {
    vi.stubGlobal('navigator', { storage: { persisted: async () => true, estimate: async () => ({ quota: 100, usage: 99 }) } });
    openSession('fsa');
    render(<ToolbarSaveStatus onSave={vi.fn()} onSaveAs={vi.fn()} onExportArchive={vi.fn()} />);
    await act(async () => { await vi.advanceTimersByTimeAsync(4000); });
    expect(label()).toBe('Saved');
    vi.unstubAllGlobals();
  });

  it('shows where the project is saved on a click while plainly saved, and keeps Save now in that window', () => {
    openSession('fsa');
    const onSave = vi.fn();
    render(<ToolbarSaveStatus onSave={onSave} onSaveAs={vi.fn()} onExportArchive={vi.fn()} />);
    const chip = screen.getByRole('button', { name: 'Saved' });
    expect(chip).toHaveAttribute('aria-haspopup', 'dialog');
    fireEvent.click(chip);
    expect(onSave).not.toHaveBeenCalled();
    const dialog = screen.getByRole('dialog', { name: 'Where this project is saved' });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Save now' }));
    expect(onSave).toHaveBeenCalledOnce();
  });
});
