import { useMIDIStore } from '../../stores/midiStore';
import { useTimelineStore } from '../../stores/timeline';
import type {
  MarkerMIDIBinding,
  MarkerMIDIAction,
  MIDINoteBinding,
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

export function startLearningParameterMIDIBinding(target: MIDIParameterTarget): void {
  useMIDIStore.getState().startLearning({
    kind: 'parameter',
    ...target,
  });
}

export function setParameterMIDIBinding(
  target: MIDIParameterTarget,
  message: MIDIParameterMessageBinding | null
): void {
  const midiStore = useMIDIStore.getState();
  const bindingId = createMIDIParameterBindingId(target);
  const existingBinding = midiStore.parameterBindings[bindingId];

  if (!message) {
    cancelDampedMIDIParameterBinding(bindingId);
    midiStore.removeParameterBinding(bindingId);
    return;
  }

  // Other parameters on the same message keep their bindings: one message can drive several
  // parameters. A note still takes over from transport, marker and slot bindings, which would
  // otherwise shadow it.
  // A new binding learned while a slot is focused belongs to that slot when the parameter is
  // in its composition (midiSlotScope); a slot knob picks values up softly by default.
  const slotScope = existingBinding ? existingBinding.slotScope : resolveLearnSlotScope(target);
  const pickup = existingBinding ? existingBinding.pickup : (slotScope && message.type === 'control-change' ? true : undefined);

  if (message.type === 'note') {
    removeConflictingMIDICommandBindings({
      channel: message.channel,
      note: message.note,
    });
  }

  const binding: MIDIParameterBinding = {
    ...target,
    id: bindingId,
    message,
    min: existingBinding?.min ?? target.min,
    max: existingBinding?.max ?? target.max,
    currentValue: target.currentValue ?? existingBinding?.currentValue,
    invert: existingBinding?.invert,
    damping: existingBinding?.damping,
    gate: message.type === 'note' ? existingBinding?.gate : undefined,
    // A new button binding toggles; a re-learned button keeps its mode (none = saved before modes).
    press: message.type !== 'note' ? undefined
      : existingBinding?.message.type === 'note' ? existingBinding.press : 'toggle',
    ...(slotScope ? { slotScope } : {}),
    ...(pickup ? { pickup } : {}),
  };
  midiStore.setParameterBinding(binding);
  markMIDIPickedUp(binding);
}

export function updateParameterMIDIBinding(
  bindingId: string,
  updates: Partial<Pick<MIDIParameterBinding, 'min' | 'max' | 'invert' | 'damping' | 'gate' | 'press' | 'slotScope' | 'pickup'>>
): void {
  const midiStore = useMIDIStore.getState();
  const binding = midiStore.parameterBindings[bindingId];
  if (!binding) {
    return;
  }

  if (updates.damping === false) {
    cancelDampedMIDIParameterBinding(bindingId);
  }

  midiStore.setParameterBinding({
    ...binding,
    ...updates,
  });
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
