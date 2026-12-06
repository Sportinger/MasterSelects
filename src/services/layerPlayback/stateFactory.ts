import type { Composition } from '../../stores/mediaStore/types';
import type { LayerCompState } from './layerPlaybackState';
import type { SlotRig } from './slotRig';
import type { SlotFade } from './slotTransition';

interface CreateActiveLayerStateInput {
  compositionId: string;
  composition: Composition;
  duration: number;
  initialTime: number;
  nowMs: number;
  resourceOwnership: LayerCompState['resourceOwnership'];
  slotIndex: number | null;
  rig: SlotRig | null;
  token: number;
  fade: SlotFade | null;
}

export function createActiveLayerState({
  compositionId,
  composition,
  duration,
  initialTime,
  nowMs,
  resourceOwnership,
  slotIndex,
  rig,
  token,
  fade,
}: CreateActiveLayerStateInput): LayerCompState {
  return {
    compositionId,
    composition,
    duration,
    anchorTime: initialTime,
    anchorStartedAt: nowMs,
    playbackState: 'playing',
    clearRequested: false,
    resourceOwnership,
    slotIndex,
    rig,
    token,
    fade,
    pendingRig: null,
  };
}
