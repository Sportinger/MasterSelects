// Knob setups per Slot Grid slot (docs/Features/Slot-Grid.md, "Knobs Per Slot").
//
// A parameter binding can belong to a slotted composition (binding.slotScope). It fires
// only while that slot is the focused slot: the most recently triggered slot of the grid
// (click, MIDI slot note, column launch: its top row). Unscoped bindings always fire.
// The scope is the composition, not the grid position, so moving a slot keeps its knobs.
//
// Soft takeover (binding.pickup): when a scoped binding becomes active again, its knob
// first has to reach the parameter's current value; until then CC values are ignored.
// The pickup state is subscribable (subscribeMIDIPickup): the MIDI Controller picture shows
// where each knob still has to go (midiPickupView.ts).

import { useMediaStore } from '../../stores/mediaStore';
import { useTimelineStore } from '../../stores/timeline';
import {
  createMIDIParameterBindingId,
  formatMIDIParameterMessageBinding,
  type MIDIParameterBinding,
  type MIDIParameterTarget,
} from '../../types/midi';
import { registerMIDILiveEditorScope } from './midiLiveValues';
import { resolveParameterRange } from './midiParameterUtils';
import { isSlotLayerMIDIBinding } from './midiSlotLayerTargets';

/** Share of the parameter range within which a knob picks the value up. */
const PICKUP_TOLERANCE = 0.04;

export function getFocusedSlotCompositionId(): string | null {
  return useMediaStore.getState().focusedSlotCompositionId ?? null;
}

/** The composition the editor timeline shows. */
export function getEditorCompositionId(): string | null {
  return useMediaStore.getState().activeCompositionId ?? null;
}

// A slot knob's live values apply to editor clips while the editor shows its composition.
registerMIDILiveEditorScope(getEditorCompositionId);

/**
 * Whether a binding's clip is the one in the editor timeline: always for an unscoped binding; a
 * slot knob only while the editor shows its composition (duplicated slots share clip ids, so a
 * same-id clip of another composition is never its target).
 */
export function isMIDIBindingInEditorTimeline(binding: Pick<MIDIParameterBinding, 'slotScope'>): boolean {
  return !binding.slotScope || binding.slotScope === getEditorCompositionId();
}

export function isMIDIParameterBindingInScope(
  binding: Pick<MIDIParameterBinding, 'slotScope'>,
  focusedCompositionId: string | null = getFocusedSlotCompositionId(),
): boolean {
  return !binding.slotScope || binding.slotScope === focusedCompositionId;
}

/** The slotted composition a clip belongs to (top level of its timeline), or null. */
export function findSlotCompositionOfClip(clipId: string): string | null {
  const { compositions, slotAssignments, activeCompositionId } = useMediaStore.getState();
  const slotted = (compositionId: string | null | undefined) =>
    compositionId != null && slotAssignments[compositionId] !== undefined;
  // The open editor composition first: its timeline store holds the newest clips.
  if (slotted(activeCompositionId) && useTimelineStore.getState().clips.some((clip) => clip.id === clipId)) {
    return activeCompositionId;
  }
  const owner = compositions.find((composition) =>
    slotted(composition.id) && composition.timelineData?.clips?.some((clip) => clip.id === clipId));
  return owner?.id ?? null;
}

/**
 * Scope of a binding learned now: the focused slot when the parameter belongs to its
 * composition, otherwise none (always fires). Slot Grid layer faders are never scoped.
 */
export function resolveLearnSlotScope(target: Pick<MIDIParameterTarget, 'clipId'>): string | undefined {
  if (isSlotLayerMIDIBinding(target)) return undefined;
  const focused = getFocusedSlotCompositionId();
  if (!focused) return undefined;
  return findSlotCompositionOfClip(target.clipId) === focused ? focused : undefined;
}

/** Slot that a binding can be scoped to (its own scope, or the slot owning its clip). */
export function resolveBindingSlotComposition(binding: Pick<MIDIParameterBinding, 'clipId' | 'slotScope'>): string | null {
  if (binding.slotScope) return binding.slotScope;
  if (isSlotLayerMIDIBinding(binding)) return null;
  return findSlotCompositionOfClip(binding.clipId);
}

/**
 * The binding of a parameter as the editor shows it: the slot knob of the composition the editor
 * shows (`compositionId`), else the unscoped binding.
 */
export function selectEditorParameterBinding(
  bindings: Readonly<Record<string, MIDIParameterBinding>>,
  target: Pick<MIDIParameterTarget, 'clipId' | 'property'>,
  compositionId: string | null,
): MIDIParameterBinding | null {
  return (compositionId ? bindings[createMIDIParameterBindingId(target, compositionId)] : undefined)
    ?? bindings[createMIDIParameterBindingId(target)]
    ?? null;
}

/** Knobs of a slot (Slot Clip tab): scoped to it, or unscoped on its clips; sorted by message. */
export function selectSlotKnobs(
  bindings: Record<string, MIDIParameterBinding>,
  compositionId: string,
  clipIds: ReadonlySet<string>,
): MIDIParameterBinding[] {
  return Object.values(bindings)
    .filter((binding) => binding.slotScope === compositionId || (!binding.slotScope && clipIds.has(binding.clipId)))
    .toSorted((a, b) => formatMIDIParameterMessageBinding(a.message).localeCompare(formatMIDIParameterMessageBinding(b.message)));
}

interface PickupState {
  slotScope: string | undefined;
  pickedUp: boolean;
  lastValue: number | null;
}

const pickupStates = new Map<string, PickupState>();
const pickupListeners = new Set<() => void>();
let unsubscribeFocus: (() => void) | null = null;

function notifyPickupListeners(): void {
  for (const listener of [...pickupListeners]) listener();
}

/**
 * Hears every change of the pickup state: a knob caught its value, a slot became focused (its
 * knobs have to pick up again), a binding was learned. Called synchronously, at most once per change.
 */
export function subscribeMIDIPickup(listener: () => void): () => void {
  ensureFocusSubscription();
  pickupListeners.add(listener);
  return () => {
    pickupListeners.delete(listener);
  };
}

/**
 * Focus changes reset the pickup of the newly focused slot. Subscribed on first use, not at
 * module load: the media store imports modules that import this one.
 */
function ensureFocusSubscription(): void {
  if (unsubscribeFocus) return;
  unsubscribeFocus = useMediaStore.subscribe(
    (state) => state.focusedSlotCompositionId,
    (focused) => resetMIDIPickup(focused ?? null),
  ) ?? null;
}

if (import.meta.hot) {
  import.meta.hot.dispose(() => unsubscribeFocus?.());
}

/**
 * Whether a CC value of a pickup binding may be applied. The knob takes over when its
 * value is near the current one or has crossed it since the last message.
 */
export function shouldApplyPickup(binding: MIDIParameterBinding, targetValue: number, currentValue: number): boolean {
  if (!binding.pickup || binding.message.type !== 'control-change') return true;
  ensureFocusSubscription();
  const state = pickupStates.get(binding.id) ?? { slotScope: binding.slotScope, pickedUp: false, lastValue: null };
  pickupStates.set(binding.id, state);
  if (state.pickedUp) return true;
  // The knob's own range (as the CC is mapped), so the tolerance is a share of its travel.
  const { min, max } = resolveParameterRange(binding);
  const tolerance = Math.max(Math.abs(max - min), Number.EPSILON) * PICKUP_TOLERANCE;
  const offset = targetValue - currentValue;
  const crossed = state.lastValue !== null && Math.sign(state.lastValue - currentValue) !== Math.sign(offset);
  state.lastValue = targetValue;
  if (Math.abs(offset) <= tolerance || crossed) {
    state.pickedUp = true;
    notifyPickupListeners();
    return true;
  }
  return false;
}

/** Bindings of a slot that becomes focused have to pick their values up again. */
export function resetMIDIPickup(slotScope?: string | null): void {
  let changed = false;
  if (slotScope === undefined) {
    changed = [...pickupStates.values()].some((state) => state.pickedUp);
    pickupStates.clear();
  } else {
    for (const [bindingId, state] of pickupStates) {
      if (state.slotScope !== (slotScope ?? undefined)) continue;
      changed ||= state.pickedUp;
      pickupStates.delete(bindingId);
    }
  }
  if (changed) notifyPickupListeners();
}

/** A binding just learned starts picked up: the knob is where it was moved. */
export function markMIDIPickedUp(binding: Pick<MIDIParameterBinding, 'id' | 'slotScope'>): void {
  ensureFocusSubscription();
  const changed = !pickupStates.get(binding.id)?.pickedUp;
  pickupStates.set(binding.id, { slotScope: binding.slotScope, pickedUp: true, lastValue: null });
  if (changed) notifyPickupListeners();
}

/** Whether a binding uses pickup at all: soft takeover applies to CC knobs and faders only. */
export function isMIDIPickupBinding(binding: Pick<MIDIParameterBinding, 'pickup' | 'message'>): boolean {
  return Boolean(binding.pickup) && binding.message.type === 'control-change';
}

/**
 * Whether a pickup binding still ignores its knob: it has not reached the parameter's value since
 * its slot became focused (or since the app started). Bindings without pickup are never pending.
 */
export function isMIDIPickupPending(binding: Pick<MIDIParameterBinding, 'id' | 'pickup' | 'message'>): boolean {
  return isMIDIPickupBinding(binding) && !pickupStates.get(binding.id)?.pickedUp;
}
