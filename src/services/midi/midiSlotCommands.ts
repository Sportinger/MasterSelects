import { flags } from '../../engine/featureFlags';
import { useMediaStore } from '../../stores/mediaStore';
import { getSlotLayerIndex } from '../../stores/mediaStore/slotGridGeometry';
import type { SlotMIDIBinding } from '../../types/midi';
import { layerPlaybackManager } from '../layerPlaybackManager';

export async function triggerSlotMIDIAction(slotIndex: number): Promise<void> {
  const mediaStore = useMediaStore.getState();
  const slotEntry = Object.entries(mediaStore.slotAssignments ?? {})
    .find(([, assignedSlotIndex]) => assignedSlotIndex === slotIndex);
  const compositionId = slotEntry?.[0];

  if (!compositionId) {
    return;
  }

  const layerIndex = getSlotLayerIndex(slotIndex);
  if (flags.useLiveSlotTrigger) {
    // Same as a click on the slot: the layer switches with the slot's crossfade (also
    // while the Slot Grid is closed); the playing slot restarts.
    if (layerPlaybackManager.getLayerState(layerIndex)?.compositionId === compositionId) {
      layerPlaybackManager.restartLayer(layerIndex);
    } else {
      layerPlaybackManager.activateLayer(layerIndex, compositionId, undefined, { slotIndex, transition: true });
    }
  }
  mediaStore.triggerLiveSlot(compositionId, layerIndex);
}

export async function triggerSlotMIDIBinding(binding: SlotMIDIBinding): Promise<void> {
  await triggerSlotMIDIAction(binding.slotIndex);
}
