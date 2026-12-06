// Sensitivity of a parameter MIDI binding: how strongly the incoming signal moves the parameter
// between its Min and Max (docs/Features/MIDI-Controller-Panel.md, "Sensitivity"). It is a gain on
// the MIDI value before Invert and the range: 2x reaches the far end at half the signal, 0.5x gets
// only half-way. Min and Max stay what they are.
//
// While a slider is dragged its value is a draft here, not a store write: every MIDI message uses
// it at once, and the project gets one change when the drag ends.

import { resolveMIDIButtonPressMode, type MIDIParameterBinding } from '../../types/midi';

export const MIDI_SENSITIVITY_MIN = 0.1;
export const MIDI_SENSITIVITY_MAX = 10;

type SensitivityBinding = Pick<MIDIParameterBinding, 'sensitivity'> & Partial<Pick<MIDIParameterBinding, 'id' | 'message' | 'press' | 'gate'>>;

const drafts = new Map<string, number>();

export function setMIDISensitivityDraft(bindingId: string, sensitivity: number | null): void {
  if (sensitivity === null) drafts.delete(bindingId);
  else drafts.set(bindingId, clampMIDISensitivity(sensitivity));
}

export function clampMIDISensitivity(value: number | undefined): number {
  if (typeof value !== 'number' || !Number.isFinite(value) || value <= 0) return 1;
  return Math.max(MIDI_SENSITIVITY_MIN, Math.min(MIDI_SENSITIVITY_MAX, value));
}

/** A toggle button only knows Min and Max, so a gain would keep it from reaching one of them. */
export function hasMIDISensitivity(binding: SensitivityBinding): boolean {
  return binding.message?.type !== 'note'
    || resolveMIDIButtonPressMode({ message: binding.message, press: binding.press, gate: binding.gate }) !== 'toggle';
}

/** The gain in effect now: a slider being dragged, else the saved value, else 1. */
export function resolveMIDISensitivity(binding: SensitivityBinding): number {
  if (!hasMIDISensitivity(binding)) return 1;
  return (binding.id !== undefined ? drafts.get(binding.id) : undefined) ?? clampMIDISensitivity(binding.sensitivity);
}

/** Slider travel -1..1 with 1x in the middle; equal steps multiply by the same factor. */
export function midiSensitivityToSlider(sensitivity: number): number {
  return Math.log10(clampMIDISensitivity(sensitivity));
}

export function midiSensitivityFromSlider(position: number): number {
  // The middle catches, so 1x is easy to hit.
  if (Math.abs(position) < 0.03) return 1;
  return clampMIDISensitivity(Number((10 ** position).toPrecision(2)));
}

export function formatMIDISensitivity(sensitivity: number): string {
  return `${Number(sensitivity.toPrecision(2))}×`;
}
