import { act, fireEvent, render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { SlotDeckTabs } from '../../src/components/panels/slot-grid/SlotDeckTabs';
import { useMediaStore } from '../../src/stores/mediaStore';
import { useSlotDeckViewStore } from '../../src/stores/slotDeckViewStore';

describe('slot deck tabs', () => {
  beforeEach(() => {
    // mediaStore is mocked globally (tests/setup.ts): feed the selectors a fixed state.
    const mediaState = { slotAssignments: { a: 0, b: 50 }, activeLayerSlots: { 0: 'b' } };
    vi.mocked(useMediaStore).mockImplementation(((selector: (state: typeof mediaState) => unknown) => selector(mediaState)) as never);
    act(() => {
      useSlotDeckViewStore.setState({ activeDeck: 0, openedDecks: 1 });
    });
  });

  it('offers every deck that holds slots and marks the one playing', () => {
    render(<SlotDeckTabs />);
    expect(screen.getByRole('tab', { name: /Deck 1/ }).getAttribute('aria-selected')).toBe('true');
    expect(screen.getByRole('tab', { name: /Deck 2/ }).getAttribute('title')).toBe('Deck 2 (playing)');
  });

  it('switches decks and opens a new empty one with +', () => {
    render(<SlotDeckTabs />);
    fireEvent.click(screen.getByRole('tab', { name: /Deck 2/ }));
    expect(useSlotDeckViewStore.getState().activeDeck).toBe(1);
    fireEvent.click(screen.getByRole('button', { name: 'New deck' }));
    expect(useSlotDeckViewStore.getState().activeDeck).toBe(2);
    expect(screen.getByRole('tab', { name: /Deck 3/ })).toBeTruthy();
  });
});
