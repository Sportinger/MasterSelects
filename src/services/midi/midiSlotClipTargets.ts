// MIDI parameter bindings whose clip is not in the open editor timeline but plays on a
// Slot Grid layer (docs/Features/Slot-Grid.md, "Live Session"). The binding keeps the
// clip id of the slot composition; the live layer looks the clip up in its slot rig and
// the value goes into the live value overlay, which the slot rig applies by that id.
// Keyframed properties keep their animation in a playing slot.
//
// A slot knob (binding.slotScope) looks its clip up only in the rigs of its own composition:
// duplicated slot compositions share clip ids, and during a crossfade both play. Its value is
// stored for that composition (midiLiveValues, `<compositionId>/<clipId>`).

import type { Keyframe } from '../../types/keyframes';
import type { TimelineClip } from '../../types/timeline';
import type { MIDIParameterBinding } from '../../types/midi';
import {
  getMIDILiveValue,
  isMIDILiveTransformProperty,
  parseMIDILiveEffectProperty,
  readMIDILiveTransformBase,
  setMIDILiveValue,
} from './midiLiveValues';

/**
 * Finds a clip of a playing slot by its clip id in the slot composition; with `compositionId`
 * only in that composition's live rigs.
 */
export type LiveSlotClipSource = (sourceClipId: string, compositionId?: string) => TimelineClip | null;

let liveSlotClipSource: LiveSlotClipSource | null = null;

/** Registered by layerPlaybackManager (no import from MIDI into the playback service). */
export function registerLiveSlotClipSource(source: LiveSlotClipSource | null): void {
  liveSlotClipSource = source;
}

export function findLiveSlotClip(sourceClipId: string, compositionId?: string): TimelineClip | null {
  return liveSlotClipSource?.(sourceClipId, compositionId) ?? null;
}

function hasKeyframesFor(clip: TimelineClip, property: string): boolean {
  const keyframes = (clip as TimelineClip & { keyframes?: readonly Keyframe[] }).keyframes;
  return Boolean(keyframes?.some((keyframe) => keyframe.property === property));
}

/** Stored value of a live-capable property of a slot clip, or null when MIDI cannot drive it live. */
export function resolveLiveSlotClipBase(clip: TimelineClip, property: string): number | null {
  if (hasKeyframesFor(clip, property)) return null;
  if (isMIDILiveTransformProperty(property)) {
    if (clip.source?.type === 'camera') return null;
    const base = readMIDILiveTransformBase(clip.transform, property);
    return Number.isFinite(base) ? base : null;
  }
  const target = parseMIDILiveEffectProperty(property);
  const stored = target ? clip.effects?.find((effect) => effect.id === target.effectId)?.params?.[target.paramName] : undefined;
  return typeof stored === 'number' && Number.isFinite(stored) ? stored : null;
}

/**
 * Apply a value to a clip of a playing slot. 'missing' when no live layer plays the clip;
 * otherwise whether a live value changed.
 */
export function applyLiveSlotClipValue(binding: MIDIParameterBinding, value: number): boolean | 'missing' {
  const clip = findLiveSlotClip(binding.clipId, binding.slotScope);
  if (!clip) return 'missing';
  const properties = binding.properties && binding.properties.length > 0 ? binding.properties : [binding.property];
  let changed = false;
  for (const property of properties) {
    const base = resolveLiveSlotClipBase(clip, property);
    if (base !== null && setMIDILiveValue(binding.clipId, property, value, base, binding.id, binding.slotScope)) changed = true;
  }
  return changed;
}

/** Current value of a slot clip property (live value over the stored one), or undefined. */
export function readLiveSlotClipValue(binding: MIDIParameterBinding): number | undefined {
  const clip = findLiveSlotClip(binding.clipId, binding.slotScope);
  if (!clip) return undefined;
  const base = resolveLiveSlotClipBase(clip, binding.property);
  if (base === null) return undefined;
  return getMIDILiveValue(binding.clipId, binding.property, base, binding.slotScope) ?? base;
}
