import { create } from 'zustand';

// Which Slot Grid deck (page of 4 x 12 slots) the slot views show (docs/Features/Slot-Grid.md,
// "Decks"). View state only: the slots themselves live in mediaStore.slotAssignments, whose
// indices run on across decks (slotGridGeometry.ts). Live layers keep playing when the deck
// changes, as in Resolume.

interface SlotDeckViewState {
  activeDeck: number;
  /** Decks opened with "+" in this session, including ones that hold no slot yet. */
  openedDecks: number;
  selectDeck: (deckIndex: number) => void;
  /** Open a new empty deck after the last one and show it. */
  addDeck: (usedDecks: number) => void;
}

export const useSlotDeckViewStore = create<SlotDeckViewState>((set) => ({
  activeDeck: 0,
  openedDecks: 1,
  selectDeck: (deckIndex) => set(state => {
    const next = Number.isFinite(deckIndex) ? Math.max(0, Math.floor(deckIndex)) : 0;
    return next === state.activeDeck ? state : { activeDeck: next };
  }),
  addDeck: (usedDecks) => set(state => {
    const count = Math.max(state.openedDecks, usedDecks, state.activeDeck + 1) + 1;
    return { openedDecks: count, activeDeck: count - 1 };
  }),
}));

/** Decks to offer as tabs: every deck with slots, every opened one and the shown one. */
export function getSlotDeckCount(usedDecks: number, state: Pick<SlotDeckViewState, 'activeDeck' | 'openedDecks'>): number {
  return Math.max(1, usedDecks, state.openedDecks, state.activeDeck + 1);
}
