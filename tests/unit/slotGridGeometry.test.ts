import { describe, expect, it } from 'vitest';
import {
  SLOTS_PER_DECK,
  countUsedSlotDecks,
  getSlotColumnIndex,
  getSlotDeckIndex,
  getSlotGridLabel,
  getSlotIndex,
  getSlotLayerIndex,
} from '../../src/stores/mediaStore/slotGridGeometry';

describe('slot grid decks', () => {
  it('runs slot indices on across decks of 4 layers x 12 columns', () => {
    expect(SLOTS_PER_DECK).toBe(48);
    expect(getSlotIndex(0, 0, 0)).toBe(0);
    expect(getSlotIndex(0, 3, 11)).toBe(47);
    expect(getSlotIndex(1, 0, 0)).toBe(48);
    expect(getSlotIndex(2, 1, 2)).toBe(110);
  });

  it('plays a slot on any deck on the layer of its row', () => {
    expect(getSlotLayerIndex(13)).toBe(1);
    expect(getSlotLayerIndex(48 + 13)).toBe(1);
    expect(getSlotLayerIndex(96 + 47)).toBe(3);
    expect(getSlotDeckIndex(47)).toBe(0);
    expect(getSlotDeckIndex(48)).toBe(1);
    expect(getSlotColumnIndex(48 + 14)).toBe(2);
  });

  it('labels slots of later decks with the deck number', () => {
    expect(getSlotGridLabel(2)).toBe('A3');
    expect(getSlotGridLabel(48 + 2)).toBe('2·A3');
    expect(getSlotGridLabel(96 + 12)).toBe('3·B1');
  });

  it('counts the decks that hold slots, at least one', () => {
    expect(countUsedSlotDecks(undefined)).toBe(1);
    expect(countUsedSlotDecks({ a: 0, b: 47 })).toBe(1);
    expect(countUsedSlotDecks({ a: 0, b: 100 })).toBe(3);
  });
});
