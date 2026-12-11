// What a button press does to a parameter bound to a note (docs/Features/MIDI-Controller-Panel.md,
// "Buttons: Toggle, Momentary, Set"):
// - toggle: each press flips between Min and Max (Note-Off does nothing). Default for new button
//   bindings, so a lit button means "on".
// - momentary: Max while the key is held, Min on release (the older "gate" flag).
// - set: the note's velocity sets the value and it stays (the behaviour before press modes).
// "On" means the parameter sits in the upper half of its range (Invert counts), which is also what
// the controller's button lights show.

import { resolveMIDIButtonPressMode, type MIDIButtonPressMode, type MIDIParameterBinding } from '../../types/midi';
import { resolveParameterRange } from './midiParameterUtils';
import { resolveMIDIParameterCurrentValue } from './midiParameterValueResolvers';
import { isMIDIParameterBindingInScope } from './midiSlotScope';
import { t, tx } from '../../i18n';

export { resolveMIDIButtonPressMode };

export const MIDI_BUTTON_PRESS_MODES: ReadonlyArray<{ mode: MIDIButtonPressMode; label: string; title: string }> = [
  { mode: 'toggle', label: t('Toggle'), title: t('Each press switches between Min and Max; the button light shows the state') },
  { mode: 'momentary', label: t('Momentary'), title: t('Max while the button is held, Min when released') },
  { mode: 'set', label: tx('press mode', 'Set'), title: t('The press sets the value from its velocity and it stays') },
];

/** Binding fields for a press mode; `gate` mirrors Momentary so older builds keep working. */
export function midiButtonPressModeUpdates(mode: MIDIButtonPressMode): Pick<MIDIParameterBinding, 'press' | 'gate'> {
  return { press: mode, gate: mode === 'momentary' ? true : undefined };
}

/** Whether the parameter is "on": in the upper half of its range, Invert turning this round. */
export function isMIDIParameterBindingOn(binding: MIDIParameterBinding): boolean {
  if (!isMIDIParameterBindingInScope(binding)) return false;
  const { min, max } = resolveParameterRange(binding);
  if (!Number.isFinite(min) || !Number.isFinite(max) || max === min) return false;
  const value = resolveMIDIParameterCurrentValue(binding, min);
  let share = (value - min) / (max - min);
  if (binding.invert) share = 1 - share;
  return share >= 0.5;
}

/** The MIDI value a Note-On sends to this binding: Toggle flips on/off, the others use the velocity. */
export function resolveMIDINoteOnValue(binding: MIDIParameterBinding, velocity: number): number {
  if (resolveMIDIButtonPressMode(binding) !== 'toggle') return velocity;
  // MIDI 127 is "on" with or without Invert (Invert maps 127 to Min and also reads Min as on).
  return isMIDIParameterBindingOn(binding) ? 0 : 127;
}
