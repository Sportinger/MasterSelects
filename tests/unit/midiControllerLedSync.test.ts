import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const parameterValues = new Map<string, number>();
vi.mock('../../src/services/midi/midiParameterValueResolvers', () => ({
  resolveMIDIParameterCurrentValue: (binding: { id: string }, fallback: number) => parameterValues.get(binding.id) ?? fallback,
}));

import {
  computeMIDIControllerLedStates,
  getMIDIControllerLedStates,
  isMIDIParameterBindingOn,
  startMIDIControllerLedSync,
  type MIDILedContext,
} from '../../src/services/midi/controller/midiControllerLedSync';
import { resetMIDIControllerLedCache } from '../../src/services/midi/controller/midiControllerLeds';
import { MIDIMIX_PROFILE } from '../../src/services/midi/controller/midiControllerProfiles';
import { collectMIDIMappingSummary } from '../../src/services/midi/midiMappingSummary';
import { clearMIDIInputMonitor, recordMIDIInputMessage } from '../../src/services/midi/midiInputMonitor';
import { useMediaStore } from '../../src/stores/mediaStore';
import { useMIDIStore } from '../../src/stores/midiStore';
import { useMIDIControllerStore } from '../../src/stores/midiControllerStore';
import { useTimelineStore } from '../../src/stores/timeline';
import type { MIDIParameterBinding } from '../../src/types/midi';

const noteBinding = (id: string, note: number, extra: Partial<MIDIParameterBinding> = {}): MIDIParameterBinding => ({
  id, clipId: `clip-${id}`, property: 'opacity', label: id, message: { type: 'note', channel: 1, note }, min: 0, max: 1, ...extra,
});

describe('MIDI controller LEDs as state', () => {
  it('lights a button while its function is on and keeps unassigned buttons dark', () => {
    const entries = collectMIDIMappingSummary(
      { playPause: { channel: 1, note: 25 }, stop: { channel: 1, note: 26 } },
      [],
      { 4: { channel: 1, note: 6 } },
      [],
      { on: noteBinding('on', 1), off: noteBinding('off', 3), inverted: noteBinding('inverted', 4, { invert: true }) },
    );
    const context: MIDILedContext = {
      isPlaying: true,
      activeSlotIndexes: new Set([4]),
      parameterOn: (binding) => binding.id === 'on',
    };
    const states = computeMIDIControllerLedStates(MIDIMIX_PROFILE, entries, context);
    expect(states.get('mute-1')).toBe(true); // parameter at its top
    expect(states.get('rec-1')).toBe(false); // parameter at its bottom
    expect(states.get('mute-2')).toBe(false);
    expect(states.get('rec-2')).toBe(true); // slot 4 plays
    expect(states.get('bank-left')).toBe(true); // Play/Pause while playing
    expect(states.get('bank-right')).toBe(false); // Stop has no state
    expect(states.get('mute-8')).toBe(false); // nothing assigned
    expect(states.has('solo')).toBe(false); // no light
    expect(states.has('knob-1-1')).toBe(false);
  });

  it('reads a parameter as on in the upper half of its range, inverted bindings the other way round', () => {
    parameterValues.set('a', 0.8);
    parameterValues.set('b', 0.2);
    parameterValues.set('c', 0.2);
    expect(isMIDIParameterBindingOn(noteBinding('a', 1))).toBe(true);
    expect(isMIDIParameterBindingOn(noteBinding('b', 1))).toBe(false);
    expect(isMIDIParameterBindingOn(noteBinding('c', 1, { invert: true }))).toBe(true);
    parameterValues.clear();
  });

  describe('sync to the device', () => {
    let sent: number[][];
    let stop: (() => void) | null = null;

    beforeEach(() => {
      vi.useFakeTimers();
      // The shared test setup mocks the media store; its subscribe has to hand back an unsubscribe.
      vi.mocked(useMediaStore.subscribe).mockImplementation(() => () => undefined);
      sent = [];
      resetMIDIControllerLedCache();
      clearMIDIInputMonitor();
      const output = { id: 'out', name: 'MIDI Mix MIDI 1', send: (data: number[]) => sent.push([...data]) };
      vi.stubGlobal('navigator', {
        requestMIDIAccess: async () => ({ inputs: new Map(), outputs: new Map([['out', output]]) }),
      });
      parameterValues.set('lit', 1);
      useMIDIControllerStore.setState({ selectedDeviceName: null, lastDeviceName: null, ledsEnabled: true, calibrations: {}, profileByDevice: {} });
      useTimelineStore.setState({ isPlaying: false });
      useMIDIStore.setState({
        isEnabled: true,
        devices: [{ id: 'mix', name: 'MIDI Mix MIDI 1', manufacturer: 'AKAI' }],
        virtualDevices: [],
        transportBindings: { playPause: { channel: 1, note: 25 }, stop: null },
        slotBindings: {},
        parameterBindings: { lit: noteBinding('lit', 3) },
      });
    });

    afterEach(() => {
      stop?.();
      stop = null;
      vi.useRealTimers();
      vi.unstubAllGlobals();
      parameterValues.clear();
    });

    const settle = async () => {
      await vi.advanceTimersByTimeAsync(40);
      await Promise.resolve();
    };

    it('sends every light on connect, again after SEND ALL, and a pressed button again', async () => {
      stop = startMIDIControllerLedSync();
      await settle();
      const noteOn = (note: number, on: boolean) => [0x90, note, on ? 127 : 0];
      expect(sent).toContainEqual(noteOn(3, true)); // REC ARM 1: its parameter is on
      expect(sent).toContainEqual(noteOn(25, false)); // Play/Pause while stopped
      expect(sent).toContainEqual(noteOn(1, false)); // unassigned: dark
      expect(sent).toHaveLength(18); // 8 MUTE + 8 REC ARM + 2 BANK
      expect(getMIDIControllerLedStates().get('rec-1')).toBe(true);

      // Nothing changed: nothing is sent again.
      sent.length = 0;
      useMIDIStore.setState({ slotBindings: {} });
      await settle();
      expect(sent).toHaveLength(0);

      // Playback starts: only Play/Pause changes.
      useTimelineStore.setState({ isPlaying: true });
      await settle();
      expect(sent).toEqual([noteOn(25, true)]);

      // SEND ALL: a burst of every knob and fader value; the device forgot its lights.
      sent.length = 0;
      for (const cc of [16, 17, 18, 20, 21, 22, 24, 25, 26, 28, 29, 30, 46, 47, 48, 50, 19, 23]) recordMIDIInputMessage([0xb0, cc, 64], 'mix');
      await settle();
      expect(sent).toHaveLength(18);

      // Pressing a button may light it on the device: its real state goes out again.
      sent.length = 0;
      recordMIDIInputMessage([0x90, 4, 127], 'mix');
      recordMIDIInputMessage([0x80, 4, 0], 'mix');
      await settle();
      expect(sent).toEqual([noteOn(4, false)]);

      // Lights switched off in the menu: everything dark, the picture shows no lights.
      sent.length = 0;
      useMIDIControllerStore.setState({ ledsEnabled: false });
      await settle();
      expect(sent).toEqual(expect.arrayContaining([noteOn(3, false), noteOn(25, false)]));
      expect(getMIDIControllerLedStates().size).toBe(0);
    });
  });
});
