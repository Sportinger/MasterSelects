import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { MIDIParameterLabel } from '../../src/components/panels/properties/MIDIParameterLabel';
import { NO_LIVE_NOTES_TEXT } from '../../src/components/panels/properties/MIDIParameterMappingMenus';
import { LIVE_NOTES_CC } from '../../src/services/livePitch/liveNotesMidiDevice';
import { DEFAULT_LIVE_PITCH_OUTPUTS, type LivePitchAnalysisSettings } from '../../src/services/livePitch/livePitchTypes';
import { dispatchMIDIInputMessage } from '../../src/services/midi/midiInputDispatcher';
import { resetDampedMIDIParameterBindings } from '../../src/services/midi/midiCommands';
import { useLivePitchStore } from '../../src/stores/livePitchStore';
import { useMediaStore } from '../../src/stores/mediaStore';
import { useMIDIControllerStore } from '../../src/stores/midiControllerStore';
import { useMIDIStore } from '../../src/stores/midiStore';
import type { MIDIParameterBinding, MIDIParameterTarget } from '../../src/types/midi';

const TARGET: MIDIParameterTarget = {
  clipId: 'clip-1',
  property: 'effect.fx-1.amount',
  label: 'Amount',
  currentValue: 0.5,
  min: 0,
  max: 2,
};

// The media store is a global mock (tests/setup.ts): answer selectors from a small state.
const mediaState = {
  activeCompositionId: null,
  compositions: [],
  slotAssignments: {},
  focusedSlotCompositionId: null,
};

function analysis(patch: Partial<LivePitchAnalysisSettings>): LivePitchAnalysisSettings {
  return {
    id: 'live-notes-a',
    label: 'Live Notes 1',
    source: 'input',
    deviceId: '',
    trackId: '',
    channel: -1,
    deadlineMs: 50,
    midiChannel: 16,
    sensitivity: 0,
    split: 'off',
    taughtParts: [],
    outputs: { ...DEFAULT_LIVE_PITCH_OUTPUTS },
    ...patch,
  };
}

function bindings(): MIDIParameterBinding[] {
  return Object.values(useMIDIStore.getState().parameterBindings);
}

function openMenu(target: MIDIParameterTarget = TARGET): void {
  render(<MIDIParameterLabel target={target}>{target.label}</MIDIParameterLabel>);
  fireEvent.contextMenu(screen.getByText(target.label));
}

/** The menu row (not just its label span) that shows `text`. */
function row(text: string, index = 0): HTMLElement {
  const element = screen.getAllByText(text)[index].closest('.context-menu-item');
  if (!(element instanceof HTMLElement)) throw new Error(`No menu row for ${text}`);
  return element;
}

beforeEach(() => {
  vi.mocked(useMediaStore).mockImplementation(((selector?: (state: typeof mediaState) => unknown) =>
    (selector ? selector(mediaState) : mediaState)) as never);
  useMIDIStore.setState({ parameterBindings: {}, learnTarget: null, devices: [], virtualDevices: [] });
  useMIDIControllerStore.setState({ selectedDeviceName: null, lastDeviceName: null, assignTarget: null, selectedControl: null });
  useLivePitchStore.setState({ analyses: [], runtime: {} });
});

afterEach(() => {
  cleanup();
  resetDampedMIDIParameterBindings();
  vi.mocked(useMediaStore).mockImplementation((() => ({})) as never);
});

describe('MIDI menu of a parameter: Live Notes flyout', () => {
  it('lists every analysis with its channel and outputs', () => {
    useLivePitchStore.setState({
      analyses: [analysis({}), analysis({ id: 'live-notes-b', label: 'Live Notes 2', midiChannel: 15 })],
      runtime: {},
    });
    openMenu();

    expect(screen.getByText('Live Notes')).toBeTruthy();
    expect(screen.getByText('Live Notes 1')).toBeTruthy();
    expect(screen.getByText('Live Notes 2')).toBeTruthy();
    expect(screen.getByText('Ch 16 · stopped')).toBeTruthy();
    expect(screen.getByText('Ch 15 · stopped')).toBeTruthy();
    for (const label of ['Level (loudness)', 'Attack', 'Attack strength', 'Kick', 'Snare', 'Hi-hat', 'Bass', 'Mids',
      'Highs', 'Beat', 'Beat phase', 'Bar phase', 'Tempo', 'Pattern (groove)',
      'Bass note', 'Bass strength', 'Melody note', 'Melody strength', 'Split: drums', 'Split: bass', 'Split: vocals', 'Split: rest',
      'Hears piano', 'Hears guitar', 'Hears synthesizer', 'Hears strings', 'Hears winds', 'Hears voice', 'Note count', 'Lowest note', 'Highest note',
      'Pitch class', 'Chroma', 'Notes: next played note']) {
      expect(screen.getAllByText(label)).toHaveLength(2);
    }
    expect(screen.getAllByText('C#')).toHaveLength(2);
    expect(screen.getAllByText('B')).toHaveLength(2);
  });

  it('shows one analysis directly under a heading', () => {
    useLivePitchStore.setState({ analyses: [analysis({})], runtime: {} });
    openMenu();
    expect(row('Live Notes 1').classList.contains('midi-mapping-heading')).toBe(true);
    expect(screen.getByText('Level (loudness)')).toBeTruthy();
  });

  it('binds Level to CC 20 on the analysis channel with the parameter range and Damp on', () => {
    useLivePitchStore.setState({ analyses: [analysis({})], runtime: {} });
    openMenu();
    fireEvent.click(screen.getByText('Level (loudness)'));

    expect(bindings()).toHaveLength(1);
    const [binding] = bindings();
    expect(binding.message).toEqual({ type: 'control-change', channel: 16, control: LIVE_NOTES_CC.level });
    expect(binding.min).toBe(0);
    expect(binding.max).toBe(2);
    expect(binding.damping).toBe(true);
    expect(screen.queryByText('Level (loudness)')).toBeNull();
  });

  it('binds Pitch class and Attack without Damp, so they jump', () => {
    useLivePitchStore.setState({ analyses: [analysis({})], runtime: {} });
    openMenu();
    fireEvent.click(screen.getByText('Pitch class'));
    expect(bindings()[0].message).toEqual({ type: 'control-change', channel: 16, control: LIVE_NOTES_CC.pitchClass });
    expect(bindings()[0].damping).toBe(false);

    fireEvent.contextMenu(screen.getByText('Amount'));
    fireEvent.click(screen.getByText('Attack'));
    expect(bindings()).toHaveLength(1);
    expect(bindings()[0].message).toEqual({ type: 'control-change', channel: 16, control: LIVE_NOTES_CC.onset });
    expect(bindings()[0].damping).toBe(false);
  });

  it('switches a switched-off output on and binds it', () => {
    useLivePitchStore.setState({
      analyses: [analysis({ outputs: { ...DEFAULT_LIVE_PITCH_OUTPUTS, count: false } })],
      runtime: {},
    });
    openMenu();
    expect(row('Note count').classList.contains('midi-mapping-row-off')).toBe(true);
    expect(row('Chroma').classList.contains('midi-mapping-row-off')).toBe(true);
    expect(row('Level (loudness)').classList.contains('midi-mapping-row-off')).toBe(false);

    fireEvent.click(screen.getByText('Note count'));
    expect(useLivePitchStore.getState().analyses[0].outputs.count).toBe(true);
    expect(bindings()[0].message).toEqual({ type: 'control-change', channel: 16, control: LIVE_NOTES_CC.count });

    fireEvent.contextMenu(screen.getByText('Amount'));
    fireEvent.click(screen.getByText('E'));
    expect(useLivePitchStore.getState().analyses[0].outputs.chroma).toBe(true);
    expect(bindings()[0].message).toEqual({ type: 'control-change', channel: 16, control: LIVE_NOTES_CC.chromaBase + 4 });
    expect(bindings()[0].damping).toBe(true);
  });

  it('marks the bound output and keeps its range when it is chosen again', () => {
    useLivePitchStore.setState({ analyses: [analysis({})], runtime: {} });
    openMenu();
    fireEvent.click(screen.getByText('Highest note'));
    const id = bindings()[0].id;
    useMIDIStore.getState().setParameterBinding({ ...bindings()[0], min: 0.5, max: 1 });

    fireEvent.contextMenu(screen.getByText('Amount'));
    expect(row('Highest note', 1).classList.contains('checked')).toBe(true);
    expect(row('Lowest note').classList.contains('checked')).toBe(false);
    expect(row('Live Notes').classList.contains('checked')).toBe(true);
    expect(screen.getByText(/Bound: Live Notes 1 · Highest note/)).toBeTruthy();

    expect(row('Live Notes').textContent).toContain('Highest note');
    fireEvent.click(screen.getByText('Highest note', { selector: '.midi-mapping-label' }));
    expect(useMIDIStore.getState().parameterBindings[id]).toMatchObject({ min: 0.5, max: 1 });
  });

  it('learns the next note only from the analysis channel', () => {
    useLivePitchStore.setState({ analyses: [analysis({ outputs: { ...DEFAULT_LIVE_PITCH_OUTPUTS, notes: false } })], runtime: {} });
    openMenu();
    expect(row('Notes: next played note').classList.contains('midi-mapping-row-off')).toBe(true);
    fireEvent.click(screen.getByText('Notes: next played note'));
    expect(useLivePitchStore.getState().analyses[0].outputs.notes).toBe(true);

    const learn = useMIDIStore.getState().learnTarget;
    expect(learn?.kind === 'parameter' ? learn.noteFilter : null).toEqual({ channel: 16, sourceLabel: 'Live Notes 1' });

    act(() => {
      dispatchMIDIInputMessage([0x90, 36, 100]); // a hardware pad on channel 1
      dispatchMIDIInputMessage([0xbf, LIVE_NOTES_CC.level, 64]); // Live Notes level
    });
    expect(bindings()).toHaveLength(0);
    expect(useMIDIStore.getState().learnTarget).not.toBeNull();

    act(() => { dispatchMIDIInputMessage([0x9f, 60, 90]); });
    expect(useMIDIStore.getState().learnTarget).toBeNull();
    expect(bindings()[0].message).toEqual({ type: 'note', channel: 16, note: 60 });
  });

  it('lists taught parts by name and keeps their CC when another part is deleted', () => {
    const part = (slot: number, name: string) => ({ id: `part-${slot}`, name, slot, seconds: 10, notes: '1:' });
    useLivePitchStore.setState({ analyses: [analysis({ taughtParts: [part(0, 'Intro'), part(1, 'Storm')] })], runtime: {} });
    openMenu();
    fireEvent.click(screen.getByText('Storm: playing'));
    const message = { type: 'control-change', channel: 16, control: LIVE_NOTES_CC.taughtPlayingBase + 1 };
    expect(bindings()[0]).toMatchObject({ message, damping: false });

    act(() => useLivePitchStore.getState().removeTaughtPart('live-notes-a', 'part-0'));
    fireEvent.contextMenu(screen.getByText('Amount'));
    expect(screen.queryByText('Intro: playing')).toBeNull();
    expect(row('Live Notes').textContent).toContain('Storm: playing');
    fireEvent.click(screen.getByText('Storm: position'));
    expect(bindings()[0].message).toEqual({ ...message, control: LIVE_NOTES_CC.taughtPositionBase + 1 });
  });

  it('shows one disabled line without analyses', () => {
    openMenu();
    const line = row(NO_LIVE_NOTES_TEXT);
    expect(line.classList.contains('disabled')).toBe(true);
    fireEvent.click(line);
    expect(bindings()).toHaveLength(0);
    expect(screen.queryByText('Level (loudness)')).toBeNull();
  });

  it('closes with Escape', () => {
    openMenu();
    expect(screen.getByText('Live Notes')).toBeTruthy();
    fireEvent.keyDown(window, { key: 'Escape' });
    expect(screen.queryByText('Live Notes')).toBeNull();
  });
});

describe('MIDI menu of a parameter: controller flyout', () => {
  it('lists knobs by row and faders of a MIDImix, no buttons, and assigns a knob', async () => {
    useMIDIStore.setState({ devices: [{ id: 'in-1', name: 'MIDI Mix MIDI 1', manufacturer: 'AKAI' }] });
    openMenu();

    expect(screen.getByText('Akai MIDImix')).toBeTruthy();
    for (const group of ['Knobs row 1', 'Knobs row 2', 'Knobs row 3', 'Faders']) expect(screen.getByText(group)).toBeTruthy();
    expect(screen.getByText('Strip 8 · Knob 3')).toBeTruthy();
    expect(screen.getByText('Master fader')).toBeTruthy();
    expect(screen.queryByText('Strip 1 · Mute')).toBeNull();
    expect(row('Strip 1 · Knob 1').textContent).toContain('free');

    fireEvent.click(screen.getByText('Strip 1 · Knob 2'));
    await act(async () => { await Promise.resolve(); });
    expect(bindings()[0].message).toEqual({ type: 'control-change', channel: 1, control: 17 });
    expect(useMIDIStore.getState().learnTarget).toBeNull();

    fireEvent.contextMenu(screen.getByText('Amount'));
    expect(row('Strip 1 · Knob 2').classList.contains('checked')).toBe(true);
    expect(row('Knobs row 2').classList.contains('checked')).toBe(true);
  });

  it('stays hidden without a controller', () => {
    openMenu();
    expect(screen.queryByText('Akai MIDImix')).toBeNull();
    expect(screen.queryByText('Knobs row 1')).toBeNull();
  });
});
