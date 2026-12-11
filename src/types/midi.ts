import { t } from '../i18n';

export type MIDITransportAction = 'playPause' | 'stop';

export type MarkerMIDIAction = 'playFromMarker' | 'jumpToMarker' | 'jumpToMarkerAndStop';

export type MIDISlotAction = 'triggerSlot';

export type MIDIParameterMessageBinding =
  | {
      type: 'note';
      channel: number;
      note: number;
    }
  | {
      type: 'control-change';
      channel: number;
      control: number;
    };

export interface MIDIDeviceInfo {
  id: string;
  name: string;
  manufacturer: string;
  /** Internal device of the editor (e.g. a Live Notes analysis), not a Web MIDI input. */
  virtual?: boolean;
}

export interface MIDINoteBinding {
  channel: number;
  note: number;
}

export interface MarkerMIDIBinding extends MIDINoteBinding {
  action: MarkerMIDIAction;
}

export interface SlotMIDIBinding extends MIDINoteBinding {
  action: MIDISlotAction;
  slotIndex: number;
}

export interface MIDIParameterTarget {
  clipId: string;
  property: string;
  properties?: string[];
  label: string;
  min?: number;
  max?: number;
  currentValue?: number;
  /**
   * Learn/remove targets only: the slot scope of the binding meant (null = the unscoped one).
   * Missing = decided at learn time (midiSlotScope.resolveLearnSlotScope).
   */
  slotScope?: string | null;
}

/** What a button press does to a parameter bound to a note (services/midi/midiButtonPress.ts). */
export type MIDIButtonPressMode = 'toggle' | 'momentary' | 'set';

export interface MIDIParameterBinding extends MIDIParameterTarget {
  id: string;
  message: MIDIParameterMessageBinding;
  invert?: boolean;
  damping?: boolean;
  /** Gain on the incoming MIDI value before Invert and the range (midiSensitivity.ts). Missing = 1. */
  sensitivity?: number;
  /** Note bindings only: Note-Off sets the parameter back to its minimum (held key = on). Mirrors press 'momentary'. */
  gate?: boolean;
  /** Note bindings only: Toggle, Momentary or Set. Missing = Momentary with gate, else Set (saved before press modes). */
  press?: MIDIButtonPressMode;
  /**
   * Slot Grid knob setup: id of the slotted composition this binding belongs to. It fires only
   * while that slot is the focused slot (the most recently triggered one). Missing = always.
   */
  slotScope?: string;
  /**
   * Soft takeover (CC): when the binding becomes active, the knob takes over only once its value
   * reaches the parameter's current value, so switching slots never makes parameters jump.
   */
  pickup?: boolean;
}

/** Press mode of a note binding (null for CC bindings). Saved bindings without a mode keep their old behaviour. */
export function resolveMIDIButtonPressMode(binding: Pick<MIDIParameterBinding, 'message' | 'press' | 'gate'>): MIDIButtonPressMode | null {
  if (binding.message.type !== 'note') return null;
  if (binding.press === 'toggle' || binding.press === 'momentary' || binding.press === 'set') return binding.press;
  return binding.gate ? 'momentary' : 'set';
}

export interface MIDILastMessage {
  channel: number;
  type: 'note-on' | 'note-off' | 'control-change';
  note?: number;
  noteName?: string;
  velocity?: number;
  control?: number;
  value?: number;
}

export type MIDILearnTarget =
  | {
      kind: 'transport';
      action: MIDITransportAction;
    }
  | {
      kind: 'marker';
      markerId: string;
      markerLabel: string;
      action: MarkerMIDIAction;
      sourceMarkerId?: string;
    }
  | {
      kind: 'slot';
      slotIndex: number;
      slotLabel: string;
      compositionId?: string;
      compositionName?: string;
    }
  | ({
      kind: 'parameter';
      /**
       * Learn only a note on this channel (Live Notes "next played note"); every other message
       * keeps working as usual while the learn waits.
       */
      noteFilter?: MIDILearnNoteFilter;
    } & MIDIParameterTarget);

export interface MIDILearnNoteFilter {
  channel: number;
  /** The sender, for the waiting hint, e.g. "Live Notes 1". */
  sourceLabel: string;
}

/** Whether a learn waiting for `target` takes this message (a note filter takes only its notes). */
export function midiLearnTargetAccepts(
  target: MIDILearnTarget,
  message: { type: 'note' | 'control-change'; channel: number },
): boolean {
  if (target.kind !== 'parameter') return message.type === 'note';
  if (!target.noteFilter) return true;
  return message.type === 'note' && message.channel === target.noteFilter.channel;
}

export type MIDIParameterBindings = Record<string, MIDIParameterBinding>;

function isMIDIInteger(value: unknown, min: number, max: number): value is number {
  return typeof value === 'number' && Number.isInteger(value) && value >= min && value <= max;
}

export function isMIDIParameterMessageBinding(value: unknown): value is MIDIParameterMessageBinding {
  if (!value || typeof value !== 'object') return false;
  const message = value as Partial<Record<'type' | 'channel' | 'note' | 'control', unknown>>;
  if (!isMIDIInteger(message.channel, 1, 16)) return false;
  if (message.type === 'note') return isMIDIInteger(message.note, 0, 127);
  if (message.type === 'control-change') return isMIDIInteger(message.control, 0, 127);
  return false;
}

/** A parameter binding that can be matched and applied: id, target and a valid message. */
export function isValidMIDIParameterBinding(value: unknown): value is MIDIParameterBinding {
  if (!value || typeof value !== 'object') return false;
  const binding = value as Partial<MIDIParameterBinding>;
  return typeof binding.id === 'string' && binding.id.length > 0 &&
    typeof binding.clipId === 'string' && binding.clipId.length > 0 &&
    typeof binding.property === 'string' && binding.property.length > 0 &&
    isMIDIParameterMessageBinding(binding.message);
}

/**
 * Parameter bindings from a saved source (project, browser storage) without incomplete entries.
 * A fragment such as `{ currentValue }` would otherwise break every incoming MIDI message.
 */
export function sanitizeMIDIParameterBindings(value: unknown): MIDIParameterBindings {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return {};
  const result: MIDIParameterBindings = {};
  for (const [key, binding] of Object.entries(value as Record<string, unknown>)) {
    if (isValidMIDIParameterBinding(binding)) result[key] = binding;
  }
  return result;
}

/**
 * Id of a parameter binding: `parameter:<clipId>:<property>`, and for a Slot Grid knob
 * `parameter:<slotScope>/<clipId>:<property>`. Duplicated slot compositions keep their clip ids,
 * so the scope keeps one slot's knob from replacing the same parameter's knob of another slot.
 */
export function createMIDIParameterBindingId(
  target: Pick<MIDIParameterTarget, 'clipId' | 'property'>,
  slotScope?: string | null,
): string {
  return slotScope
    ? `parameter:${slotScope}/${target.clipId}:${target.property}`
    : `parameter:${target.clipId}:${target.property}`;
}

export function formatMIDIParameterMessageBinding(binding: MIDIParameterMessageBinding): string {
  if (binding.type === 'note') {
    return `Ch ${binding.channel} / ${getMIDINoteName(binding.note)} (${binding.note})`;
  }

  return `Ch ${binding.channel} / CC ${binding.control}`;
}

export function midiParameterMessagesMatch(
  a: MIDIParameterMessageBinding | null | undefined,
  b: MIDIParameterMessageBinding | null | undefined
): boolean {
  if (!a || !b || a.type !== b.type || a.channel !== b.channel) {
    return false;
  }

  if (a.type === 'note' && b.type === 'note') {
    return a.note === b.note;
  }

  if (a.type === 'control-change' && b.type === 'control-change') {
    return a.control === b.control;
  }

  return false;
}

export type MIDIPermissionState = PermissionState | 'unknown' | 'unsupported';

const NOTE_NAMES = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'] as const;

export function getMIDINoteName(note: number): string {
  if (!Number.isFinite(note)) {
    return 'Unknown';
  }

  const normalizedNote = Math.max(0, Math.min(127, Math.round(note)));
  const octave = Math.floor(normalizedNote / 12) - 1;
  const noteName = NOTE_NAMES[normalizedNote % 12];
  return `${noteName}${octave}`;
}

export function formatMIDINoteBinding(binding: MIDINoteBinding | null | undefined): string {
  if (!binding) {
    return t('Unbound');
  }

  return `Ch ${binding.channel} / ${getMIDINoteName(binding.note)} (${binding.note})`;
}

export function describeMIDILearnTarget(target: MIDILearnTarget | null): string | null {
  if (!target) {
    return null;
  }

  if (target.kind === 'transport') {
    return target.action === 'playPause'
      ? t('Waiting for a note for Play/Pause')
      : t('Waiting for a note for Stop');
  }

  if (target.kind === 'slot') {
    return target.compositionName
      ? t('Waiting for a note for {slot} ({composition}) -> Trigger Slot', { slot: target.slotLabel, composition: target.compositionName })
      : t('Waiting for a note for {slot} -> Trigger Slot', { slot: target.slotLabel });
  }

  if (target.kind === 'parameter') {
    return target.noteFilter
      ? t('Waiting for a note from {source} (Ch {channel}) for {target}: play a key', {
        source: target.noteFilter.sourceLabel,
        channel: target.noteFilter.channel,
        target: target.label,
      })
      : t('Waiting for MIDI for {target}', { target: target.label });
  }

  const marker = target.markerLabel || t('Marker');
  if (target.action === 'playFromMarker') {
    return t('Waiting for a note for "{marker}" -> Play From Marker', { marker });
  }

  if (target.action === 'jumpToMarkerAndStop') {
    return t('Waiting for a note for "{marker}" -> Jump To Marker And Stop', { marker });
  }

  return t('Waiting for a note for "{marker}" -> Jump To Marker', { marker });
}

export function describeMIDIPermissionState(state: MIDIPermissionState | null): string | null {
  switch (state) {
    case 'granted':
      return t('Browser MIDI permission granted.');
    case 'prompt':
      return t('Browser can ask for MIDI permission.');
    case 'denied':
      return t('Browser MIDI permission is blocked for this site.');
    case 'unsupported':
      return t('Web MIDI API is not supported in this browser.');
    case 'unknown':
      return t('Browser MIDI permission state is unavailable.');
    default:
      return null;
  }
}

export function getMIDIPermissionHelpText(state: MIDIPermissionState | null): string | null {
  switch (state) {
    case 'prompt':
      return t('Click Enable MIDI to trigger the browser permission prompt. Once access is granted, connected devices appear in the Devices list.');
    case 'denied':
      return t('No new dialog will appear while the browser keeps MIDI blocked for this site. Use the site info icon next to the address bar, open Site settings, and allow MIDI for localhost.');
    case 'granted':
      return t('Browser access is granted. If your controller is plugged in and powered on, it should appear below automatically.');
    case 'unknown':
      return t('This browser does not expose MIDI permission state. If no dialog appears, check the site permissions in the address bar and allow MIDI access.');
    default:
      return null;
  }
}

export function midiBindingsMatch(a: MIDINoteBinding, b: MIDINoteBinding): boolean {
  return a.channel === b.channel && a.note === b.note;
}
