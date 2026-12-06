// Slot Grid geometry (docs/Features/Slot-Grid.md, "Decks").
//
// A deck is one page of 4 layers (A-D) x 12 columns. Slot indices run on across decks:
// deck 0 holds 0..47, deck 1 holds 48..95, and so on. The layer of a slot is its row
// within its deck, so a slot on any deck plays on the same four live layers.

export const SLOT_GRID_COLS = 12;
export const SLOT_GRID_ROWS = 4;
export const SLOTS_PER_DECK = SLOT_GRID_COLS * SLOT_GRID_ROWS;

function safeIndex(slotIndex: number): number {
  return Number.isFinite(slotIndex) ? Math.max(0, Math.floor(slotIndex)) : 0;
}

/** Deck (page) of a slot, 0-based. */
export function getSlotDeckIndex(slotIndex: number): number {
  return Math.floor(safeIndex(slotIndex) / SLOTS_PER_DECK);
}

/** Live layer of a slot (0 = A .. 3 = D): its row within its deck. */
export function getSlotLayerIndex(slotIndex: number): number {
  return Math.floor((safeIndex(slotIndex) % SLOTS_PER_DECK) / SLOT_GRID_COLS);
}

/** Column of a slot within its deck, 0-based. */
export function getSlotColumnIndex(slotIndex: number): number {
  return safeIndex(slotIndex) % SLOT_GRID_COLS;
}

export function getSlotIndex(deckIndex: number, row: number, col: number): number {
  return safeIndex(deckIndex) * SLOTS_PER_DECK + row * SLOT_GRID_COLS + col;
}

/** "A3" on the first deck, "2·A3" on deck 2 and later. */
export function getSlotGridLabel(slotIndex: number): string {
  const deck = getSlotDeckIndex(slotIndex);
  const cell = `${String.fromCharCode(65 + getSlotLayerIndex(slotIndex))}${getSlotColumnIndex(slotIndex) + 1}`;
  return deck > 0 ? `${deck + 1}·${cell}` : cell;
}

/** Number of decks that hold at least one slot (at least 1). */
export function countUsedSlotDecks(slotAssignments: Record<string, number> | undefined): number {
  let decks = 1;
  for (const slotIndex of Object.values(slotAssignments ?? {})) {
    if (Number.isFinite(slotIndex) && slotIndex >= 0) decks = Math.max(decks, getSlotDeckIndex(slotIndex) + 1);
  }
  return decks;
}
