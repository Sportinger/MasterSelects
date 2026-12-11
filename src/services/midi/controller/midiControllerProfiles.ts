// Device profiles for the MIDI Controller panel: where each knob, fader and button sits on the
// device (normalised to the device outline, 0..1 on both axes) and which MIDI message it sends.
//
// The Akai MIDImix positions were measured on a rectified photo of the device whose image bounds
// equal the device outline (2490 x 2086 px). Its factory map (channel 1) matches Ardour's
// "AKAI_MIDIMix_Normal_Mode" / "EQ_Mode" binding maps and published MIDImix code: knobs CC 16-31 and
// 46-61 in groups of four per strip (three knobs + the fader), master CC 62, MUTE notes 1, 4, 7 …,
// SOLO layer of the MUTE row 2, 5, 8 …, REC ARM 3, 6, 9 …, BANK LEFT 25, BANK RIGHT 26, SOLO 27.
// A unit with a custom preset is corrected in the panel's Calibrate mode, not here.

import {
  getMIDINoteName,
  midiParameterMessagesMatch,
  type MIDIDeviceInfo,
  type MIDIParameterMessageBinding,
} from '../../../types/midi';
import { t, msg } from '../../../i18n';

export type MIDIControllerControlKind = 'knob' | 'fader' | 'button';

/** A second message a control sends in another device mode (MIDImix: MUTE row while SOLO is held). */
export interface MIDIControllerAlternateMessage {
  layer: string;
  message: MIDIParameterMessageBinding;
}

export interface MIDIControllerControl {
  id: string;
  kind: MIDIControllerControlKind;
  /** Full name, e.g. "Strip 1 · Knob 1". */
  name: string;
  /** Short code for tight places and the assignment plan, e.g. "K1.1". */
  code: string;
  /** Null for a control without its own message (MIDImix SEND ALL). */
  message: MIDIParameterMessageBinding | null;
  alternates?: MIDIControllerAlternateMessage[];
  /** Centre, normalised to the device outline. */
  x: number;
  y: number;
  /** Size, normalised: width as a fraction of the device width, height of the device height. */
  w: number;
  h: number;
  /** Faders: cap centre at value 127 and at value 0 (normalised y). */
  travel?: { top: number; bottom: number };
  /** Button with an LED the host can light with a Note On. */
  /** The button has a light, and its colour on the device. */
  led?: MIDIControllerLedColor;
  strip?: number;
  /** Printed caption on the device (vector drawing). */
  caption?: string;
  /**
   * Where its assignment label goes, normalised: x is the centre, y the top edge; width is how
   * wide it may be and room how far down it may grow (both as shares of the device outline).
   */
  label: { x: number; y: number; width: number; room: number };
  hint?: string;
}

export type MIDIControllerLedColor = 'yellow' | 'red';

export interface MIDIControllerProfile {
  id: string;
  name: string;
  /** Device outline aspect ratio, width / height. */
  aspect: number;
  /** Generic profiles show their controls in a grid instead of a device picture. */
  layout: 'device' | 'grid';
  controls: MIDIControllerControl[];
  /** How to get every knob and fader position at once (shown while some are unknown). */
  syncHint?: string;
}

export const MIDIMIX_PROFILE_ID = 'akai-midimix';
export const GENERIC_PROFILE_ID = 'generic';

const PHOTO_WIDTH = 2490;
const PHOTO_HEIGHT = 2086;
const nx = (px: number) => px / PHOTO_WIDTH;
const ny = (px: number) => px / PHOTO_HEIGHT;

const cc = (control: number): MIDIParameterMessageBinding => ({ type: 'control-change', channel: 1, control });
const note = (value: number): MIDIParameterMessageBinding => ({ type: 'note', channel: 1, note: value });

// Measured centres in photo pixels (the photo is a hair off level: the right side sits ~10 px higher).
const STRIP_X = [193, 458, 723, 986, 1247, 1508, 1770, 2033];
const KNOB_ROWS: Array<Array<[number, number]>> = [
  [[192, 282], [455, 281], [720, 287], [983, 282], [1241, 282], [1503, 278], [1767, 278], [2030, 276]],
  [[194, 620], [459, 620], [719, 623], [986, 618], [1245, 623], [1503, 617], [1766, 612], [2027, 611]],
  [[195, 957], [462, 954], [726, 956], [986, 954], [1245, 950], [1506, 950], [1767, 948], [2033, 945]],
];
const MUTE_Y = [1239, 1238, 1237, 1235, 1232, 1231, 1229, 1229];
const REC_Y = [1410, 1408, 1406, 1404, 1402, 1401, 1399, 1397];
const SIDE_X = 2295;
const FADER_TOP_Y = 1622;
const FADER_BOTTOM_Y = 1910;
const KNOB_CC = [16, 20, 24, 28, 46, 50, 54, 58];

const KNOB_SIZE = { w: nx(176), h: ny(176) };
const BUTTON_SIZE = { w: nx(112), h: ny(58) };
const FADER_SIZE = { w: nx(200), h: ny(530) };
const STRIP_LABEL_WIDTH = nx(262);
// Labels start just under their control and may grow down to the next row (photo pixels).
const KNOB_LABEL_TOP = 92;
const KNOB_LABEL_ROOM = 156;
const BUTTON_LABEL_TOP = 34;
const MUTE_LABEL_ROOM = 106;
// REC ARM labels may reach into the empty top of the fader faceplate.
const REC_LABEL_ROOM = 150;
const SIDE_LABEL_ROOM = 150;
const FADER_LABEL_TOP = 30;
const FADER_LABEL_ROOM = 140;

function labelBox(x: number, top: number, width: number, room: number) {
  return { x: nx(x), y: ny(top), width, room: room / PHOTO_HEIGHT };
}

function createMIDImixControls(): MIDIControllerControl[] {
  const controls: MIDIControllerControl[] = [];

  KNOB_ROWS.forEach((row, rowIndex) => {
    row.forEach(([x, y], stripIndex) => {
      const strip = stripIndex + 1;
      controls.push({
        id: `knob-${strip}-${rowIndex + 1}`,
        kind: 'knob',
        name: t('Strip {strip} · Knob {knob}', { strip, knob: rowIndex + 1 }),
        code: `K${strip}.${rowIndex + 1}`,
        message: cc(KNOB_CC[stripIndex] + rowIndex),
        x: nx(x),
        y: ny(y),
        ...KNOB_SIZE,
        strip,
        label: labelBox(x, y + KNOB_LABEL_TOP, STRIP_LABEL_WIDTH, KNOB_LABEL_ROOM),
      });
    });
  });

  // MUTE row first, then REC ARM: the order Calibrate mode walks through them.
  const muteButtons: MIDIControllerControl[] = [];
  const recButtons: MIDIControllerControl[] = [];
  STRIP_X.forEach((x, stripIndex) => {
    const strip = stripIndex + 1;
    const muteNote = stripIndex * 3 + 1;
    muteButtons.push({
      id: `mute-${strip}`,
      kind: 'button',
      name: t('Strip {strip} · Mute', { strip }),
      code: `M${strip}`,
      message: note(muteNote),
      alternates: [{ layer: t('Solo'), message: note(muteNote + 1) }],
      x: nx(x),
      y: ny(MUTE_Y[stripIndex]),
      ...BUTTON_SIZE,
      led: 'yellow',
      strip,
      label: labelBox(x, MUTE_Y[stripIndex] + BUTTON_LABEL_TOP, STRIP_LABEL_WIDTH, MUTE_LABEL_ROOM),
      hint: t('Hold SOLO and press this button to send its Solo note.'),
    });
    recButtons.push({
      id: `rec-${strip}`,
      kind: 'button',
      name: t('Strip {strip} · Rec Arm', { strip }),
      code: `R${strip}`,
      message: note(muteNote + 2),
      x: nx(x),
      y: ny(REC_Y[stripIndex]),
      ...BUTTON_SIZE,
      led: 'red',
      strip,
      label: labelBox(x, REC_Y[stripIndex] + BUTTON_LABEL_TOP, STRIP_LABEL_WIDTH, REC_LABEL_ROOM),
    });
  });
  controls.push(...muteButtons, ...recButtons);

  // Fader faceplates sit ~10 px higher on the right, like the rest of the photo.
  [...STRIP_X, SIDE_X].forEach((x, index) => {
    const isMaster = index === STRIP_X.length;
    const tilt = Math.round(index * 1.3);
    const strip = index + 1;
    controls.push({
      id: isMaster ? 'fader-master' : `fader-${strip}`,
      kind: 'fader',
      name: isMaster ? t('Master fader') : t('Strip {strip} · Fader', { strip }),
      code: isMaster ? 'MST' : `F${strip}`,
      message: cc(isMaster ? 62 : KNOB_CC[index] + 3),
      x: nx(x),
      y: ny((FADER_TOP_Y + FADER_BOTTOM_Y) / 2 - tilt),
      ...FADER_SIZE,
      travel: { top: ny(FADER_TOP_Y - tilt), bottom: ny(FADER_BOTTOM_Y - tilt) },
      strip: isMaster ? undefined : strip,
      label: labelBox(x, FADER_BOTTOM_Y + FADER_LABEL_TOP - tilt, nx(256), FADER_LABEL_ROOM),
    });
  });

  const sideButton = (
    id: string,
    name: string,
    code: string,
    y: number,
    message: MIDIParameterMessageBinding | null,
    led: MIDIControllerLedColor | undefined,
    hint?: string,
    printed = true,
  ): MIDIControllerControl => ({
    id,
    kind: 'button',
    name: t(name),
    code,
    message,
    x: nx(SIDE_X),
    y: ny(y),
    ...BUTTON_SIZE,
    led,
    // Only SEND ALL and the BANK buttons keep their printed names; the space under the other
    // controls belongs to the assignment labels.
    caption: printed ? name.toUpperCase() : undefined,
    label: labelBox(SIDE_X, y + BUTTON_LABEL_TOP, STRIP_LABEL_WIDTH, SIDE_LABEL_ROOM),
    hint,
  });

  controls.push(
    sideButton('send-all', msg('Send All'), 'SND', 269, null, undefined, t('Sends the current value of every knob and fader; it has no message of its own.')),
    // MUTE lights yellow and REC ARM red (checked on a unit); the BANK colour is assumed.
    sideButton('bank-left', msg('Bank Left'), 'BKL', 608, note(25), 'yellow'),
    sideButton('bank-right', msg('Bank Right'), 'BKR', 945, note(26), 'yellow'),
    sideButton('solo', msg('Solo'), 'SOLO', 1228, note(27), undefined, t('Hold SOLO and press a MUTE button to send its Solo note.'), false),
  );

  return controls;
}

export const MIDIMIX_PROFILE: MIDIControllerProfile = {
  id: MIDIMIX_PROFILE_ID,
  name: 'Akai MIDImix',
  aspect: PHOTO_WIDTH / PHOTO_HEIGHT,
  layout: 'device',
  controls: createMIDImixControls(),
  // Akai MIDImix user guide: SEND ALL sends all current controller settings (knobs and faders).
  syncHint: t('Press SEND ALL on the MIDImix to read them all; mapped parameters jump to the hardware positions.'),
};

export const BUILT_IN_MIDI_CONTROLLER_PROFILES: readonly MIDIControllerProfile[] = [MIDIMIX_PROFILE];

const DEVICE_NAME_PATTERNS: Array<{ profileId: string; pattern: RegExp }> = [
  // ALSA: "MIDI Mix MIDI 1", Windows/macOS: "MIDI Mix".
  { profileId: MIDIMIX_PROFILE_ID, pattern: /\bmidi\s*mix\b/i },
];

/** The built-in profile for a device name, or the generic profile id. */
export function findMIDIControllerProfileId(deviceName: string | null | undefined): string {
  if (!deviceName) return GENERIC_PROFILE_ID;
  return DEVICE_NAME_PATTERNS.find(({ pattern }) => pattern.test(deviceName))?.profileId ?? GENERIC_PROFILE_ID;
}

export function getBuiltInMIDIControllerProfile(profileId: string): MIDIControllerProfile | null {
  return BUILT_IN_MIDI_CONTROLLER_PROFILES.find((profile) => profile.id === profileId) ?? null;
}

/** Stable key of a message: `cc:<channel>:<control>` or `note:<channel>:<note>`. */
export function getMIDIMessageKey(message: MIDIParameterMessageBinding): string {
  return message.type === 'note'
    ? `note:${message.channel}:${message.note}`
    : `cc:${message.channel}:${message.control}`;
}

export function formatMIDIControlMessage(message: MIDIParameterMessageBinding | null): string {
  if (!message) return t('No message');
  const channel = message.channel === 1 ? '' : ` · ${t('Ch {channel}', { channel: message.channel })}`;
  return message.type === 'note'
    ? `${t('Note {number} ({name})', { number: message.note, name: getMIDINoteName(message.note) })}${channel}`
    : `CC ${message.control}${channel}`;
}

function getMessageNumber(message: MIDIParameterMessageBinding): number {
  return message.type === 'note' ? message.note : message.control;
}

function compareMessages(a: MIDIParameterMessageBinding, b: MIDIParameterMessageBinding): number {
  if (a.type !== b.type) return a.type === 'control-change' ? -1 : 1;
  if (a.channel !== b.channel) return a.channel - b.channel;
  return getMessageNumber(a) - getMessageNumber(b);
}

/**
 * The fallback for unknown controllers: one grid cell per message that arrived or is bound,
 * CCs first (as knobs), then notes (as buttons).
 */
export function createGenericMIDIControllerProfile(messages: readonly MIDIParameterMessageBinding[]): MIDIControllerProfile {
  const unique = new Map<string, MIDIParameterMessageBinding>();
  for (const message of messages) unique.set(getMIDIMessageKey(message), message);
  const sorted = [...unique.values()].toSorted(compareMessages);
  return {
    id: GENERIC_PROFILE_ID,
    name: t('Generic controller'),
    aspect: 1,
    layout: 'grid',
    controls: sorted.map((message) => {
      const key = getMIDIMessageKey(message);
      const isNote = message.type === 'note';
      return {
        id: key,
        kind: isNote ? 'button' : 'knob',
        name: formatMIDIControlMessage(message),
        code: isNote ? `N${message.note}` : `CC${message.control}`,
        message,
        x: 0,
        y: 0,
        w: 0,
        h: 0,
        label: { x: 0, y: 0, width: 0, room: 0 },
      } satisfies MIDIControllerControl;
    }),
  };
}

export type MIDIControllerCalibration = Record<string, MIDIParameterMessageBinding>;

/**
 * The profile with calibrated messages applied. A control touched in Calibrate mode sends what the
 * unit really sends; its factory alternates (MIDImix Solo layer) no longer apply then.
 */
export function applyMIDIControllerCalibration(
  profile: MIDIControllerProfile,
  calibration: MIDIControllerCalibration | undefined,
): MIDIControllerProfile {
  if (!calibration || Object.keys(calibration).length === 0) return profile;
  return {
    ...profile,
    controls: profile.controls.map((control) => {
      const message = calibration[control.id];
      if (!message || (control.message && midiParameterMessagesMatch(control.message, message))) return control;
      return { ...control, message, alternates: undefined };
    }),
  };
}

/** Controls in the order Calibrate mode walks through them (skips controls without a message). */
export function getMIDIControllerCalibrationOrder(profile: MIDIControllerProfile): MIDIControllerControl[] {
  const factory = getBuiltInMIDIControllerProfile(profile.id) ?? profile;
  const calibratable = new Set(factory.controls.filter((control) => control.message).map((control) => control.id));
  return profile.controls.filter((control) => calibratable.has(control.id));
}

/**
 * The device the controller picture shows: the chosen one, else the first connected hardware
 * device with a built-in profile, else any hardware device, else the one shown last time.
 */
export function pickMIDIControllerDevice(
  devices: readonly MIDIDeviceInfo[],
  selectedName: string | null,
  lastName: string | null = null,
): string | null {
  if (selectedName) return selectedName;
  const hardware = devices.filter((device) => !device.virtual);
  const withProfile = hardware.find((device) => findMIDIControllerProfileId(device.name) !== GENERIC_PROFILE_ID);
  return withProfile?.name ?? hardware[0]?.name ?? lastName ?? devices[0]?.name ?? null;
}
