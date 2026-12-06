// Geometry for the MIDI Controller surface: the SVG view box, knob arcs and label fitting.

import type { MIDIControllerControl, MIDIControllerProfile } from '../../../services/midi/controller/midiControllerProfiles';

/** Literal colours (the assignment plan renders the SVG outside the document, without CSS variables). */
export const SURFACE_COLORS = {
  accent: '#4cc2ff',
  idle: '#8b93a1',
  led: '#ffae2b',
  /** Button lights as on the MIDImix: MUTE yellow, REC ARM red. */
  ledYellow: '#ffd23f',
  ledRed: '#ff4636',
  pressed: '#7fe0ff',
  labelBg: 'rgba(10, 11, 14, 0.8)',
  labelTitle: '#f3f5f9',
  labelDetail: '#a3acbb',
  slot: '#c792ff',
  /** Soft takeover: where a knob or fader still has to go. */
  pickup: '#ffb547',
} as const;

/** View box width; the height follows the device aspect ratio. */
export const MIDI_SURFACE_VIEW_WIDTH = 1000;

export const KNOB_SWEEP_DEGREES = 270;
const KNOB_START_DEGREES = -KNOB_SWEEP_DEGREES / 2;

export function getMIDISurfaceViewHeight(profile: MIDIControllerProfile): number {
  return MIDI_SURFACE_VIEW_WIDTH / profile.aspect;
}

export interface MIDISurfaceBox {
  cx: number;
  cy: number;
  w: number;
  h: number;
}

export function getMIDIControlBox(control: MIDIControllerControl, viewHeight: number): MIDISurfaceBox {
  return {
    cx: control.x * MIDI_SURFACE_VIEW_WIDTH,
    cy: control.y * viewHeight,
    w: control.w * MIDI_SURFACE_VIEW_WIDTH,
    h: control.h * viewHeight,
  };
}

/** Point on a circle; 0 degrees is straight up, positive is clockwise. */
export function polarPoint(cx: number, cy: number, radius: number, degrees: number): { x: number; y: number } {
  const radians = (degrees * Math.PI) / 180;
  return { x: cx + radius * Math.sin(radians), y: cy - radius * Math.cos(radians) };
}

export function getKnobAngle(value: number): number {
  return KNOB_START_DEGREES + KNOB_SWEEP_DEGREES * Math.max(0, Math.min(1, value / 127));
}

/** SVG path of the knob arc from the minimum position to `value` (0..127); empty for value 0. */
export function describeKnobArc(cx: number, cy: number, radius: number, value: number): string {
  const end = getKnobAngle(value);
  if (end - KNOB_START_DEGREES < 0.5) return '';
  const from = polarPoint(cx, cy, radius, KNOB_START_DEGREES);
  const to = polarPoint(cx, cy, radius, end);
  const largeArc = end - KNOB_START_DEGREES > 180 ? 1 : 0;
  return `M ${from.x.toFixed(2)} ${from.y.toFixed(2)} A ${radius} ${radius} 0 ${largeArc} 1 ${to.x.toFixed(2)} ${to.y.toFixed(2)}`;
}

/**
 * Arc along the knob's travel from one value (0..127) towards another, ending in an arrow head
 * at the target; null when the two are too close to draw.
 */
export function describeKnobTurn(
  cx: number,
  cy: number,
  radius: number,
  fromValue: number,
  toValue: number,
): { arc: string; head: string } | null {
  const from = getKnobAngle(fromValue);
  const to = getKnobAngle(toValue);
  const sweep = to - from;
  if (Math.abs(sweep) < 3) return null;
  const direction = Math.sign(sweep);
  // The head is about 12 view units long, at most the whole turn.
  const headDegrees = Math.min(Math.abs(sweep), (12 / radius) * (180 / Math.PI));
  const arcEnd = to - direction * headDegrees * 0.7;
  const start = polarPoint(cx, cy, radius, from);
  const end = polarPoint(cx, cy, radius, arcEnd);
  const largeArc = Math.abs(arcEnd - from) > 180 ? 1 : 0;
  const tip = polarPoint(cx, cy, radius, to);
  const outer = polarPoint(cx, cy, radius + 6.5, to - direction * headDegrees);
  const inner = polarPoint(cx, cy, radius - 6.5, to - direction * headDegrees);
  const point = (p: { x: number; y: number }) => `${p.x.toFixed(2)} ${p.y.toFixed(2)}`;
  return {
    arc: `M ${point(start)} A ${radius} ${radius} 0 ${largeArc} ${direction > 0 ? 1 : 0} ${point(end)}`,
    head: `${point(tip)} ${point(outer)} ${point(inner)}`,
  };
}

/** Fader cap centre (view units) for a value 0..127. */
export function getFaderCapY(control: MIDIControllerControl, viewHeight: number, value: number): number {
  const travel = control.travel ?? { top: control.y - control.h / 2, bottom: control.y + control.h / 2 };
  const t = Math.max(0, Math.min(1, value / 127));
  return (travel.bottom + (travel.top - travel.bottom) * t) * viewHeight;
}

/** Average glyph width of the label font, as a fraction of the font size. */
export const LABEL_CHAR_WIDTH = 0.56;
export const LABEL_LINE_HEIGHT = 1.18;

export interface MIDILabelLayout {
  fontSize: number;
  maxChars: number;
  maxLines: number;
}

/**
 * Font size and character budget of a control's label. The font never gets smaller on screen than
 * `minScreenPx` (up to `maxFont` view units); a narrow panel shows fewer, more abbreviated
 * characters instead.
 */
export function layoutMIDIControlLabel(
  control: MIDIControllerControl,
  pixelsPerUnit: number,
  viewHeight: number,
  options: { minScreenPx?: number; preferredFont?: number; maxFont?: number } = {},
): MIDILabelLayout {
  const minScreenPx = options.minScreenPx ?? 10;
  const preferredFont = options.preferredFont ?? 15;
  const maxFont = options.maxFont ?? 26;
  const needed = minScreenPx / Math.max(pixelsPerUnit, 0.01);
  const fontSize = Math.min(maxFont, Math.max(preferredFont, needed));
  const width = control.label.width * MIDI_SURFACE_VIEW_WIDTH;
  const maxChars = Math.max(3, Math.floor((width - 10) / (fontSize * LABEL_CHAR_WIDTH)));
  // Two lines where the gap under the control allows it, otherwise one.
  const room = control.label.room * viewHeight;
  const maxLines = Math.max(1, Math.min(2, Math.floor((room - 6) / (fontSize * LABEL_LINE_HEIGHT))));
  return { fontSize, maxChars, maxLines };
}
