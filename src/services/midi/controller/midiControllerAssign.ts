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
import { getMIDIMessageKey } from './midiControllerProfiles';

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
  if (learnTarget.kind === 'parameter' || message.type === 'note') return null;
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

/** Properties "Assign to selected control": learn this parameter and answer with the selected control. */
export function assignParameterToSelectedMIDIControl(target: MIDIParameterTarget): boolean {
  const selected = useMIDIControllerStore.getState().selectedControl;
  if (!selected?.message) return false;
  useMIDIControllerStore.getState().setAssignTarget({
    controlId: selected.controlId,
    controlName: selected.controlName,
    message: selected.message,
  });
  startLearningParameterMIDIBinding(target);
  return true;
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
