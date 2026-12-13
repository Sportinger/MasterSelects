import { lazy } from 'react';
import { EditorStartup } from '../../src/components/common/EditorStartup';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { AppLoadingScreen } from '../../src/components/common/AppLoadingScreen';

afterEach(() => {
  cleanup();
  localStorage.removeItem('ms.startup.duration:' + location.pathname);
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

describe('AppLoadingScreen', () => {
  it('shows a compact accessible progress indicator', () => {
    render(<AppLoadingScreen />);

    expect(screen.getByRole('status', { name: 'Opening MasterSelects' })).toBeInTheDocument();
    expect(screen.getByRole('progressbar', { name: 'Opening MasterSelects progress' }))
      .not.toHaveAttribute('aria-valuenow');
    expect(screen.getByText('MasterSelects')).toBeInTheDocument();
  });

  it('does not claim a numeric completion value while content is pending', () => {
    render(<AppLoadingScreen label="Preparing editor" />);

    const progress = screen.getByRole('progressbar', { name: 'Preparing editor progress' });
    expect(progress).not.toHaveAttribute('aria-valuenow');
    expect(progress.querySelectorAll('.app-loading-clip')).toHaveLength(6);
    expect(progress.querySelector('.app-loading-playhead')).toBeInTheDocument();
  });

  function openPendingEditor() {
    let finish!: () => void;
    const pending = new Promise<void>(resolve => { finish = resolve; });
    const Editor = lazy(async () => {
      await pending;
      return { default: () => <button>Editor</button> };
    });
    render(<EditorStartup><Editor /></EditorStartup>);
    return async () => { await act(async () => { finish(); }); };
  }

  it('reveals the editor on a fast start and dismisses the indicator after one sweep', async () => {
    const finish = openPendingEditor();
    expect(screen.getByRole('progressbar')).toHaveAttribute('aria-valuenow', '0');
    await finish();
    expect(screen.getByRole('button', { name: 'Editor' })).toBeEnabled();
    expect(screen.getByRole('progressbar')).toHaveAttribute('aria-valuenow', '100');
    fireEvent.animationEnd(screen.getByRole('progressbar'));
    expect(screen.getByRole('status')).toBeInTheDocument();
    fireEvent.animationEnd(screen.getByRole('status'));
    expect(screen.queryByRole('progressbar')).not.toBeInTheDocument();
  });

  it('does not cut off a delayed sweep, and clears it when the tab is hidden', async () => {
    vi.useFakeTimers();
    const finish = openPendingEditor();
    act(() => vi.advanceTimersByTime(12000));
    expect(screen.getByRole('progressbar')).not.toHaveAttribute('aria-valuenow', '100');
    await finish();
    act(() => vi.advanceTimersByTime(500));
    expect(screen.getByRole('progressbar')).toHaveAttribute('aria-valuenow', '100');
    vi.spyOn(document, 'hidden', 'get').mockReturnValue(true);
    fireEvent(document, new Event('visibilitychange'));
    expect(screen.queryByRole('progressbar')).not.toBeInTheDocument();
  });

  it('plans the export earlier after a quick load and later after a slow load', async () => {
    vi.useFakeTimers();
    const plannedStarts: number[] = [];
    for (const elapsed of [150, 3000, 1000]) {
      const finish = openPendingEditor();
      plannedStarts.push(parseFloat(screen.getByRole('status').style.getPropertyValue('--edit')));
      act(() => vi.advanceTimersByTime(elapsed));
      await finish();
      cleanup();
    }
    expect(plannedStarts[1]).toBeGreaterThanOrEqual(360);
    expect(plannedStarts[1]).toBeLessThan(plannedStarts[0]);
    expect(plannedStarts[2]).toBeGreaterThan(plannedStarts[1]);
  });

  it('still finishes when local timing storage is blocked', async () => {
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => { throw new Error('blocked'); });
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => { throw new Error('blocked'); });
    const finish = openPendingEditor();
    await finish();
    fireEvent.animationEnd(screen.getByRole('status'));
    expect(screen.queryByRole('progressbar')).not.toBeInTheDocument();
  });

  it('skips the final sweep with reduced motion', async () => {
    vi.stubGlobal('matchMedia', () => ({ matches: true }));
    const finish = openPendingEditor();
    expect(screen.getByRole('progressbar')).toBeInTheDocument();
    await finish();
    expect(screen.queryByRole('progressbar')).not.toBeInTheDocument();
  });

  it('moves two clips every 500ms, producing four clip movements per second', () => {
    vi.useFakeTimers();
    vi.spyOn(Math, 'random').mockReturnValue(0.9);
    const { container } = render(<AppLoadingScreen />);
    const readSlots = () => Array.from(container.querySelectorAll('.app-loading-clip'))
      .map((clip) => clip.getAttribute('data-slot'));

    const initialSlots = readSlots();
    act(() => vi.advanceTimersByTime(320));
    const firstSwapSlots = readSlots();
    expect(firstSwapSlots.filter((slot, index) => slot !== initialSlots[index])).toHaveLength(2);

    act(() => vi.advanceTimersByTime(500));
    const secondSwapSlots = readSlots();
    expect(secondSwapSlots.filter((slot, index) => slot !== firstSwapSlots[index])).toHaveLength(2);
  });
});
