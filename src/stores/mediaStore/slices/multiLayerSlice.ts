// Multi-layer playback actions slice - extracted from compositionSlice
// Resolume-style layer activation/deactivation

import type { Composition, MediaSliceCreator } from '../types';
import { isUserVisibleComposition } from '../compositionVisibility';

export interface MultiLayerActions {
  activateOnLayer: (compositionId: string, layerIndex: number) => void;
  triggerLiveSlot: (compositionId: string, layerIndex: number) => void;
  deactivateLayer: (layerIndex: number) => void;
  activateColumn: (colIndex: number) => void;
  triggerLiveColumn: (colIndex: number) => void;
  deactivateAllLayers: () => void;
  /** Make a slot the focused one (its MIDI knob setup fires) without triggering it. */
  focusSlot: (compositionId: string | null) => void;
  setLayerOpacity: (layerIndex: number, opacity: number) => void;
  setMasterLayerOpacity: (opacity: number) => void;
}

function assignCompositionToLayer(
  activeLayerSlots: Record<number, string | null>,
  compositionId: string,
  layerIndex: number
): Record<number, string | null> {
  const newSlots = { ...activeLayerSlots };
  // Remove this comp from any other layer it might be on.
  for (const [key, val] of Object.entries(newSlots)) {
    if (val === compositionId) {
      delete newSlots[Number(key)];
    }
  }
  newSlots[layerIndex] = compositionId;
  return newSlots;
}

function buildColumnLayerSlots(
  compositions: Composition[],
  slotAssignments: Record<string, number>,
  colIndex: number
): Record<number, string | null> {
  const GRID_COLS = 12;
  const GRID_ROWS = 4;
  const TOTAL_SLOTS = GRID_COLS * GRID_ROWS;
  const slotMap: (Composition | null)[] = new Array(TOTAL_SLOTS).fill(null);

  for (const [compId, slotIdx] of Object.entries(slotAssignments)) {
    if (slotIdx >= 0 && slotIdx < TOTAL_SLOTS) {
      const comp = compositions.find(c => c.id === compId && isUserVisibleComposition(c));
      if (comp) {
        slotMap[slotIdx] = comp;
      }
    }
  }

  const newSlots: Record<number, string | null> = {};
  // Rows top (A) to bottom (D): the first filled row becomes the focused slot.
  for (let row = 0; row < GRID_ROWS; row++) {
    const slotIndex = row * GRID_COLS + colIndex;
    const comp = slotMap[slotIndex];
    if (comp) {
      newSlots[row] = comp.id;
    }
  }

  return newSlots;
}

/** Composition of the topmost filled layer (A first). */
function getTopLayerComposition(activeLayerSlots: Record<number, string | null>): string | null {
  const rows = Object.keys(activeLayerSlots).map(Number).sort((a, b) => a - b);
  for (const row of rows) {
    const compositionId = activeLayerSlots[row];
    if (compositionId) return compositionId;
  }
  return null;
}

export const createMultiLayerSlice: MediaSliceCreator<MultiLayerActions> = (set, get) => ({
  activateOnLayer: (compositionId: string, layerIndex: number) => {
    const { activeLayerSlots } = get();
    set({
      activeLayerSlots: assignCompositionToLayer(activeLayerSlots, compositionId, layerIndex),
      focusedSlotCompositionId: compositionId,
    });
  },

  triggerLiveSlot: (compositionId: string, layerIndex: number) => {
    const { activeLayerSlots } = get();
    set({
      activeLayerSlots: assignCompositionToLayer(activeLayerSlots, compositionId, layerIndex),
      focusedSlotCompositionId: compositionId,
    });
  },

  deactivateLayer: (layerIndex: number) => {
    const { activeLayerSlots } = get();
    const newSlots = { ...activeLayerSlots };
    delete newSlots[layerIndex];
    set({ activeLayerSlots: newSlots });
  },

  activateColumn: (colIndex: number) => {
    const { compositions, slotAssignments, focusedSlotCompositionId } = get();
    const activeLayerSlots = buildColumnLayerSlots(compositions, slotAssignments, colIndex);
    set({ activeLayerSlots, focusedSlotCompositionId: getTopLayerComposition(activeLayerSlots) ?? focusedSlotCompositionId });
  },

  triggerLiveColumn: (colIndex: number) => {
    const { compositions, slotAssignments, focusedSlotCompositionId } = get();
    const activeLayerSlots = buildColumnLayerSlots(compositions, slotAssignments, colIndex);
    set({ activeLayerSlots, focusedSlotCompositionId: getTopLayerComposition(activeLayerSlots) ?? focusedSlotCompositionId });
  },

  deactivateAllLayers: () => {
    set({ activeLayerSlots: {} });
  },

  focusSlot: (compositionId: string | null) => {
    if (get().focusedSlotCompositionId === compositionId) return;
    set({ focusedSlotCompositionId: compositionId });
  },

  setLayerOpacity: (layerIndex: number, opacity: number) => {
    const { layerOpacities } = get();
    const next = Math.max(0, Math.min(1, Number.isFinite(opacity) ? opacity : 1));
    if (layerOpacities[layerIndex] === next) return;
    set({ layerOpacities: { ...layerOpacities, [layerIndex]: next } });
  },

  setMasterLayerOpacity: (opacity: number) => {
    const next = Math.max(0, Math.min(1, Number.isFinite(opacity) ? opacity : 1));
    if (get().masterLayerOpacity === next) return;
    set({ masterLayerOpacity: next });
  },
});
