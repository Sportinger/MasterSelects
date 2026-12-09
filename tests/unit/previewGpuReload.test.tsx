import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

// The real reload path (reloadForAppUpdate) with its project services replaced by switches, so the
// test sees what happens while a save is still running.
const io = vi.hoisted(() => {
  let syncing = false;
  let finishSync: (() => void) | null = null;
  let finishSave: ((ok: boolean) => void) | null = null;
  const order: string[] = [];
  return {
    order,
    startSync() { syncing = true; },
    endSync() { syncing = false; finishSync?.(); finishSync = null; },
    endSave(ok: boolean) { finishSave?.(ok); finishSave = null; },
    isSyncing: () => syncing,
    waitForSync: () => new Promise<void>((resolve) => { finishSync = () => { order.push('sync done'); resolve(); }; }),
    save: () => new Promise<boolean>((resolve) => { order.push('save'); finishSave = resolve; }),
  };
});

vi.mock('../../src/services/project/projectStoreSyncGuard', () => ({
  isProjectStoreSyncInProgress: () => io.isSyncing(),
  waitForProjectStoreSync: () => io.waitForSync(),
}));
vi.mock('../../src/services/projectSync', () => ({ saveCurrentProject: () => io.save() }));
vi.mock('../../src/services/project/ProjectFileService', () => ({ projectFileService: { isProjectOpen: () => true } }));
vi.mock('../../src/services/project/repository/lifecycle/editorRepositoryLifecycle', () => {
  const session = { opening: { writable: true } };
  return { getActiveRepositorySession: () => session, flushEditorRepository: vi.fn(async () => {}) };
});
vi.mock('../../src/services/project/mediaCopy/projectMediaCopyNotices', () => ({
  hasPendingProjectMediaCopies: () => false,
  subscribeProjectMediaCopyNotice: () => () => {},
}));

import { PreviewEngineFailureNotice } from '../../src/components/preview/PreviewEngineFailureNotice';

// The editor's save path is a large module graph; load it once so the click does not wait for it.
beforeAll(async () => { await import('../../src/services/appUpdate/reloadForAppUpdate'); }, 60_000);

const reload = vi.fn(() => io.order.push('reload'));
const settle = async () => { for (let i = 0; i < 20; i += 1) await act(async () => { await Promise.resolve(); }); };

beforeEach(() => {
  io.order.length = 0;
  reload.mockClear();
  vi.stubGlobal('fetch', vi.fn(async () => new Response('')));
  Object.defineProperty(window, 'location', { configurable: true, value: { ...window.location, pathname: '/editor', search: '', reload } });
});
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

describe('Reload editor after the GPU gave up', () => {
  it('waits for a running save, saves, and only then reloads', async () => {
    io.startSync();
    render(<PreviewEngineFailureNotice error="The graphics driver reset the GPU several times in a row." />);
    const button = screen.getByRole('button', { name: 'Reload editor' });
    fireEvent.click(button);
    await settle();
    expect(screen.getByRole('button', { name: 'Saving…' })).toHaveProperty('disabled', true);
    expect(io.order).toEqual([]);

    io.endSync();
    await waitFor(() => expect(io.order).toEqual(['sync done', 'save']));
    expect(reload).not.toHaveBeenCalled();

    io.endSave(true);
    await waitFor(() => expect(io.order).toEqual(['sync done', 'save', 'reload']));
  });

  it('stays on the page and says why when the save fails', async () => {
    render(<PreviewEngineFailureNotice error="lost" />);
    fireEvent.click(screen.getByRole('button', { name: 'Reload editor' }));
    await waitFor(() => expect(io.order).toEqual(['save']));
    io.endSave(false);
    await waitFor(() => expect(screen.getByRole('status').textContent).toMatch(/could not be saved/));
    expect(reload).not.toHaveBeenCalled();
    expect(screen.getByRole('button', { name: 'Reload editor' })).toHaveProperty('disabled', false);
  });

  it('is a real button for the keyboard', () => {
    render(<PreviewEngineFailureNotice error="lost" />);
    const button = screen.getByRole('button', { name: 'Reload editor' });
    button.focus();
    expect(document.activeElement).toBe(button);
    expect(button.getAttribute('type')).toBe('button');
  });
});
