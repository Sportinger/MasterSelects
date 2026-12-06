// Single entry point for incoming MIDI messages: hardware inputs (Web MIDI,
// via useMIDIRuntime) and internal virtual devices (Live Notes) both land
// here, so MIDI learn and every mapping kind behave the same for both.

import { useTimelineStore } from '../../stores/timeline';
import { useMIDIStore } from '../../stores/midiStore';
import {
  getMIDINoteName,
  isValidMIDIParameterBinding,
  midiBindingsMatch,
  midiLearnTargetAccepts,
  type MIDILastMessage,
  type MIDINoteBinding,
  type MIDIParameterBinding,
  type MIDIParameterMessageBinding,
} from '../../types/midi';
import { Logger } from '../logger';
import { recordMIDIInputMessage } from './midiInputMonitor';
import { markEditorInputActivity } from '../render/editorInputActivity';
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
import { getFocusedSlotCompositionId, isMIDIParameterBindingInScope } from './midiSlotScope';
import { resolveMIDIButtonPressMode, resolveMIDINoteOnValue } from './midiButtonPress';

const log = Logger.create('MIDI');
const MIDI_MAPPING_ACTIVE_HIGHLIGHT_MS = 450;
const MIDI_ERROR_REPORT_INTERVAL_MS = 5000;

interface ActiveMappingHighlight {
  activatedAt: number;
  lastSeen: number;
}

// A continuous control (Live Notes sends up to 50 values per second per CC) keeps its mapping
// lit with one store write when it starts and one when it goes quiet, not two per message.
const activeMappingHighlights = new Map<string, ActiveMappingHighlight>();

function markMappingActive(mappingId: string): void {
  const now = Date.now();
  const highlight = activeMappingHighlights.get(mappingId);
  if (highlight && useMIDIStore.getState().activeMappingIds[mappingId] === highlight.activatedAt) {
    highlight.lastSeen = now;
    return;
  }

  const entry: ActiveMappingHighlight = { activatedAt: now, lastSeen: now };
  activeMappingHighlights.set(mappingId, entry);
  useMIDIStore.getState().markMappingActive(mappingId, now);
  const expire = () => {
    if (activeMappingHighlights.get(mappingId) !== entry) return;
    const remaining = entry.lastSeen + MIDI_MAPPING_ACTIVE_HIGHLIGHT_MS - Date.now();
    if (remaining > 0) {
      globalThis.setTimeout(expire, remaining);
      return;
    }
    activeMappingHighlights.delete(mappingId);
    useMIDIStore.getState().clearActiveMapping(mappingId, entry.activatedAt);
  };
  globalThis.setTimeout(expire, MIDI_MAPPING_ACTIVE_HIGHLIGHT_MS);
}

const MIDI_LAST_CONTROL_MESSAGE_INTERVAL_MS = 100;
let pendingControlMessage: MIDILastMessage | null = null;
let controlMessageTimer: ReturnType<typeof setTimeout> | null = null;

function flushControlMessage(): void {
  const message = pendingControlMessage;
  pendingControlMessage = null;
  if (!message) {
    controlMessageTimer = null;
    return;
  }
  useMIDIStore.getState().setLastMessage(message);
  controlMessageTimer = globalThis.setTimeout(flushControlMessage, MIDI_LAST_CONTROL_MESSAGE_INTERVAL_MS);
}

/** A note shows at once; a CC still waiting for the readout is older and dropped. */
function setLastNoteMessage(message: MIDILastMessage): void {
  pendingControlMessage = null;
  useMIDIStore.getState().setLastMessage(message);
}

/**
 * The settings readout of the last CC: the first message shows at once, a stream at most ten
 * times per second (each store write is also a browser-storage write).
 */
function setLastControlMessage(message: MIDILastMessage): void {
  if (controlMessageTimer !== null) {
    pendingControlMessage = message;
    return;
  }
  useMIDIStore.getState().setLastMessage(message);
  controlMessageTimer = globalThis.setTimeout(flushControlMessage, MIDI_LAST_CONTROL_MESSAGE_INTERVAL_MS);
}

// Every parameter binding of a message fires (several effects can follow one CC, each with its own
// range, invert, damping and gate). Live Notes sends up to 50 values per second per CC, so the
// bindings are indexed by message once per bindings revision instead of scanned per message.
let indexedBindings: Record<string, MIDIParameterBinding> | null = null;
let bindingsByMessage = new Map<string, MIDIParameterBinding[]>();

function midiParameterMessageKey(message: MIDIParameterMessageBinding): string {
  return message.type === 'note'
    ? `note:${message.channel}:${message.note}`
    : `cc:${message.channel}:${message.control}`;
}

/** All parameter bindings for a message; incomplete saved bindings never match. */
function findParameterBindings(message: MIDIParameterMessageBinding): readonly MIDIParameterBinding[] {
  const parameterBindings = useMIDIStore.getState().parameterBindings;
  if (parameterBindings !== indexedBindings) {
    const index = new Map<string, MIDIParameterBinding[]>();
    for (const binding of Object.values(parameterBindings)) {
      if (!isValidMIDIParameterBinding(binding)) continue;
      const key = midiParameterMessageKey(binding.message);
      const list = index.get(key);
      if (list) list.push(binding);
      else index.set(key, [binding]);
    }
    indexedBindings = parameterBindings;
    bindingsByMessage = index;
  }
  return bindingsByMessage.get(midiParameterMessageKey(message)) ?? [];
}

function triggerParameterBindings(
  bindings: readonly MIDIParameterBinding[],
  value: number | ((binding: MIDIParameterBinding) => number),
): void {
  // Knobs of other Slot Grid slots than the focused one stay silent (midiSlotScope).
  const focused = getFocusedSlotCompositionId();
  for (const binding of bindings) {
    if (!isMIDIParameterBindingInScope(binding, focused)) continue;
    markMappingActive(binding.id);
    void triggerMIDIParameterBinding(binding, typeof value === 'function' ? value(binding) : value);
  }
}

let lastErrorReportAt = Number.NEGATIVE_INFINITY;
let suppressedErrors = 0;

function reportDispatchError(error: unknown, data: ArrayLike<number>): void {
  const now = Date.now();
  if (now - lastErrorReportAt < MIDI_ERROR_REPORT_INTERVAL_MS) {
    suppressedErrors += 1;
    return;
  }
  log.warn('A MIDI message could not be handled', {
    message: Array.from(data).slice(0, 3),
    error: error instanceof Error ? error.message : String(error),
    ...(suppressedErrors > 0 ? { suppressedSinceLastReport: suppressedErrors } : {}),
  });
  lastErrorReportAt = now;
  suppressedErrors = 0;
}

function handleNoteOn(channel: number, note: number, velocity: number): void {
  const learnedBinding: MIDINoteBinding = { channel, note };
  setLastNoteMessage({
    channel,
    type: 'note-on',
    note,
    noteName: getMIDINoteName(note),
    velocity,
  });

  const midiStore = useMIDIStore.getState();
  const learnTarget = midiStore.learnTarget;
  // A learn with a note filter (Live Notes "next played note") lets other channels play on.
  if (learnTarget && midiLearnTargetAccepts(learnTarget, { type: 'note', channel })) {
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
        slotScope: learnTarget.slotScope,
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

  // Toggle buttons flip between Min and Max; the other press modes use the velocity (midiButtonPress).
  triggerParameterBindings(findParameterBindings({ type: 'note', channel, note }), (binding) => resolveMIDINoteOnValue(binding, velocity));
}

function handleNoteOff(channel: number, note: number, velocity: number): void {
  setLastNoteMessage({
    channel,
    type: 'note-off',
    note,
    noteName: getMIDINoteName(note),
    velocity,
  });
  // Gate bindings follow the key: Note-Off sends the parameter back to its minimum.
  const gateBindings = findParameterBindings({ type: 'note', channel, note })
    .filter((binding) => resolveMIDIButtonPressMode(binding) === 'momentary');
  if (gateBindings.length > 0) triggerParameterBindings(gateBindings, 0);
}

function handleControlChange(channel: number, control: number, value: number): void {
  const midiStore = useMIDIStore.getState();
  setLastControlMessage({ channel, type: 'control-change', control, value });

  const learnTarget = midiStore.learnTarget;
  if (learnTarget?.kind === 'parameter' && midiLearnTargetAccepts(learnTarget, { type: 'control-change', channel })) {
    setParameterMIDIBinding({
      clipId: learnTarget.clipId,
      property: learnTarget.property,
      properties: learnTarget.properties,
      label: learnTarget.label,
      min: learnTarget.min,
      max: learnTarget.max,
      currentValue: learnTarget.currentValue,
      slotScope: learnTarget.slotScope,
    }, { type: 'control-change', channel, control });
    midiStore.cancelLearning();
    return;
  }

  triggerParameterBindings(findParameterBindings({ type: 'control-change', channel, control }), value);
}

/**
 * Handle one raw MIDI message (status, data1, data2); `sourceId` is the Web MIDI input it came from
 * (displays such as the MIDI Controller panel filter by it). Unknown types are ignored. A failure is
 * logged (rate-limited) and never thrown into the sender: a Web MIDI input or the Live Notes frame
 * loop keeps running.
 */
export function dispatchMIDIInputMessage(data: ArrayLike<number>, sourceId?: string): void {
  try {
    markEditorInputActivity();
    recordMIDIInputMessage(data, sourceId);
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
  } catch (error) {
    reportDispatchError(error, data);
  }
}
