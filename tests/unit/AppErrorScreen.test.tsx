import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

const diagnostics = vi.hoisted(() => ({ reportRootScreenError: vi.fn() }));
const chunkRecovery = vi.hoisted(() => ({ recoverFromChunkRenderError: vi.fn(() => false) }));

vi.mock('../../src/services/diagnostics/diagnosticReporter', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../src/services/diagnostics/diagnosticReporter')>()),
  reportRootScreenError: diagnostics.reportRootScreenError,
}));
vi.mock('../../src/runtime/chunkLoadRecovery', () => chunkRecovery);

import { AppErrorBoundary, formatAppErrorDetails } from '../../src/components/common/AppErrorScreen';
import { claimRootScreenError, createReactRootErrorHandlers } from '../../src/services/diagnostics/diagnosticReporter';

function BrokenPanel(): never {
  throw new Error('Cannot read properties of undefined (reading "tracks")');
}

function renderCrash(onFailure = vi.fn(), onReload = vi.fn()) {
  // React logs the caught error; keep the test output quiet.
  vi.spyOn(console, 'error').mockImplementation(() => undefined);
  render(
    <AppErrorBoundary onFailure={onFailure} onReload={onReload}>
      <BrokenPanel />
    </AppErrorBoundary>,
  );
  return { onFailure, onReload };
}

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  diagnostics.reportRootScreenError.mockClear();
  chunkRecovery.recoverFromChunkRenderError.mockClear();
});

describe('AppErrorBoundary', () => {
  it('shows the error screen instead of an empty page and reports the error once', () => {
    const { onFailure } = renderCrash();

    expect(screen.getByRole('alert')).toHaveAccessibleName('Something went wrong');
    expect(screen.getByText('Cannot read properties of undefined (reading "tracks")')).toBeInTheDocument();
    expect(diagnostics.reportRootScreenError).toHaveBeenCalledTimes(1);
    const [error, info] = diagnostics.reportRootScreenError.mock.calls[0];
    expect((error as Error).message).toContain('reading "tracks"');
    expect(info.componentStack).toContain('BrokenPanel');
    expect(onFailure).toHaveBeenCalledTimes(1);
    expect(chunkRecovery.recoverFromChunkRenderError).toHaveBeenCalledWith(error);
  });

  it('puts keyboard focus on Reload and reloads on activation', () => {
    const { onReload } = renderCrash();

    const reload = screen.getByRole('button', { name: 'Reload' });
    expect(reload).toHaveFocus();
    fireEvent.click(reload);
    expect(onReload).toHaveBeenCalledTimes(1);
  });

  it('copies plain details with the component stack and without the page query', async () => {
    window.history.replaceState(null, '', '/editor?claim=secret-code');
    const writeText = vi.fn(() => Promise.resolve());
    Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText } });
    renderCrash();

    fireEvent.click(screen.getByRole('button', { name: 'Copy details' }));

    await waitFor(() => expect(screen.getByText('Copied')).toBeInTheDocument());
    const details = writeText.mock.calls[0][0] as string;
    expect(details).toContain('Error: Cannot read properties of undefined');
    expect(details).toContain('Page: /editor');
    expect(details).toContain('BrokenPanel');
    expect(details).not.toContain('secret-code');
    window.history.replaceState(null, '', '/');
  });

  it('says so when the clipboard refuses', async () => {
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: { writeText: () => Promise.reject(new Error('denied')) },
    });
    renderCrash();

    fireEvent.click(screen.getByRole('button', { name: 'Copy details' }));

    await waitFor(() => expect(screen.getByText('Copy failed')).toBeInTheDocument());
  });

  it('formats non-Error throws', () => {
    expect(formatAppErrorDetails('plain string', null)).toContain('Error: plain string');
  });
});

describe('root caught-error hook', () => {
  async function postedDiagnostics(error: unknown): Promise<number> {
    vi.useFakeTimers();
    const fetchMock = vi.fn(() => Promise.resolve(new Response('{}', { status: 200 })));
    vi.stubGlobal('fetch', fetchMock);
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    createReactRootErrorHandlers().onCaughtError(error, { componentStack: '\n    at BrokenPanel' });
    await vi.advanceTimersByTimeAsync(5_000);
    vi.useRealTimers();
    vi.unstubAllGlobals();
    return fetchMock.mock.calls.filter(([url]) => String(url).includes('/api/analytics/diagnostics')).length;
  }

  it('reports an error caught by any other boundary', async () => {
    expect(await postedDiagnostics(new Error('sheet failed in a mobile panel'))).toBe(1);
  });

  it('stays quiet for an error the root error screen reports itself', async () => {
    const claimed = new Error('root screen crash');
    claimRootScreenError(claimed);
    expect(await postedDiagnostics(claimed)).toBe(0);
  });
});

describe('pauseTimelinePlaybackIfRunning', () => {
  type StoreGlobal = typeof globalThis & { __timelineStoreModule?: unknown };

  afterEach(() => {
    delete (globalThis as StoreGlobal).__timelineStoreModule;
  });

  function installTimeline(isPlaying: boolean) {
    const pause = vi.fn();
    (globalThis as StoreGlobal).__timelineStoreModule = {
      useTimelineStore: { getState: () => ({ isPlaying, pause }) },
    };
    return pause;
  }

  it('pauses a playing timeline', async () => {
    const { pauseTimelinePlaybackIfRunning } = await import('../../src/services/timeline/timelineRuntimeCoordinator');
    const pause = installTimeline(true);
    expect(pauseTimelinePlaybackIfRunning()).toBe(true);
    expect(pause).toHaveBeenCalledTimes(1);
  });

  it('leaves a stopped timeline alone and does nothing before the editor is loaded', async () => {
    const { pauseTimelinePlaybackIfRunning } = await import('../../src/services/timeline/timelineRuntimeCoordinator');
    const pause = installTimeline(false);
    expect(pauseTimelinePlaybackIfRunning()).toBe(false);
    expect(pause).not.toHaveBeenCalled();
    delete (globalThis as StoreGlobal).__timelineStoreModule;
    expect(pauseTimelinePlaybackIfRunning()).toBe(false);
  });
});

describe('Open previous version on the error screen', () => {
  function renderWith(previousVersion: { available: () => Promise<boolean>; open: () => Promise<'reloading' | 'no-older-version' | 'no-project'> }) {
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    render(
      <AppErrorBoundary onReload={vi.fn()} previousVersion={previousVersion}>
        <BrokenPanel />
      </AppErrorBoundary>,
    );
  }

  it('offers the earlier version when a project is open and keeps focus on Reload', async () => {
    const open = vi.fn(async () => 'reloading' as const);
    renderWith({ available: async () => true, open });
    const button = await screen.findByRole('button', { name: 'Open previous version' });
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Reload' }));
    fireEvent.click(button);
    await waitFor(() => expect(open).toHaveBeenCalledTimes(1));
    expect(screen.getByText(/one step earlier\. Nothing is deleted/)).toBeTruthy();
  });

  it('says so when the project has no older version instead of doing nothing', async () => {
    renderWith({ available: async () => true, open: async () => 'no-older-version' });
    fireEvent.click(await screen.findByRole('button', { name: 'Open previous version' }));
    expect(await screen.findByText('This project has no older version to open.')).toBeTruthy();
  });

  it('shows no such button without an open project', async () => {
    const available = vi.fn(async () => false);
    renderWith({ available, open: vi.fn() });
    await waitFor(() => expect(available).toHaveBeenCalled());
    expect(screen.queryByRole('button', { name: 'Open previous version' })).toBeNull();
  });
});
