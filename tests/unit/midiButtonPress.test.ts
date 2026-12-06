import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useTimelineStore } from '../../src/stores/timeline';
import { useMIDIStore } from '../../src/stores/midiStore';
import { resetDampedMIDIParameterBindings } from '../../src/services/midi/midiCommands';
import { dispatchMIDIInputMessage } from '../../src/services/midi/midiInputDispatcher';
import { clearMIDILiveValues, getMIDILiveValue } from '../../src/services/midi/midiLiveValues';
import { midiButtonPressModeUpdates } from '../../src/services/midi/midiButtonPress';
import { setParameterMIDIBinding, updateParameterMIDIBinding } from '../../src/services/midi/midiBindingMutations';
import { collectMIDIMappingSummary } from '../../src/services/midi/midiMappingSummary';
import { resolveMIDIButtonPressMode, type MIDIParameterBinding } from '../../src/types/midi';
import type { TimelineClip } from '../../src/types/timeline';

type TimelineState = ReturnType<typeof useTimelineStore.getState>;

const clip = {
  id: 'clip-a',
  trackId: 'track-1',
  startTime: 0,
  duration: 10,
  transform: { opacity: 1, blendMode: 'normal', position: { x: 0, y: 0, z: 0 }, scale: { x: 1, y: 1 }, rotation: { x: 0, y: 0, z: 0 } },
  effects: [{ id: 'fx-a', name: 'Analog Signal Lab', type: 'analog-signal-lab', enabled: true, params: { rfNoise: 0.2 } }],
} as unknown as TimelineClip;

const noteBinding = (extra: Partial<MIDIParameterBinding> = {}): MIDIParameterBinding => ({
  id: 'parameter:clip-a:effect.fx-a.rfNoise',
  clipId: 'clip-a',
  property: 'effect.fx-a.rfNoise',
  label: 'rfNoise',
  min: 0,
  max: 1,
  message: { type: 'note', channel: 1, note: 3 },
  ...extra,
});

describe('MIDI button press modes', () => {
  const originalRequestAnimationFrame = globalThis.requestAnimationFrame;
  let frames: FrameRequestCallback[];
  const runFrame = () => frames.splice(0).forEach((callback) => callback(0));
  const press = () => {
    dispatchMIDIInputMessage([0x90, 3, 127]);
    runFrame();
    dispatchMIDIInputMessage([0x80, 3, 0]);
    runFrame();
  };
  const value = () => getMIDILiveValue('clip-a', 'effect.fx-a.rfNoise', 0.2);

  beforeEach(() => {
    frames = [];
    globalThis.requestAnimationFrame = vi.fn((callback: FrameRequestCallback) => frames.push(callback));
    useTimelineStore.setState({
      clips: [clip],
      tracks: [{ id: 'track-1', name: 'Video 1', type: 'video', height: 60, muted: false, visible: true, solo: false }],
      clipKeyframes: new Map(),
      keyframeRecordingEnabled: new Set(),
      playheadPosition: 1,
      isExporting: false,
    } as unknown as Partial<TimelineState>);
    useMIDIStore.setState({ parameterBindings: {}, transportBindings: { playPause: null, stop: null }, slotBindings: {}, learnTarget: null, lastMessage: null, activeMappingIds: {} });
  });

  afterEach(() => {
    resetDampedMIDIParameterBindings();
    clearMIDILiveValues();
    useMIDIStore.setState({ parameterBindings: {}, learnTarget: null, lastMessage: null, activeMappingIds: {} });
    globalThis.requestAnimationFrame = originalRequestAnimationFrame;
    vi.restoreAllMocks();
  });

  it('toggles between Max and Min on each press and ignores the release', () => {
    useMIDIStore.getState().setParameterBinding(noteBinding({ press: 'toggle' }));
    press();
    expect(value()).toBe(1);
    press();
    expect(value()).toBe(0);
    press();
    expect(value()).toBe(1);
  });

  it('toggles inverted bindings the other way round', () => {
    // 0.2 counts as "on" when inverted, so the first press switches it off (to Max).
    useMIDIStore.getState().setParameterBinding(noteBinding({ press: 'toggle', invert: true }));
    press();
    expect(value()).toBe(1);
    press();
    expect(value()).toBe(0);
  });

  it('holds Max while pressed in Momentary and keeps the value in Set', () => {
    useMIDIStore.getState().setParameterBinding(noteBinding({ press: 'momentary' }));
    dispatchMIDIInputMessage([0x90, 3, 127]);
    runFrame();
    expect(value()).toBe(1);
    dispatchMIDIInputMessage([0x80, 3, 0]);
    runFrame();
    expect(value()).toBe(0);

    useMIDIStore.getState().setParameterBinding(noteBinding({ press: 'set' }));
    press();
    expect(value()).toBe(1);
    press();
    expect(value()).toBe(1);
  });

  it('keeps saved bindings without a mode as they were: gate = Momentary, else Set', () => {
    expect(resolveMIDIButtonPressMode(noteBinding({ gate: true }))).toBe('momentary');
    expect(resolveMIDIButtonPressMode(noteBinding())).toBe('set');
    expect(resolveMIDIButtonPressMode({ ...noteBinding(), message: { type: 'control-change', channel: 1, control: 19 } })).toBeNull();
    expect(midiButtonPressModeUpdates('momentary')).toEqual({ press: 'momentary', gate: true });
    expect(midiButtonPressModeUpdates('toggle')).toEqual({ press: 'toggle', gate: undefined });
  });

  it('learns new button bindings as Toggle, keeps the mode on re-learn and none for knobs', () => {
    const target = { clipId: 'clip-a', property: 'effect.fx-a.rfNoise', label: 'rfNoise', min: 0, max: 1 };
    setParameterMIDIBinding(target, { type: 'note', channel: 1, note: 3 });
    const [learned] = Object.values(useMIDIStore.getState().parameterBindings);
    expect(learned.press).toBe('toggle');

    updateParameterMIDIBinding(learned.id, midiButtonPressModeUpdates('momentary'));
    setParameterMIDIBinding(target, { type: 'note', channel: 1, note: 6 });
    expect(Object.values(useMIDIStore.getState().parameterBindings)[0]).toMatchObject({ press: 'momentary', gate: true });

    setParameterMIDIBinding(target, { type: 'control-change', channel: 1, control: 19 });
    expect(Object.values(useMIDIStore.getState().parameterBindings)[0].press).toBeUndefined();
  });

  it('names the mode in the mapping card behaviour', () => {
    useMIDIStore.getState().setParameterBinding(noteBinding({ press: 'toggle' }));
    const [entry] = collectMIDIMappingSummary({ playPause: null, stop: null }, [], {}, [], useMIDIStore.getState().parameterBindings);
    expect(entry.behaviorLabel).toContain('toggle');
  });
});
