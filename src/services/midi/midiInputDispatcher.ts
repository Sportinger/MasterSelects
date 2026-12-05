// Single entry point for incoming MIDI messages: hardware inputs (Web MIDI,
// via useMIDIRuntime) and internal virtual devices (Live Notes) both land
// here, so MIDI learn and every mapping kind behave the same for both.

import { useTimelineStore } from '../../stores/timeline';
import { useMIDIStore } from '../../stores/midiStore';
import {
  getMIDINoteName,
  midiBindingsMatch,
  midiParameterMessagesMatch,
  type MIDINoteBinding,
} from '../../types/midi';
import {
  triggerMarkerMIDIBinding,
  triggerMIDIParameterBinding,
  triggerMIDITransportAction,
  triggerSlotMIDIAction,
} from './midiCommands';
import {
  moveMarkerMIDIBinding,
  setMarkerMIDIBinding,
  setParameterMIDIBinding,
  setSlotMIDIBinding,
  setTransportMIDIBinding,
} from './midiBindingMutations';
import {
  createMIDIMarkerMappingId,
  createMIDISlotMappingId,
  createMIDITransportMappingId,
} from './midiMappingSummary';

const MIDI_MAPPING_ACTIVE_HIGHLIGHT_MS = 450;

function markMappingActive(mappingId: string): void {
  const activatedAt = Date.now();
  useMIDIStore.getState().markMappingActive(mappingId, activatedAt);
  globalThis.setTimeout(() => {
    useMIDIStore.getState().clearActiveMapping(mappingId, activatedAt);
  }, MIDI_MAPPING_ACTIVE_HIGHLIGHT_MS);
}

function handleNoteOn(channel: number, note: number, velocity: number): void {
  const learnedBinding: MIDINoteBinding = { channel, note };
  useMIDIStore.getState().setLastMessage({
    channel,
    type: 'note-on',
    note,
    noteName: getMIDINoteName(note),
    velocity,
  });

  const midiStore = useMIDIStore.getState();
  const learnTarget = midiStore.learnTarget;
  if (learnTarget) {
    if (learnTarget.kind === 'transport') {
      setTransportMIDIBinding(learnTarget.action, learnedBinding);
    } else if (learnTarget.kind === 'marker') {
      if (learnTarget.sourceMarkerId && learnTarget.sourceMarkerId !== learnTarget.markerId) {
        moveMarkerMIDIBinding({
          fromMarkerId: learnTarget.sourceMarkerId,
          toMarkerId: learnTarget.markerId,
          action: learnTarget.action,
          binding: learnedBinding,
        });
      } else {
        setMarkerMIDIBinding(learnTarget.markerId, learnTarget.action, learnedBinding);
      }
    } else if (learnTarget.kind === 'slot') {
      setSlotMIDIBinding(learnTarget.slotIndex, learnedBinding);
    } else {
      setParameterMIDIBinding({
        clipId: learnTarget.clipId,
        property: learnTarget.property,
        properties: learnTarget.properties,
        label: learnTarget.label,
        min: learnTarget.min,
        max: learnTarget.max,
        currentValue: learnTarget.currentValue,
      }, { type: 'note', channel, note });
    }
    midiStore.cancelLearning();
    return;
  }

  const matchedTransportAction = (Object.entries(midiStore.transportBindings) as Array<[
    'playPause' | 'stop',
    MIDINoteBinding | null,
  ]>).find(([, binding]) => binding && midiBindingsMatch(binding, learnedBinding))?.[0];
  if (matchedTransportAction) {
    markMappingActive(createMIDITransportMappingId(matchedTransportAction, learnedBinding));
    void triggerMIDITransportAction(matchedTransportAction);
    return;
  }

  const markerMatch = useTimelineStore.getState().markers
    .flatMap((marker) => (marker.midiBindings ?? []).map((binding) => ({ marker, binding })))
    .find(({ binding }) => midiBindingsMatch(binding, learnedBinding));
  if (markerMatch) {
    markMappingActive(createMIDIMarkerMappingId(markerMatch.marker.id, markerMatch.binding.action, markerMatch.binding));
    void triggerMarkerMIDIBinding(markerMatch.binding);
    return;
  }

  const slotBindingEntry = Object.entries(midiStore.slotBindings)
    .find(([, binding]) => binding && midiBindingsMatch(binding, learnedBinding));
  if (slotBindingEntry) {
    markMappingActive(createMIDISlotMappingId(Number(slotBindingEntry[0]), slotBindingEntry[1]!));
    void triggerSlotMIDIAction(Number(slotBindingEntry[0]));
    return;
  }

  const parameterBinding = Object.values(midiStore.parameterBindings)
    .find((binding) => midiParameterMessagesMatch(binding.message, { type: 'note', channel, note }));
  if (parameterBinding) {
    markMappingActive(parameterBinding.id);
    void triggerMIDIParameterBinding(parameterBinding, velocity);
  }
}

function handleNoteOff(channel: number, note: number, velocity: number): void {
  useMIDIStore.getState().setLastMessage({
    channel,
    type: 'note-off',
    note,
    noteName: getMIDINoteName(note),
    velocity,
  });
  // Gate bindings follow the key: Note-Off sends the parameter back to its minimum.
  const parameterBinding = Object.values(useMIDIStore.getState().parameterBindings)
    .find((binding) => binding.gate && midiParameterMessagesMatch(binding.message, { type: 'note', channel, note }));
  if (parameterBinding) {
    markMappingActive(parameterBinding.id);
    void triggerMIDIParameterBinding(parameterBinding, 0);
  }
}

function handleControlChange(channel: number, control: number, value: number): void {
  const midiStore = useMIDIStore.getState();
  midiStore.setLastMessage({ channel, type: 'control-change', control, value });

  const learnTarget = midiStore.learnTarget;
  if (learnTarget?.kind === 'parameter') {
    setParameterMIDIBinding({
      clipId: learnTarget.clipId,
      property: learnTarget.property,
      properties: learnTarget.properties,
      label: learnTarget.label,
      min: learnTarget.min,
      max: learnTarget.max,
      currentValue: learnTarget.currentValue,
    }, { type: 'control-change', channel, control });
    midiStore.cancelLearning();
    return;
  }

  const parameterBinding = Object.values(midiStore.parameterBindings)
    .find((binding) => midiParameterMessagesMatch(binding.message, { type: 'control-change', channel, control }));
  if (parameterBinding) {
    markMappingActive(parameterBinding.id);
    void triggerMIDIParameterBinding(parameterBinding, value);
  }
}

/** Handle one raw MIDI message (status, data1, data2). Unknown types are ignored. */
export function dispatchMIDIInputMessage(data: ArrayLike<number>): void {
  const status = data[0] ?? 0;
  const data1 = data[1] ?? 0;
  const data2 = data[2] ?? 0;
  const messageType = status & 0xf0;
  const channel = (status & 0x0f) + 1;

  if (messageType === 0x90 && data2 > 0) {
    handleNoteOn(channel, data1, data2);
  } else if (messageType === 0x80 || (messageType === 0x90 && data2 === 0)) {
    handleNoteOff(channel, data1, data2);
  } else if (messageType === 0xb0) {
    handleControlChange(channel, data1, data2);
  }
}
