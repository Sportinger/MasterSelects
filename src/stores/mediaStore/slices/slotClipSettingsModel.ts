// Slot clip settings: the slot-playback window, end behavior and crossfade of a
// slotted composition (docs/Features/Slot-Grid.md). Pure helpers shared by the
// slot slice, the Slot Clip tab and live layer playback.

import type { SlotClipSettings } from '../types';

export const MIN_SLOT_CLIP_WINDOW_SECONDS = 0.05;
/** Crossfade when a slot replaces another on its live layer. */
export const DEFAULT_SLOT_TRANSITION_SECONDS = 1;
export const MAX_SLOT_TRANSITION_SECONDS = 10;

export function getDefaultSlotClipSettings(duration: number): SlotClipSettings {
  const safeDuration = Math.max(duration, MIN_SLOT_CLIP_WINDOW_SECONDS);
  return {
    trimIn: 0,
    trimOut: safeDuration,
    endBehavior: 'loop',
    transitionTime: DEFAULT_SLOT_TRANSITION_SECONDS,
  };
}

/** Transition seconds of a slot; older projects without the field get the default. */
export function resolveSlotTransitionSeconds(settings?: Partial<SlotClipSettings> | null): number {
  const value = settings?.transitionTime;
  if (typeof value !== 'number' || !Number.isFinite(value)) return DEFAULT_SLOT_TRANSITION_SECONDS;
  return Math.max(0, Math.min(MAX_SLOT_TRANSITION_SECONDS, value));
}

export function normalizeSlotClipSettings(
  duration: number,
  settings?: Partial<SlotClipSettings> | null,
): SlotClipSettings {
  const defaults = getDefaultSlotClipSettings(duration);
  const safeDuration = defaults.trimOut;
  const requestedTrimIn = settings?.trimIn ?? defaults.trimIn;
  const requestedTrimOut = settings?.trimOut ?? defaults.trimOut;
  const endBehavior = settings?.endBehavior ?? defaults.endBehavior;
  const transitionTime = resolveSlotTransitionSeconds(settings);

  if (safeDuration <= MIN_SLOT_CLIP_WINDOW_SECONDS) {
    return { trimIn: 0, trimOut: safeDuration, endBehavior, transitionTime };
  }

  const trimIn = Math.max(0, Math.min(requestedTrimIn, safeDuration - MIN_SLOT_CLIP_WINDOW_SECONDS));
  const minTrimOut = Math.min(safeDuration, trimIn + MIN_SLOT_CLIP_WINDOW_SECONDS);
  const trimOut = Math.max(minTrimOut, Math.min(requestedTrimOut, safeDuration));

  return { trimIn, trimOut, endBehavior, transitionTime };
}

export function areSlotClipSettingsEqual(a: SlotClipSettings, b: SlotClipSettings): boolean {
  return a.trimIn === b.trimIn &&
    a.trimOut === b.trimOut &&
    a.endBehavior === b.endBehavior &&
    resolveSlotTransitionSeconds(a) === resolveSlotTransitionSeconds(b) &&
    (a.transitionTime === undefined) === (b.transitionTime === undefined);
}
