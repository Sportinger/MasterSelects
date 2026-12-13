import { lazy } from 'react';
import { EditorStartup } from '../../src/components/common/EditorStartup';
import { act, cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { AppLoadingScreen } from '../../src/components/common/AppLoadingScreen';

afterEach(() => {
  cleanup();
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

  it('lets the editor mount immediately while the miniature finishes one complete export', async () => {
    vi.useFakeTimers();
    let finish!: () => void;
    const pending = new Promise<void>(resolve => { finish = resolve; });
    const Editor = lazy(async () => {
      await pending;
      return { default: () => <button>Editor</button> };
    });
    const { container } = render(<EditorStartup><Editor /></EditorStartup>);
    expect(screen.getByText('Import')).toBeInTheDocument();
    act(() => vi.advanceTimersByTime(180));
    await act(async () => { finish(); });
    expect(screen.getByRole('button', { name: 'Editor' })).toBeEnabled();
    expect(screen.getByRole('progressbar')).toHaveAttribute('aria-valuenow', '100');
    act(() => vi.advanceTimersByTime(2000));
    expect(screen.getByText('Edit')).toBeInTheDocument();
    act(() => vi.advanceTimersByTime(1540));
    expect(screen.getByText('Export')).toBeInTheDocument();
    const fill = () => Number(container.querySelector('[data-render-fill]')?.getAttribute('width'));
    expect(fill()).toBeLessThan(20);
    act(() => vi.advanceTimersByTime(800));
    expect(fill()).toBeGreaterThan(165);
    expect(fill()).toBeLessThan(205);
    act(() => vi.advanceTimersByTime(850));
    expect(screen.getByText('100%')).toBeInTheDocument();
    expect(fill()).toBe(360);
    act(() => vi.advanceTimersByTime(700));
    expect(screen.queryByRole('progressbar')).not.toBeInTheDocument();
  });

  it('waits for the editor even when the mini edit has already finished', async () => {
    vi.useFakeTimers();
    let finish!: () => void;
    const pending = new Promise<void>(resolve => { finish = resolve; });
    const Editor = lazy(async () => {
      await pending;
      return { default: () => null };
    });
    render(<EditorStartup><Editor /></EditorStartup>);
    act(() => vi.advanceTimersByTime(12000));
    expect(screen.getByText('Edit')).toBeInTheDocument();
    expect(screen.queryByText('100%')).not.toBeInTheDocument();
    await act(async () => { finish(); });
    act(() => vi.advanceTimersByTime(64));
    expect(screen.getByText('Export')).toBeInTheDocument();
  });

  it('skips the animation and simulated export with reduced motion', async () => {
    vi.stubGlobal('matchMedia', () => ({ matches: true, addEventListener: vi.fn(), removeEventListener: vi.fn() }));
    let finish!: () => void;
    const pending = new Promise<void>(resolve => { finish = resolve; });
    const Editor = lazy(async () => {
      await pending;
      return { default: () => null };
    });
    const { container } = render(<EditorStartup><Editor /></EditorStartup>);
    expect(screen.getByText('Loading')).toBeInTheDocument();
    expect(container.querySelector('.startup-timeline')).toBeNull();
    await act(async () => { finish(); });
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
