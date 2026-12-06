import { useMIDIStore } from '../../stores/midiStore';
import { useTimelineStore } from '../../stores/timeline';
import type {
  MarkerMIDIBinding,
  MarkerMIDIAction,
  MIDINoteBinding,
  MIDILearnNoteFilter,
  MIDIParameterMessageBinding,
  MIDIParameterBinding,
  MIDIParameterTarget,
  MIDITransportAction,
} from '../../types/midi';
import {
  createMIDIParameterBindingId,
  midiBindingsMatch,
  midiParameterMessagesMatch,
} from '../../types/midi';
import { cancelDampedMIDIParameterBinding } from './midiCommands';
import { rekeyMIDILiveValues } from './midiLiveValues';
import { markMIDIPickedUp, resolveLearnSlotScope } from './midiSlotScope';

interface ConflictOptions {
  transportAction?: MIDITransportAction;
  markerId?: string;
  markerAction?: MarkerMIDIAction;
  slotIndex?: number;
}

function updateMarkerBindings(markerId: string, bindings: MarkerMIDIBinding[]): void {
  useTimelineStore.getState().updateMarker(markerId, {
    midiBindings: bindings.length > 0 ? bindings : undefined,
  });
}

/** Parameter bindings on a note a transport, marker or slot binding takes could never fire: drop them. */
function removeParameterBindingsOnNote(binding: MIDINoteBinding): void {
  const midiStore = useMIDIStore.getState();
  const message: MIDIParameterMessageBinding = { type: 'note', channel: binding.channel, note: binding.note };

  Object.values(midiStore.parameterBindings).forEach((existingBinding) => {
    if (midiParameterMessagesMatch(existingBinding.message, message)) {
      cancelDampedMIDIParameterBinding(existingBinding.id);
      midiStore.removeParameterBinding(existingBinding.id);
    }
  });
}

/** Clear transport, slot and marker bindings on a note; they win over parameter bindings in the dispatcher. */
function removeConflictingMIDICommandBindings(
  binding: MIDINoteBinding,
  options?: ConflictOptions
): void {
  const midiStore = useMIDIStore.getState();
  const timelineStore = useTimelineStore.getState();

  const transportBindings = midiStore.transportBindings;
  (Object.keys(transportBindings) as MIDITransportAction[]).forEach((action) => {
    const existingBinding = transportBindings[action];
    const isSameTarget = options?.transportAction === action;
    if (existingBinding && !isSameTarget && midiBindingsMatch(existingBinding, binding)) {
      midiStore.setTransportBinding(action, null);
    }
  });

  Object.entries(midiStore.slotBindings).forEach(([slotKey, existingBinding]) => {
    const slotIndex = Number(slotKey);
    const isSameTarget = options?.slotIndex === slotIndex;
    if (existingBinding && !isSameTarget && midiBindingsMatch(existingBinding, binding)) {
      midiStore.setSlotBinding(slotIndex, null);
    }
  });

  timelineStore.markers.forEach((marker) => {
    if (!marker.midiBindings || marker.midiBindings.length === 0) {
      return;
    }

    const nextBindings = marker.midiBindings.filter((existingBinding) => {
      const isSameTarget =
        options?.markerId === marker.id && options?.markerAction === existingBinding.action;

      if (isSameTarget) {
        return true;
      }

      return !midiBindingsMatch(existingBinding, binding);
    });

    if (nextBindings.length !== marker.midiBindings.length) {
      updateMarkerBindings(marker.id, nextBindings);
    }
  });
}

/** A transport, marker or slot note takes the note from every other binding, parameters included. */
export function removeConflictingMIDIBinding(
  binding: MIDINoteBinding,
  options?: ConflictOptions
): void {
  removeConflictingMIDICommandBindings(binding, options);
  removeParameterBindingsOnNote(binding);
}

export function setTransportMIDIBinding(
  action: MIDITransportAction,
  binding: MIDINoteBinding | null
): void {
  const midiStore = useMIDIStore.getState();

  if (!binding) {
    midiStore.setTransportBinding(action, null);
    return;
  }

  removeConflictingMIDIBinding(binding, { transportAction: action });
  midiStore.setTransportBinding(action, binding);
}

export function setMarkerMIDIBinding(
  markerId: string,
  action: MarkerMIDIAction,
  binding: MIDINoteBinding | null
): void {
  const getMarker = () => useTimelineStore.getState().markers.find((candidate) => candidate.id === markerId);
  const marker = getMarker();
  if (!marker) {
    return;
  }

  if (!binding) {
    const nextBindings = (marker.midiBindings ?? []).filter((existingBinding) => existingBinding.action !== action);
    updateMarkerBindings(markerId, nextBindings);
    return;
  }

  removeConflictingMIDIBinding(binding, {
    markerId,
    markerAction: action,
  });

  const nextBindings = (getMarker()?.midiBindings ?? []).filter(
    (existingBinding) => existingBinding.action !== action
  );
  nextBindings.push({
    ...binding,
    action,
  });
  updateMarkerBindings(markerId, nextBindings);
}

export function setSlotMIDIBinding(
  slotIndex: number,
  binding: MIDINoteBinding | null
): void {
  const midiStore = useMIDIStore.getState();

  if (!Number.isInteger(slotIndex) || slotIndex < 0) {
    return;
  }

  if (!binding) {
    midiStore.setSlotBinding(slotIndex, null);
    return;
  }

  removeConflictingMIDIBinding(binding, { slotIndex });
  midiStore.setSlotBinding(slotIndex, binding);
}

/** Learn a parameter's MIDI; with `noteFilter` only a note on that channel answers (Live Notes notes). */
export function startLearningParameterMIDIBinding(target: MIDIParameterTarget, noteFilter?: MIDILearnNoteFilter): void {
  useMIDIStore.getState().startLearning({
    kind: 'parameter',
    ...target,
    ...(noteFilter ? { noteFilter } : {}),
  });
}

/**
 * Settings for a mapping chosen from a menu (Properties "Live Notes"). They apply when the binding
 * gets a new message; choosing the message it already has keeps its range and Damp.
 */
export interface MIDIParameterBindingDefaults {
  min?: number;
  max?: number;
  damping?: boolean;
}

/**
 * The binding a learn or remove target means. A target with `slotScope` names it (null = the
 * unscoped one); without, the scope a learn would give it now (resolveLearnSlotScope). Bindings
 * saved before scoped ids (`parameter:<clipId>:<property>` with a slotScope) are found too.
 */
function resolveParameterBindingForTarget(target: MIDIParameterTarget): {
  slotScope: string | undefined;
  bindingId: string;
  existing: MIDIParameterBinding | undefined;
} {
  const slotScope = target.slotScope === undefined ? resolveLearnSlotScope(target) : target.slotScope ?? undefined;
  const bindingId = createMIDIParameterBindingId(target, slotScope);
  const bindings = useMIDIStore.getState().parameterBindings;
  const existing = bindings[bindingId] ?? Object.values(bindings).find((binding) =>
    binding.clipId === target.clipId && binding.property === target.property && binding.slotScope === slotScope);
  return { slotScope, bindingId, existing };
}

/** Remove one parameter binding by id (its damped value stops too). */
export function removeParameterMIDIBinding(bindingId: string): void {
  cancelDampedMIDIParameterBinding(bindingId);
  useMIDIStore.getState().removeParameterBinding(bindingId);
}

export function setParameterMIDIBinding(
  target: MIDIParameterTarget,
  message: MIDIParameterMessageBinding | null,
  defaults?: MIDIParameterBindingDefaults,
): void {
  const midiStore = useMIDIStore.getState();
  // A binding learned while a slot is focused belongs to that slot when the parameter is in its
  // composition (midiSlotScope); its id carries the scope, so each slot keeps its own knob even
  // where duplicated slot compositions share clip ids. A slot knob picks values up softly.
  const { slotScope, bindingId, existing: existingBinding } = resolveParameterBindingForTarget(target);

  if (!message) {
    if (existingBinding) removeParameterMIDIBinding(existingBinding.id);
    return;
  }

  // Other parameters on the same message keep their bindings: one message can drive several
  // parameters. A note still takes over from transport, marker and slot bindings, which would
  // otherwise shadow it.
  const pickup = existingBinding ? existingBinding.pickup : (slotScope && message.type === 'control-change' ? true : undefined);

  if (message.type === 'note') {
    removeConflictingMIDICommandBindings({
      channel: message.channel,
      note: message.note,
    });
  }

  const fresh = defaults && !midiParameterMessagesMatch(existingBinding?.message, message) ? defaults : undefined;
  const damping = fresh?.damping !== undefined ? fresh.damping : existingBinding?.damping;
  if (existingBinding?.damping && !damping) cancelDampedMIDIParameterBinding(existingBinding.id);

  const { slotScope: _targetScope, ...targetFields } = target;
  const binding: MIDIParameterBinding = {
    ...targetFields,
    id: bindingId,
    message,
    min: fresh?.min ?? existingBinding?.min ?? target.min,
    max: fresh?.max ?? existingBinding?.max ?? target.max,
    currentValue: target.currentValue ?? existingBinding?.currentValue,
    invert: existingBinding?.invert,
    damping,
    // Set for one signal (a quiet Live Notes level, say), so another signal starts at 1x again.
    sensitivity: midiParameterMessagesMatch(existingBinding?.message, message) ? existingBinding?.sensitivity : undefined,
    gate: message.type === 'note' ? existingBinding?.gate : undefined,
    // A new button binding toggles; a re-learned button keeps its mode (none = saved before modes).
    press: message.type !== 'note' ? undefined
      : existingBinding?.message.type === 'note' ? existingBinding.press : 'toggle',
    ...(slotScope ? { slotScope } : {}),
    ...(pickup ? { pickup } : {}),
  };
  if (existingBinding && existingBinding.id !== bindingId) {
    // An older id format: the binding moves to its scoped id.
    cancelDampedMIDIParameterBinding(existingBinding.id);
    midiStore.replaceParameterBinding(existingBinding.id, binding);
  } else {
    midiStore.setParameterBinding(binding);
  }
  markMIDIPickedUp(binding);
}

export function updateParameterMIDIBinding(
  bindingId: string,
  updates: Partial<Pick<MIDIParameterBinding, 'min' | 'max' | 'invert' | 'damping' | 'sensitivity' | 'gate' | 'press' | 'slotScope' | 'pickup'>>
): void {
  const midiStore = useMIDIStore.getState();
  const binding = midiStore.parameterBindings[bindingId];
  if (!binding) {
    return;
  }

  if (updates.damping === false) {
    cancelDampedMIDIParameterBinding(bindingId);
  }

  const next: MIDIParameterBinding = { ...binding, ...updates };
  if (!('slotScope' in updates)) {
    midiStore.setParameterBinding(next);
    return;
  }

  // Scope on or off ("S"): the id follows the scope. A binding already at the new id (the same
  // parameter's knob of that scope) is replaced; the live value moves with the binding.
  if (!next.slotScope) delete next.slotScope;
  next.id = createMIDIParameterBindingId(next, next.slotScope);
  if (next.id === bindingId) {
    midiStore.setParameterBinding(next);
    return;
  }
  cancelDampedMIDIParameterBinding(bindingId);
  cancelDampedMIDIParameterBinding(next.id);
  rekeyMIDILiveValues(bindingId, next.id, next.slotScope);
  midiStore.replaceParameterBinding(bindingId, next);
}

export function moveMarkerMIDIBinding(params: {
  fromMarkerId: string;
  toMarkerId: string;
  action: MarkerMIDIAction;
  binding: MIDINoteBinding;
}): void {
  const { fromMarkerId, toMarkerId, action, binding } = params;

  if (fromMarkerId === toMarkerId) {
    setMarkerMIDIBinding(toMarkerId, action, binding);
    return;
  }

  setMarkerMIDIBinding(fromMarkerId, action, null);
  setMarkerMIDIBinding(toMarkerId, action, binding);
}
