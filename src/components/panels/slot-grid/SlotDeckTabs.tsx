import { useMediaStore } from '../../../stores/mediaStore';
import { countUsedSlotDecks, getSlotDeckIndex } from '../../../stores/mediaStore/slotGridGeometry';
import { getSlotDeckCount, useSlotDeckViewStore } from '../../../stores/slotDeckViewStore';
import { t } from '../../../i18n';

/**
 * Deck tabs next to the "Slot Grid" title (docs/Features/Slot-Grid.md, "Decks"): one page of
 * 4 x 12 slots per deck. Switching decks only changes what the grid shows; live layers keep
 * playing. A dot marks decks that hold a slot playing right now.
 */
export function SlotDeckTabs() {
  const slotAssignments = useMediaStore(state => state.slotAssignments);
  const activeLayerSlots = useMediaStore(state => state.activeLayerSlots);
  const activeDeck = useSlotDeckViewStore(state => state.activeDeck);
  const openedDecks = useSlotDeckViewStore(state => state.openedDecks);
  const selectDeck = useSlotDeckViewStore(state => state.selectDeck);
  const addDeck = useSlotDeckViewStore(state => state.addDeck);

  const usedDecks = countUsedSlotDecks(slotAssignments);
  const deckCount = getSlotDeckCount(usedDecks, { activeDeck, openedDecks });

  const liveDecks = new Set<number>();
  for (const compositionId of Object.values(activeLayerSlots ?? {})) {
    const slotIndex = compositionId ? slotAssignments?.[compositionId] : undefined;
    if (typeof slotIndex === 'number' && slotIndex >= 0) liveDecks.add(getSlotDeckIndex(slotIndex));
  }

  return (
    <div className="slot-deck-tabs" role="tablist" aria-label={t('Slot decks')}>
      {Array.from({ length: deckCount }, (_, deckIndex) => (
        <button
          key={deckIndex}
          type="button"
          role="tab"
          aria-selected={deckIndex === activeDeck}
          className={`slot-deck-tab${deckIndex === activeDeck ? ' active' : ''}`}
          title={liveDecks.has(deckIndex) ? t('Deck {number} (playing)', { number: deckIndex + 1 }) : t('Deck {number}', { number: deckIndex + 1 })}
          onClick={() => selectDeck(deckIndex)}
        >
          {t('Deck {number}', { number: deckIndex + 1 })}
          {liveDecks.has(deckIndex) && <span className="slot-deck-tab-live" aria-hidden="true" />}
        </button>
      ))}
      <button
        type="button"
        className="slot-deck-tab slot-deck-tab-add"
        title={t('New deck')}
        aria-label={t('New deck')}
        onClick={() => addDeck(usedDecks)}
      >
        +
      </button>
    </div>
  );
}
