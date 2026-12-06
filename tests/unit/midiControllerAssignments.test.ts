import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('../../src/services/midi/midiCommands', () => ({
  triggerMIDIParameterBinding: vi.fn(async () => {}),
  triggerMIDITransportAction: vi.fn(async () => {}),
  triggerMarkerMIDIBinding: vi.fn(async () => {}),
  triggerSlotMIDIAction: vi.fn(async () => {}),
  cancelDampedMIDIParameterBinding: vi.fn(),
}));

import { matchMIDIControllerAssignments } from '../../src/services/midi/controller/midiControllerAssignments';
import {
  armMIDIControllerAssign,
  assignParameterToSelectedMIDIControl,
  getMIDIAssignIncompatibility,
} from '../../src/services/midi/controller/midiControllerAssign';
import { MIDIMIX_PROFILE } from '../../src/services/midi/controller/midiControllerProfiles';
import { collectMIDIMappingSummary } from '../../src/services/midi/midiMappingSummary';
import { dispatchMIDIInputMessage } from '../../src/services/midi/midiInputDispatcher';
import {
  getMIDIInputMonitorValue,
  MIDI_SYNTHETIC_SOURCE_ID,
  subscribeMIDIInputMonitor,
  type MIDIInputMonitorEvent,
} from '../../src/services/midi/midiInputMonitor';
import { triggerMIDIParameterBinding } from '../../src/services/midi/midiCommands';
import { startLearningParameterMIDIBinding } from '../../src/services/midi/midiBindingMutations';
import { useMIDIStore } from '../../src/stores/midiStore';
import { useMIDIControllerStore } from '../../src/stores/midiControllerStore';
import type { MIDIParameterBinding, MIDIParameterBindings } from '../../src/types/midi';

function binding(id: string, message: MIDIParameterBinding['message'], label = id): MIDIParameterBinding {
  return { id, clipId: `clip-${id}`, property: 'opacity', label, message };
}

function summary(parameterBindings: MIDIParameterBindings, transport: { channel: number; note: number } | null = null) {
  return collectMIDIMappingSummary({ playPause: transport, stop: null }, [], {}, [], parameterBindings);
}

describe('MIDI controller assignment matching', () => {
  it('puts each mapping on the control with the same channel and CC or note', () => {
    const entries = summary({
      a: binding('a', { type: 'control-change', channel: 1, control: 16 }),
      b: binding('b', { type: 'control-change', channel: 1, control: 62 }),
      c: binding('c', { type: 'note', channel: 1, note: 3 }),
      wrongChannel: binding('wrongChannel', { type: 'control-change', channel: 2, control: 16 }),
      noControl: binding('noControl', { type: 'control-change', channel: 1, control: 100 }),
    }, { channel: 1, note: 25 });
    const { byControl, unmatched } = matchMIDIControllerAssignments(MIDIMIX_PROFILE.controls, entries);
    expect(byControl.get('knob-1-1')!.map((item) => item.entry.id)).toEqual(['a']);
    expect(byControl.get('fader-master')!.map((item) => item.entry.id)).toEqual(['b']);
    expect(byControl.get('rec-1')!.map((item) => item.entry.id)).toEqual(['c']);
    expect(byControl.get('bank-left')![0].entry.scope).toBe('transport');
    expect(unmatched.map((entry) => entry.id).toSorted()).toEqual(['noControl', 'wrongChannel']);
    expect(byControl.has('knob-1-2')).toBe(false);
  });

  it('lists every target of a shared message and marks alternate layers', () => {
    const entries = summary({
      own: binding('own', { type: 'note', channel: 1, note: 1 }),
      solo: binding('solo', { type: 'note', channel: 1, note: 2 }),
    });
    // Two parameter bindings on one CC (the store accepts that once several bindings may fire per message).
    entries.push(...summary({
      x: binding('x', { type: 'control-change', channel: 1, control: 19 }),
      y: binding('y', { type: 'control-change', channel: 1, control: 19 }),
    }));
    const { byControl } = matchMIDIControllerAssignments(MIDIMIX_PROFILE.controls, entries);
    expect(byControl.get('mute-1')).toEqual([
      expect.objectContaining({ entry: expect.objectContaining({ id: 'own' }) }),
      expect.objectContaining({ entry: expect.objectContaining({ id: 'solo' }), layer: 'Solo' }),
    ]);
    expect(byControl.get('fader-1')!.map((item) => item.entry.id).toSorted()).toEqual(['x', 'y']);
  });
});

describe('MIDI controller Assign and input monitor', () => {
  beforeEach(() => {
    useMIDIStore.setState({ parameterBindings: {}, learnTarget: null, transportBindings: { playPause: null, stop: null }, slotBindings: {} });
    useMIDIControllerStore.setState({ assignTarget: null, assignNotice: null, selectedControl: null });
    vi.mocked(triggerMIDIParameterBinding).mockClear();
  });

  it('records the raw value and source of every message the dispatcher handles', () => {
    const events: MIDIInputMonitorEvent[] = [];
    const unsubscribe = subscribeMIDIInputMonitor((event) => events.push(event));
    dispatchMIDIInputMessage([0xb0, 21, 99], 'input-1');
    dispatchMIDIInputMessage([0x90, 4, 100], 'input-1');
    dispatchMIDIInputMessage([0x80, 4, 0], 'input-1');
    unsubscribe();
    expect(events.map((event) => [event.key, event.kind, event.value, event.sourceId])).toEqual([
      ['cc:1:21', 'control-change', 99, 'input-1'],
      ['note:1:4', 'note-on', 100, 'input-1'],
      ['note:1:4', 'note-off', 0, 'input-1'],
    ]);
    expect(getMIDIInputMonitorValue('cc:1:21')).toMatchObject({ value: 99, sourceId: 'input-1' });
    expect(getMIDIInputMonitorValue('note:1:4')).toMatchObject({ pressed: false });
  });

  it('binds the next learned parameter to the armed control without hardware', async () => {
    dispatchMIDIInputMessage([0xb0, 17, 42], 'input-1');
    armMIDIControllerAssign({ controlId: 'knob-1-2', controlName: 'Strip 1 · Knob 2', message: { type: 'control-change', channel: 1, control: 17 } });
    startLearningParameterMIDIBinding({ clipId: 'clip-1', property: 'opacity', label: 'Clip 1 / Opacity', min: 0, max: 1 });
    await Promise.resolve();
    await Promise.resolve();
    const bindings = Object.values(useMIDIStore.getState().parameterBindings);
    expect(bindings).toHaveLength(1);
    expect(bindings[0]).toMatchObject({ clipId: 'clip-1', property: 'opacity', message: { type: 'control-change', channel: 1, control: 17 } });
    expect(useMIDIStore.getState().learnTarget).toBeNull();
    expect(useMIDIControllerStore.getState().assignTarget).toBeNull();
    // Learning does not fire the binding, and the synthetic message keeps the remembered knob value.
    expect(triggerMIDIParameterBinding).not.toHaveBeenCalled();
    expect(getMIDIInputMonitorValue('cc:1:17')).toMatchObject({ value: 42, sourceId: 'input-1' });
  });

  it('answers a learn that is already waiting, and "Assign to selected control" binds a note', () => {
    useMIDIStore.getState().startLearning({ kind: 'parameter', clipId: 'clip-2', property: 'scale.all', label: 'Scale' });
    armMIDIControllerAssign({ controlId: 'mute-3', controlName: 'Strip 3 · Mute', message: { type: 'note', channel: 1, note: 7 } });
    expect(Object.values(useMIDIStore.getState().parameterBindings)[0]).toMatchObject({ message: { type: 'note', channel: 1, note: 7 } });

    useMIDIControllerStore.getState().selectControl({ profileId: 'akai-midimix', controlId: 'knob-2-1', controlName: 'Strip 2 · Knob 1', message: { type: 'control-change', channel: 1, control: 20 } });
    expect(assignParameterToSelectedMIDIControl({ clipId: 'clip-3', property: 'opacity', label: 'Opacity' })).toBe(true);
    return Promise.resolve().then(() => {
      expect(useMIDIStore.getState().parameterBindings['parameter:clip-3:opacity']?.message).toEqual({ type: 'control-change', channel: 1, control: 20 });
    });
  });

  it('refuses to put a CC on a note-only learn target and explains why', () => {
    expect(getMIDIAssignIncompatibility({ kind: 'transport', action: 'playPause' }, { type: 'control-change', channel: 1, control: 16 }, 'Knob'))
      .toMatch(/needs a button/);
    expect(getMIDIAssignIncompatibility({ kind: 'transport', action: 'stop' }, { type: 'note', channel: 1, note: 1 }, 'Mute')).toBeNull();
    useMIDIStore.getState().startLearning({ kind: 'transport', action: 'playPause' });
    armMIDIControllerAssign({ controlId: 'knob-1-1', controlName: 'Knob', message: { type: 'control-change', channel: 1, control: 16 } });
    expect(useMIDIStore.getState().transportBindings.playPause).toBeNull();
    expect(useMIDIControllerStore.getState().assignNotice).toMatch(/needs a button/);
    expect(MIDI_SYNTHETIC_SOURCE_ID).toBe('masterselects:synthetic');
  });
});
