import { describe, expect, it } from 'vitest';
import {
  applyMIDIControllerCalibration,
  createGenericMIDIControllerProfile,
  findMIDIControllerProfileId,
  formatMIDIControlMessage,
  GENERIC_PROFILE_ID,
  getBuiltInMIDIControllerProfile,
  getMIDIControllerCalibrationOrder,
  getMIDIMessageKey,
  MIDIMIX_PROFILE,
  MIDIMIX_PROFILE_ID,
} from '../../src/services/midi/controller/midiControllerProfiles';
import type { MIDIParameterMessageBinding } from '../../src/types/midi';

const control = (id: string) => MIDIMIX_PROFILE.controls.find((candidate) => candidate.id === id)!;
const cc = (value: number, channel = 1): MIDIParameterMessageBinding => ({ type: 'control-change', channel, control: value });
const note = (value: number, channel = 1): MIDIParameterMessageBinding => ({ type: 'note', channel, note: value });

describe('MIDI controller profiles', () => {
  it('detects the MIDImix by its device name and falls back to the generic profile', () => {
    expect(findMIDIControllerProfileId('MIDI Mix MIDI 1')).toBe(MIDIMIX_PROFILE_ID);
    expect(findMIDIControllerProfileId('MIDI Mix')).toBe(MIDIMIX_PROFILE_ID);
    expect(findMIDIControllerProfileId('Akai MIDImix')).toBe(MIDIMIX_PROFILE_ID);
    expect(findMIDIControllerProfileId('Launch Control XL')).toBe(GENERIC_PROFILE_ID);
    expect(findMIDIControllerProfileId('Live Notes 1')).toBe(GENERIC_PROFILE_ID);
    expect(findMIDIControllerProfileId(null)).toBe(GENERIC_PROFILE_ID);
    expect(getBuiltInMIDIControllerProfile(MIDIMIX_PROFILE_ID)).toBe(MIDIMIX_PROFILE);
    expect(getBuiltInMIDIControllerProfile(GENERIC_PROFILE_ID)).toBeNull();
  });

  it('has every MIDImix control with its factory message on channel 1', () => {
    const kinds = MIDIMIX_PROFILE.controls.reduce<Record<string, number>>((counts, entry) => {
      counts[entry.kind] = (counts[entry.kind] ?? 0) + 1;
      return counts;
    }, {});
    expect(kinds).toEqual({ knob: 24, fader: 9, button: 20 });

    expect(control('knob-1-1').message).toEqual(cc(16));
    expect(control('knob-1-2').message).toEqual(cc(17));
    expect(control('knob-1-3').message).toEqual(cc(18));
    expect(control('knob-4-1').message).toEqual(cc(28));
    expect(control('knob-5-1').message).toEqual(cc(46));
    expect(control('knob-8-3').message).toEqual(cc(60));
    expect([1, 2, 3, 4, 5, 6, 7, 8].map((strip) => (control(`fader-${strip}`).message as { control: number }).control))
      .toEqual([19, 23, 27, 31, 49, 53, 57, 61]);
    expect(control('fader-master').message).toEqual(cc(62));
    expect([1, 2, 3, 4, 5, 6, 7, 8].map((strip) => (control(`mute-${strip}`).message as { note: number }).note))
      .toEqual([1, 4, 7, 10, 13, 16, 19, 22]);
    expect([1, 2, 3, 4, 5, 6, 7, 8].map((strip) => (control(`rec-${strip}`).message as { note: number }).note))
      .toEqual([3, 6, 9, 12, 15, 18, 21, 24]);
    expect(control('mute-1').alternates).toEqual([{ layer: 'Solo', message: note(2) }]);
    expect(control('mute-8').alternates?.[0].message).toEqual(note(23));
    expect(control('bank-left').message).toEqual(note(25));
    expect(control('bank-right').message).toEqual(note(26));
    expect(control('solo').message).toEqual(note(27));
    expect(control('send-all').message).toBeNull();
    // Printed names only where they help: SEND ALL and the BANK buttons.
    expect(MIDIMIX_PROFILE.controls.filter((entry) => entry.caption).map((entry) => entry.id))
      .toEqual(['send-all', 'bank-left', 'bank-right']);
  });

  it('never gives two MIDImix controls the same message and keeps them on the device outline', () => {
    const keys = MIDIMIX_PROFILE.controls.flatMap((entry) => [
      ...(entry.message ? [getMIDIMessageKey(entry.message)] : []),
      ...(entry.alternates ?? []).map((alternate) => getMIDIMessageKey(alternate.message)),
    ]);
    expect(new Set(keys).size).toBe(keys.length);
    for (const entry of MIDIMIX_PROFILE.controls) {
      for (const value of [entry.x, entry.y, entry.label.x, entry.label.y]) {
        expect(value).toBeGreaterThan(0);
        expect(value).toBeLessThan(1);
      }
    }
    // Knob rows top to bottom, strips left to right.
    expect(control('knob-1-1').y).toBeLessThan(control('knob-1-2').y);
    expect(control('knob-1-2').y).toBeLessThan(control('knob-1-3').y);
    expect(control('knob-1-1').x).toBeLessThan(control('knob-2-1').x);
    expect(control('fader-1').travel!.top).toBeLessThan(control('fader-1').travel!.bottom);
  });

  it('applies calibrated messages and walks controls row by row in Calibrate mode', () => {
    const calibrated = applyMIDIControllerCalibration(MIDIMIX_PROFILE, { 'knob-1-1': cc(70, 2), 'mute-1': note(1) });
    expect(calibrated.controls.find((entry) => entry.id === 'knob-1-1')!.message).toEqual(cc(70, 2));
    // Same as factory: unchanged, alternates kept.
    expect(calibrated.controls.find((entry) => entry.id === 'mute-1')!.alternates).toHaveLength(1);
    expect(applyMIDIControllerCalibration(MIDIMIX_PROFILE, {})).toBe(MIDIMIX_PROFILE);

    const order = getMIDIControllerCalibrationOrder(MIDIMIX_PROFILE).map((entry) => entry.id);
    expect(order[0]).toBe('knob-1-1');
    expect(order[7]).toBe('knob-8-1');
    expect(order[8]).toBe('knob-1-2');
    expect(order.indexOf('mute-8')).toBeLessThan(order.indexOf('rec-1'));
    expect(order).not.toContain('send-all');
    expect(order).toHaveLength(52);
  });

  it('builds the generic grid from learned and bound messages, deduplicated, CCs first', () => {
    const profile = createGenericMIDIControllerProfile([note(36), cc(21), cc(7, 2), cc(21), note(36), cc(1)]);
    expect(profile.layout).toBe('grid');
    expect(profile.controls.map((entry) => entry.id)).toEqual(['cc:1:1', 'cc:1:21', 'cc:2:7', 'note:1:36']);
    expect(profile.controls.map((entry) => entry.kind)).toEqual(['knob', 'knob', 'knob', 'button']);
    expect(profile.controls[3].name).toBe('Note 36 (C2)');
    expect(formatMIDIControlMessage(cc(7, 2))).toBe('CC 7 · Ch 2');
  });
});
