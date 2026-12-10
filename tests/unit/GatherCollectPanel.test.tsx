import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { GatherCollectPanel } from '../../src/components/common/toolbar/GatherCollectPanel';

const state = vi.hoisted(() => ({ prepare: vi.fn(), access: vi.fn(), start: vi.fn() }));
vi.mock('../../src/services/project/gather/collect/collectProject', () => ({
  COLLECT_LOG_FOLDER: 'Gather Logs',
  prepareCollect: (...args: unknown[]) => state.prepare(...args),
  requestCollectAccess: (...args: unknown[]) => state.access(...args),
  startCollect: (...args: unknown[]) => state.start(...args),
}));
vi.mock('../../src/services/logger', () => ({ Logger: { create: () => ({ info: vi.fn(), error: vi.fn(), warn: vi.fn() }) } }));

const identity = { hash: 'sha256:x', length: 10 };
const entry = (id: string, target: string, action: 'move' | 'copy', keepReason?: string) => ({
  entryId: id, mediaIds: [id], names: [id], sourceKey: `path:/x/${id}`, sourceLabel: `/footage/${id}.mov`, location: 'outside', target, bytes: 1_500_000_000, identity, action, keepReason, renamed: false,
});
const plan = {
  options: {}, renamed: 1, bytes: 3_000_000_000,
  entries: [entry('a', 'Raw/Shoot/a.mov', 'move'), entry('b', 'Raw/b.wav', 'copy', "It lies in another project's folder")],
  skipped: [{ mediaId: 'm', name: 'missing.mov', reason: 'The file is not reachable.' }],
};
const folder = { name: 'Card' } as unknown as FileSystemHandle;
const session = { id: 'session' } as never;
const scan = { items: [], counts: {}, totalBytes: 0 } as never;
const journal = (states: string[]) => ({
  format: 'masterselects-collect-journal', version: 1, runId: 'r', startedAt: '2026-12-10T12:00:00.000Z', updatedAt: '2026-12-10T12:01:00.000Z', phase: 'remove', mode: 'move',
  entries: states.map((value, index) => ({ ...entry(`e${index}`, `Raw/e${index}.mov`, 'move'), state: value })),
});

/** Lets the planning started by an effect finish (it resolves after the render's act). */
const settle = () => act(async () => { await Promise.resolve(); });
async function renderPanel(onDone = vi.fn()) {
  const controller = { current: null as AbortController | null };
  await act(async () => { render(<GatherCollectPanel session={session} scan={scan} controller={controller} onBusyChange={vi.fn()} onDone={onDone} />); });
  await settle();
  return controller;
}
beforeEach(() => {
  state.prepare.mockReset().mockResolvedValue({ kind: 'plan', plan, accessHandles: [folder] });
  state.access.mockReset().mockResolvedValue([]);
  state.start.mockReset();
});
afterEach(cleanup);

describe('Gather → Collect into project folder', () => {
  it('shows what is moved, what is only copied and why, and the space it needs', async () => {
    await renderPanel();
    expect(state.prepare).toHaveBeenCalledWith(session, scan, { structure: 'panel', rename: false, mode: 'move', includeProjectFiles: false });
    expect(screen.getByText('1 to move')).toBeTruthy();
    expect(screen.getByText('1 only copied')).toBeTruthy();
    expect(screen.getByText('1 left out')).toBeTruthy();
    expect(screen.getByText(/Needs about 3.0 GB free/)).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Show what goes where' }));
    expect(screen.getByText('Raw/Shoot/a.mov')).toBeTruthy();
    expect(screen.getByText(/copied from \/footage\/b\.mov · It lies in another project's folder/)).toBeTruthy();
    expect(screen.getByText('The file is not reachable.')).toBeTruthy();
  });

  it('plans again for the type structure and for copying', async () => {
    await renderPanel();
    await act(async () => { fireEvent.click(screen.getByRole('radio', { name: /By type/ })); });
    expect(state.prepare).toHaveBeenLastCalledWith(session, scan, expect.objectContaining({ structure: 'type' }));
    await act(async () => { fireEvent.click(screen.getByRole('checkbox', { name: /Copy instead of move/ })); });
    expect(state.prepare).toHaveBeenLastCalledWith(session, scan, expect.objectContaining({ mode: 'copy' }));
    expect(screen.getByRole('button', { name: 'Copy 2 files' })).toBeTruthy();
  });

  it('asks for removal access from the confirm click, runs the plan and shows the log', async () => {
    state.start.mockImplementation(async (_session, _plan, options: { onProgress(progress: unknown): void }) => {
      options.onProgress({ entry: plan.entries[0], written: 10, total: 20 });
      return { journal: journal(['removed', 'kept']), moved: [plan.entries[0]], copied: [plan.entries[1]], failed: [], resumed: false };
    });
    const onDone = vi.fn();
    await renderPanel(onDone);
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Collect 2 files' })); });
    expect(state.access).toHaveBeenCalledWith([folder]);
    expect(state.access.mock.invocationCallOrder[0]).toBeLessThan(state.start.mock.invocationCallOrder[0]);
    expect(state.start).toHaveBeenCalledWith(session, plan, expect.objectContaining({ signal: expect.any(AbortSignal) }));
    expect(screen.getByRole('status').textContent).toContain('1 moved, 1 copied');
    expect(screen.getByRole('status').textContent).toContain('Gather Logs');
    fireEvent.click(screen.getByRole('button', { name: 'Show log' }));
    expect(screen.getAllByText(/Raw\/e0\.mov/).length).toBeGreaterThan(0);
    fireEvent.click(screen.getByRole('button', { name: 'Done' }));
    expect(onDone).toHaveBeenCalledOnce();
  });

  it('cancels a running collect and offers to continue an unfinished one', async () => {
    let release: () => void = () => {};
    state.start.mockImplementationOnce((_session, _plan, options: { signal: AbortSignal }) => new Promise((_, reject) => {
      release = () => reject(new Error('Stopped. Nothing was lost; run it again to continue.'));
      options.signal.addEventListener('abort', () => release());
    }));
    const controller = await renderPanel();
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Collect 2 files' })); });
    expect(controller.current).not.toBeNull();
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Cancel' })); });
    expect(screen.getByRole('alert').textContent).toContain('Nothing was lost');

    state.prepare.mockResolvedValue({ kind: 'unfinished', journal: journal(['removed', 'planned']), accessHandles: [] });
    state.start.mockResolvedValue({ journal: journal(['removed', 'removed']), moved: [], copied: [], failed: [], resumed: true });
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Check again' })); });
    expect(screen.getByText(/1 of 2 files are through/)).toBeTruthy();
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Continue' })); });
    expect(state.start).toHaveBeenLastCalledWith(session, null, expect.anything());
  });

  it('explains why a project cannot collect', async () => {
    state.prepare.mockResolvedValue({ kind: 'unavailable', reason: 'This project is kept in browser storage.' });
    await renderPanel();
    expect(screen.getByRole('alert').textContent).toBe('This project is kept in browser storage.');
  });
});
