import type { Composition, SlotClipEndBehavior } from '../../stores/mediaStore/types';
import type { SlotRig } from './slotRig';
import type { SlotFade } from './slotTransition';

export interface LayerCompState {
  compositionId: string;
  composition: Composition;
  duration: number;
  anchorTime: number;
  anchorStartedAt: number;
  playbackState: 'playing' | 'paused' | 'stopped';
  clearRequested: boolean;
  /** 'slot-deck': the rig belongs to a prepared slot deck and goes back to it. */
  resourceOwnership: 'layer' | 'slot-deck';
  slotIndex: number | null;
  /** Hydrated composition; null while it is still being prepared. */
  rig: SlotRig | null;
  /** Unique per activation (render layer ids, stale async results). */
  token: number;
  /** Fade-in of this slot over the one it replaced; null = fully visible. */
  fade: SlotFade | null;
  /** Rebuilt rig waiting for its media before it replaces `rig` (composition edited). */
  pendingRig: SlotRig | null;
}

export interface LayerPlaybackInfo {
  compositionId: string;
  currentTime: number;
  trimIn: number;
  trimOut: number;
  endBehavior: SlotClipEndBehavior;
  playbackState: LayerCompState['playbackState'];
  shouldRender: boolean;
}

export interface PlaybackWindow {
  trimIn: number;
  trimOut: number;
  endBehavior: SlotClipEndBehavior;
}
