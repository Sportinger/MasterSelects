// Assign without touching the hardware. A control armed in the MIDI Controller panel answers the
// next MIDI learn (Properties "Learn MIDI", the Settings transport learn, marker and slot menus):
// the editor sends the control's own message through the normal input dispatcher, exactly as if
// the control had been touched, so every kind of learn binds the way it always does.

import { useMIDIStore } from '../../../stores/midiStore';
import { useMIDIControllerStore, type MIDIControllerAssignTarget } from '../../../stores/midiControllerStore';
import type { MIDILearnTarget, MIDIParameterMessageBinding, MIDIParameterTarget } from '../../../types/midi';
import { startLearningParameterMIDIBinding } from '../midiBindingMutations';
import { dispatchMIDIInputMessage } from '../midiInputDispatcher';
import { getMIDIInputMonitorValue, MIDI_SYNTHETIC_SOURCE_ID } from '../midiInputMonitor';
import { getMIDIMessageKey, type MIDIControllerControl } from './midiControllerProfiles';
import { t } from '../../../i18n';

/** Raw bytes that make the dispatcher learn `message` (a Note On or a CC with its last value). */
export function createMIDIAssignMessageBytes(message: MIDIParameterMessageBinding): number[] {
  const channelNibble = (message.channel - 1) & 0x0f;
  if (message.type === 'note') return [0x90 | channelNibble, message.note, 127];
  const lastValue = getMIDIInputMonitorValue(getMIDIMessageKey(message))?.value ?? 0;
  return [0xb0 | channelNibble, message.control, lastValue];
}

/** Why a learn target cannot take this message, or null when it can. */
export function getMIDIAssignIncompatibility(
  learnTarget: MIDILearnTarget,
  message: MIDIParameterMessageBinding,
  controlName: string,
): string | null {
  if (learnTarget.kind === 'parameter') {
    const filter = learnTarget.noteFilter;
    if (!filter || (message.type === 'note' && message.channel === filter.channel)) return null;
    return `${controlName} is not a note from ${filter.sourceLabel}.`;
  }
  if (message.type === 'note') return null;
  const what = learnTarget.kind === 'transport'
    ? (learnTarget.action === 'playPause' ? 'Play/Pause' : 'Stop')
    : learnTarget.kind === 'slot' ? 'a slot trigger' : 'a marker action';
  return `${controlName} sends a CC; ${what} needs a button (a note).`;
}

function deliver(target: MIDIControllerAssignTarget, learnTarget: MIDILearnTarget): void {
  const controller = useMIDIControllerStore.getState();
  const problem = getMIDIAssignIncompatibility(learnTarget, target.message, target.controlName);
  if (problem) {
    controller.setAssignTarget(null, problem);
    return;
  }
  controller.setAssignTarget(null);
  dispatchMIDIInputMessage(createMIDIAssignMessageBytes(target.message), MIDI_SYNTHETIC_SOURCE_ID);
}

/** Arm a control: the next MIDI learn binds to it. A learn already waiting binds at once. */
export function armMIDIControllerAssign(target: MIDIControllerAssignTarget): void {
  useMIDIControllerStore.getState().setAssignTarget(target);
  const learnTarget = useMIDIStore.getState().learnTarget;
  if (learnTarget) deliver(target, learnTarget);
}

export function cancelMIDIControllerAssign(): void {
  useMIDIControllerStore.getState().setAssignTarget(null);
}

/** Learn this parameter and answer with `control`'s message, as if the control had been touched. */
export function assignParameterToMIDIControl(target: MIDIParameterTarget, control: MIDIControllerAssignTarget): void {
  useMIDIControllerStore.getState().setAssignTarget(control);
  startLearningParameterMIDIBinding(target);
}

/** Properties "Assign to selected control": learn this parameter and answer with the selected control. */
export function assignParameterToSelectedMIDIControl(target: MIDIParameterTarget): boolean {
  const selected = useMIDIControllerStore.getState().selectedControl;
  if (!selected?.message) return false;
  assignParameterToMIDIControl(target, {
    controlId: selected.controlId,
    controlName: selected.controlName,
    message: selected.message,
  });
  return true;
}

export interface MIDIParameterAssignGroup {
  label: string;
  controls: MIDIControllerControl[];
}

/**
 * Knobs and faders (a slider takes a continuous control, never a button), knobs split into rows:
 * the MIDImix lists its knobs row by row, so a row ends where the strip number starts again.
 */
export function getMIDIParameterAssignGroups(controls: readonly MIDIControllerControl[]): MIDIParameterAssignGroup[] {
  const knobRows: MIDIControllerControl[][] = [];
  const faders: MIDIControllerControl[] = [];
  let lastStrip = Number.POSITIVE_INFINITY;
  for (const control of controls) {
    if (!control.message) continue;
    if (control.kind === 'fader') {
      faders.push(control);
    } else if (control.kind === 'knob') {
      const strip = control.strip ?? 0;
      if (knobRows.length === 0 || (control.strip !== undefined && strip <= lastStrip)) knobRows.push([]);
      knobRows[knobRows.length - 1].push(control);
      lastStrip = strip;
    }
  }
  const groups: MIDIParameterAssignGroup[] = knobRows.map((row, index) => ({
    label: knobRows.length > 1 ? t('Knobs row {number}', { number: index + 1 }) : t('Knobs'),
    controls: row,
  }));
  if (faders.length > 0) groups.push({ label: t('Faders'), controls: faders });
  return groups;
}

// One subscription across module reloads: a learn that starts while a control is armed is answered.
const SUBSCRIPTION_KEY = Symbol.for('masterselects.midiControllerAssign');
const globalRecord = globalThis as typeof globalThis & { [SUBSCRIPTION_KEY]?: () => void };
globalRecord[SUBSCRIPTION_KEY]?.();
globalRecord[SUBSCRIPTION_KEY] = useMIDIStore.subscribe(
  (state) => state.learnTarget,
  (learnTarget) => {
    const target = useMIDIControllerStore.getState().assignTarget;
    if (!learnTarget || !target) return;
    // Let the store finish the update that started the learn before answering it.
    queueMicrotask(() => {
      const current = useMIDIStore.getState().learnTarget;
      const armed = useMIDIControllerStore.getState().assignTarget;
      if (current && armed === target) deliver(target, current);
    });
  },
);
