import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { GatherProjectDialog } from '../../src/components/common/toolbar/GatherProjectDialog';

const state = vi.hoisted(() => ({ session: { id: 'session' } as unknown, current: null as unknown, scan: vi.fn(), pick: vi.fn(), exportArchive: vi.fn() }));
vi.mock('../../src/services/project/repository/lifecycle/editorRepositoryLifecycle', () => ({ getActiveRepositorySession: () => state.current }));
vi.mock('../../src/services/project/repository/lifecycle/exportProjectArchive', () => ({ pickArchiveOutput: (...args: unknown[]) => state.pick(...args) }));
vi.mock('../../src/services/project/gather/gatherSources', () => ({ scanGatherSources: (...args: unknown[]) => state.scan(...args) }));
vi.mock('../../src/services/project/gather/gatherArchive', () => ({ exportGatheredArchive: (...args: unknown[]) => state.exportArchive(...args) }));
vi.mock('../../src/components/common/toolbar/GatherCollectPanel', () => ({ GatherCollectPanel: () => <p>collect panel</p> }));
vi.mock('../../src/services/logger', () => ({ Logger: { create: () => ({ info: vi.fn(), error: vi.fn(), warn: vi.fn() }) } }));

const scanResult = {
  totalBytes: 2_500_000_000,
  counts: { embedded: 1, ready: 2, fetch: 1, missing: 1 },
  items: [
    { id: 'a', name: 'a.mov', type: 'video', bytes: 1, status: 'ready', identity: null },
    { id: 'm', name: 'missing.wav', type: 'audio', bytes: 1, status: 'missing', reason: 'The file is not reachable.', identity: null },
  ],
};
beforeEach(() => {
  state.current = state.session;
  state.scan.mockReset().mockResolvedValue(scanResult);
  state.pick.mockReset(); state.exportArchive.mockReset();
});
afterEach(cleanup);

describe('Gather project files dialog', () => {
  it('shows the overview with ready, fetched and missing files and the reasons', async () => {
    await act(async () => { render(<GatherProjectDialog onClose={vi.fn()} projectName="Show" />); });
    expect(screen.getByText('3 ready')).toBeTruthy();
    expect(screen.getByText('2.5 GB in total')).toBeTruthy();
    expect(screen.getByText('1 to fetch')).toBeTruthy();
    expect(screen.getByText('1 missing')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Show missing files' }));
    expect(screen.getByText('missing.wav')).toBeTruthy();
    expect(screen.getByText('The file is not reachable.')).toBeTruthy();
  });

  it('opens the save picker from the click, streams the export and reports the result', async () => {
    const output = { write: vi.fn(async () => {}), patch: vi.fn(async () => {}), close: vi.fn(async () => {}), abort: vi.fn(async () => {}) };
    state.pick.mockResolvedValue(output);
    state.exportArchive.mockImplementation(async (_session, _scan, counted, options) => {
      expect(options).toEqual({ includeConversations: true });
      await counted.write(new Uint8Array(10)); await counted.close();
      return { originals: 3, bytes: 2_500_000_000, missing: [{ id: 'm', name: 'missing.wav', reason: 'x' }] };
    });
    await act(async () => { render(<GatherProjectDialog onClose={vi.fn()} projectName="Show" />); });
    fireEvent.click(screen.getByRole('checkbox'));
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Export ZIP…' })); });
    expect(state.pick).toHaveBeenCalledWith('Show');
    expect(output.write).toHaveBeenCalledOnce();
    expect(screen.getByRole('status').textContent).toContain('3 originals streamed (2.5 GB)');
    expect(screen.getByRole('status').textContent).toContain('missing.wav');
  });

  it('switches between the ZIP export and collecting into the project folder', async () => {
    await act(async () => { render(<GatherProjectDialog onClose={vi.fn()} />); });
    expect(screen.getByRole('radio', { name: /Export as ZIP/ }).getAttribute('aria-checked')).toBe('true');
    expect(screen.queryByText('collect panel')).toBeNull();
    fireEvent.click(screen.getByRole('radio', { name: /Collect into project folder/ }));
    expect(screen.getByText('collect panel')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Export ZIP…' })).toBeNull();
  });

  it('does nothing when the save picker is cancelled', async () => {
    state.pick.mockResolvedValue(null);
    await act(async () => { render(<GatherProjectDialog onClose={vi.fn()} />); });
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Export ZIP…' })); });
    expect(state.exportArchive).not.toHaveBeenCalled();
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('aborts a running export with Cancel and keeps nothing', async () => {
    const output = { write: vi.fn(), close: vi.fn(), abort: vi.fn(async () => {}) };
    state.pick.mockResolvedValue(output);
    state.exportArchive.mockImplementation((_session, _scan, _output, _options, signal: AbortSignal) => new Promise((_resolve, reject) => {
      signal.addEventListener('abort', () => reject(new Error('cancelled')));
    }));
    const onClose = vi.fn();
    await act(async () => { render(<GatherProjectDialog onClose={onClose} />); });
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Export ZIP…' })); });
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Cancel export' })); });
    expect(output.abort).toHaveBeenCalledOnce();
    expect(onClose).not.toHaveBeenCalled();
    expect(screen.getByRole('alert').textContent).toContain('Export cancelled');
  });

  it('refuses to export into another project activated while the picker was open', async () => {
    const output = { abort: vi.fn(async () => {}) };
    let finish!: (value: unknown) => void;
    state.pick.mockImplementation(() => new Promise(resolve => { finish = resolve; }));
    await act(async () => { render(<GatherProjectDialog onClose={vi.fn()} />); });
    fireEvent.click(screen.getByRole('button', { name: 'Export ZIP…' }));
    state.current = { id: 'other' };
    await act(async () => { finish(output); });
    expect(state.exportArchive).not.toHaveBeenCalled();
    expect(output.abort).toHaveBeenCalledOnce();
  });

  it('drops pointer focus from its buttons so no focus ring stays after a click', async () => {
    await act(async () => { render(<GatherProjectDialog onClose={vi.fn()} />); });
    const button = screen.getByRole('button', { name: 'Show missing files' });
    button.focus(); fireEvent.pointerUp(button);
    expect(document.activeElement).not.toBe(button);
  });
});
