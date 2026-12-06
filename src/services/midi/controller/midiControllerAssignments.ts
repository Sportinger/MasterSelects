// Which mappings land on which controller control: every MIDI mapping (transport, marker, slot,
// parameter) is matched to the profile controls by channel and CC or note. One control can carry
// several targets; mappings no control sends end up in `unmatched`.

import type { MarkerMIDIAction, MIDIParameterMessageBinding, MIDITransportAction } from '../../../types/midi';
import {
  setMarkerMIDIBinding,
  removeParameterMIDIBinding,
  setSlotMIDIBinding,
  setTransportMIDIBinding,
} from '../midiBindingMutations';
import type { MIDIMappingSummaryEntry } from '../midiMappingSummary';
import { getMIDIMessageKey, type MIDIControllerControl } from './midiControllerProfiles';

export interface MIDIControlAssignment {
  entry: MIDIMappingSummaryEntry;
  /** Set when the mapping uses an alternate message of the control (MIDImix: "Solo"). */
  layer?: string;
}

export interface MIDIControllerAssignments {
  byControl: Map<string, MIDIControlAssignment[]>;
  unmatched: MIDIMappingSummaryEntry[];
}

/** The MIDI message a mapping listens to; transport, marker and slot mappings are notes. */
export function getMIDIMappingMessage(entry: MIDIMappingSummaryEntry): MIDIParameterMessageBinding {
  const binding = entry.binding;
  if ('type' in binding) return binding;
  return { type: 'note', channel: binding.channel, note: binding.note };
}

export function matchMIDIControllerAssignments(
  controls: readonly MIDIControllerControl[],
  entries: readonly MIDIMappingSummaryEntry[],
): MIDIControllerAssignments {
  const controlsByKey = new Map<string, Array<{ controlId: string; layer?: string }>>();
  const addKey = (message: MIDIParameterMessageBinding, controlId: string, layer?: string) => {
    const key = getMIDIMessageKey(message);
    const list = controlsByKey.get(key);
    if (list) list.push({ controlId, layer });
    else controlsByKey.set(key, [{ controlId, layer }]);
  };
  for (const control of controls) {
    if (control.message) addKey(control.message, control.id);
    for (const alternate of control.alternates ?? []) addKey(alternate.message, control.id, alternate.layer);
  }

  const byControl = new Map<string, MIDIControlAssignment[]>();
  const unmatched: MIDIMappingSummaryEntry[] = [];
  for (const entry of entries) {
    const targets = controlsByKey.get(getMIDIMessageKey(getMIDIMappingMessage(entry)));
    if (!targets || targets.length === 0) {
      unmatched.push(entry);
      continue;
    }
    for (const { controlId, layer } of targets) {
      const list = byControl.get(controlId) ?? [];
      list.push(layer ? { entry, layer } : { entry });
      byControl.set(controlId, list);
    }
  }

  // The control's own message first, alternate layers after it.
  for (const [controlId, list] of byControl) {
    byControl.set(controlId, list.toSorted((a, b) => Number(Boolean(a.layer)) - Number(Boolean(b.layer))));
  }
  return { byControl, unmatched };
}

/** Every message the mappings listen to (the generic profile shows a cell for each). */
export function collectMIDIMappingMessages(entries: readonly MIDIMappingSummaryEntry[]): MIDIParameterMessageBinding[] {
  return entries.map(getMIDIMappingMessage);
}

/** Remove one mapping, whatever its kind. */
export function clearMIDIMappingEntry(entry: MIDIMappingSummaryEntry): void {
  if (entry.scope === 'transport') {
    setTransportMIDIBinding(entry.action as MIDITransportAction, null);
  } else if (entry.scope === 'slot' && entry.slotIndex !== undefined) {
    setSlotMIDIBinding(entry.slotIndex, null);
  } else if (entry.scope === 'parameter' && entry.parameterBindingId) {
    removeParameterMIDIBinding(entry.parameterBindingId);
  } else if (entry.markerId) {
    setMarkerMIDIBinding(entry.markerId, entry.action as MarkerMIDIAction, null);
  }
}
