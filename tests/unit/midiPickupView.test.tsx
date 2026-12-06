import { act, render } from '@testing-library/react';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { MIDIControllerSurface, type MIDIControlDisplay } from '../../src/components/panels/midiController/MIDIControllerSurface';
import { MIDIControllerLiveSource } from '../../src/components/panels/midiController/useMIDIControllerLive';
import { MIDIMIX_PROFILE } from '../../src/services/midi/controller/midiControllerProfiles';
import { clearMIDIInputMonitor, recordMIDIInputMessage } from '../../src/services/midi/midiInputMonitor';
import type { MIDIMappingSummaryEntry } from '../../src/services/midi/midiMappingSummary';
import { useTimelineStore } from '../../src/stores/timeline';
import { useMIDIStore } from '../../src/stores/midiStore';
import { useMediaStore } from '../../src/stores/mediaStore';
import { resetDampedMIDIParameterBindings } from '../../src/services/midi/midiCommands';
import { dispatchMIDIInputMessage } from '../../src/services/midi/midiInputDispatcher';
import { clearMIDILiveValues } from '../../src/services/midi/midiLiveValues';
import {
  createMIDIPickupWatch,
  getMIDIPickupView,
  MIDI_PICKUP_POLL_MS,
  toMIDIKnobPosition,
} from '../../src/services/midi/midiPickupView';
import {
  isMIDIPickupPending,
  markMIDIPickedUp,
  resetMIDIPickup,
  subscribeMIDIPickup,
} from '../../src/services/midi/midiSlotScope';
import { describeMIDIPickupHint } from '../../src/components/panels/midiController/useMIDIControllerPickup';
import type { MIDIParameterBinding } from '../../src/types/midi';
import type { TimelineClip } from '../../src/types/timeline';

type TimelineState = ReturnType<typeof useTimelineStore.getState>;

function solid(id: string, opacity: number): TimelineClip {
  return {
    id,
    trackId: 'track-1',
    startTime: 0,
    duration: 10,
    transform: { opacity, blendMode: 'normal', position: { x: 0, y: 0, z: 0 }, scale: { x: 1, y: 1 }, rotation: { x: 0, y: 0, z: 0 } },
    effects: [],
  } as unknown as TimelineClip;
}

function slotKnob(extra: Partial<MIDIParameterBinding> = {}): MIDIParameterBinding {
  return {
    id: 'parameter:comp-a/solid-a:opacity',
    clipId: 'solid-a',
    property: 'opacity',
    label: 'Opacity',
    min: 0,
    max: 1,
    message: { type: 'control-change', channel: 1, control: 21 },
    slotScope: 'comp-a',
    pickup: true,
    ...extra,
  };
}

function setOpacity(opacity: number): void {
  useTimelineStore.setState({ clips: [solid('solid-a', opacity)] } as unknown as Partial<TimelineState>);
}

let mediaState: Record<string, unknown>;
let focusListener: ((focused: string | null) => void) | null = null;

describe('MIDI pickup view', () => {
  beforeAll(() => {
    // Catch midiSlotScope's focus subscription (the media store is a mock in tests).
    vi.mocked(useMediaStore.subscribe).mockImplementation(((selector: unknown, listener: unknown) => {
      try {
        if (typeof selector === 'function' && selector({ focusedSlotCompositionId: '__probe__' }) === '__probe__') {
          focusListener = listener as (focused: string | null) => void;
        }
      } catch {
        // Another subscriber's selector.
      }
      return () => {};
    }) as never);
  });

  beforeEach(() => {
    vi.stubGlobal('requestAnimationFrame', undefined);
    mediaState = {
      focusedSlotCompositionId: 'comp-a',
      activeCompositionId: 'comp-a',
      slotAssignments: { 'comp-a': 0, 'comp-b': 1 },
      compositions: [
        { id: 'comp-a', timelineData: { clips: [{ id: 'solid-a' }] } },
        { id: 'comp-b', timelineData: { clips: [{ id: 'solid-b' }] } },
      ],
    };
    vi.mocked(useMediaStore.getState).mockImplementation(() => mediaState as unknown as ReturnType<typeof useMediaStore.getState>);
    useTimelineStore.setState({
      clips: [solid('solid-a', 0.25)],
      tracks: [{ id: 'track-1', name: 'Video 1', type: 'video', height: 60, muted: false, visible: true, solo: false }],
      clipKeyframes: new Map(),
      keyframeRecordingEnabled: new Set(),
      playheadPosition: 0,
      isExporting: false,
    } as unknown as Partial<TimelineState>);
    useMIDIStore.setState({ parameterBindings: {}, learnTarget: null, lastMessage: null, activeMappingIds: {} });
    resetMIDIPickup();
  });

  afterEach(() => {
    resetDampedMIDIParameterBindings();
    clearMIDILiveValues();
    useMIDIStore.setState({ parameterBindings: {}, learnTarget: null, lastMessage: null, activeMappingIds: {} });
    vi.unstubAllGlobals();
  });

  it('gives the target as a knob position, with Min, Max and Invert', () => {
    expect(toMIDIKnobPosition({ min: 0, max: 1 }, 0.25)).toEqual({ position: 0.25, outOfRange: false });
    expect(toMIDIKnobPosition({ min: 0, max: 1, invert: true }, 0.25)).toEqual({ position: 0.75, outOfRange: false });
    expect(toMIDIKnobPosition({ min: 0, max: 0.5 }, 0.25)).toEqual({ position: 0.5, outOfRange: false });
    expect(toMIDIKnobPosition({ min: 0, max: 1 }, 1.5)).toEqual({ position: 1, outOfRange: true });

    expect(getMIDIPickupView(slotKnob())).toMatchObject({ bindingId: slotKnob().id, pickedUp: false, outOfRange: false });
    expect(getMIDIPickupView(slotKnob()).target).toBeCloseTo(0.25, 2);
    expect(getMIDIPickupView(slotKnob({ invert: true, max: 0.5 })).target).toBeCloseTo(0.5, 2);
  });

  it('is pending until the knob reaches the value, and again when its slot is focused anew', () => {
    const binding = slotKnob();
    useMIDIStore.getState().setParameterBinding(binding);
    const listener = vi.fn();
    const unsubscribe = subscribeMIDIPickup(listener);
    expect(focusListener).not.toBeNull();

    // Unknown at start: the knob has to catch the value first. Bindings without pickup never wait.
    expect(isMIDIPickupPending(binding)).toBe(true);
    expect(isMIDIPickupPending({ ...binding, pickup: undefined })).toBe(false);
    expect(isMIDIPickupPending({ ...binding, message: { type: 'note', channel: 1, note: 60 } })).toBe(false);

    // Far above the value (opacity 0.25): ignored, still pending.
    dispatchMIDIInputMessage([0xb0, 21, 100]);
    dispatchMIDIInputMessage([0xb0, 21, 90]);
    expect(isMIDIPickupPending(binding)).toBe(true);
    expect(listener).not.toHaveBeenCalled();

    // Crossing the value takes over: one notification.
    dispatchMIDIInputMessage([0xb0, 21, 20]);
    expect(isMIDIPickupPending(binding)).toBe(false);
    expect(listener).toHaveBeenCalledTimes(1);

    // Another slot focused: this knob keeps its pickup.
    mediaState.focusedSlotCompositionId = 'comp-b';
    focusListener!('comp-b');
    expect(isMIDIPickupPending(binding)).toBe(false);
    expect(listener).toHaveBeenCalledTimes(1);

    // Its slot focused again: it has to pick up again.
    mediaState.focusedSlotCompositionId = 'comp-a';
    focusListener!('comp-a');
    expect(isMIDIPickupPending(binding)).toBe(true);
    expect(listener).toHaveBeenCalledTimes(2);
    unsubscribe();
  });

  it('refreshes a control watch only when what it shows changes', () => {
    const frames: FrameRequestCallback[] = [];
    vi.stubGlobal('requestAnimationFrame', (callback: FrameRequestCallback) => frames.push(callback));
    vi.stubGlobal('cancelAnimationFrame', () => {});
    let now = 1000;
    const runFrame = (advance = MIDI_PICKUP_POLL_MS) => {
      now += advance;
      frames.splice(0).forEach((callback) => callback(now));
    };

    const binding = slotKnob();
    const noPickup = slotKnob({ id: 'parameter:solid-a:scale.x', property: 'scale.x', slotScope: undefined, pickup: undefined });
    const watch = createMIDIPickupWatch([binding, noPickup]);
    expect(watch.getSnapshot()).toHaveLength(1);
    const listener = vi.fn();
    const unsubscribe = watch.subscribe(listener);

    runFrame();
    expect(listener).not.toHaveBeenCalled();

    // The parameter moves on its own (slider, keyframes): the target follows, once.
    setOpacity(0.5);
    const before = watch.getSnapshot();
    runFrame();
    expect(listener).toHaveBeenCalledTimes(1);
    expect(watch.getSnapshot()).not.toBe(before);
    expect(watch.getSnapshot()[0].target).toBeCloseTo(0.5, 2);
    runFrame();
    expect(listener).toHaveBeenCalledTimes(1);

    // A pickup change refreshes on the next frame, without waiting for the poll interval.
    markMIDIPickedUp(binding);
    runFrame(1);
    expect(listener).toHaveBeenCalledTimes(2);
    expect(watch.getSnapshot()[0].pickedUp).toBe(true);
    // Nothing waits any more: the poll stops.
    runFrame();
    expect(frames).toHaveLength(0);
    unsubscribe();
  });

  it('draws the target and the way to it on the controller picture until the fader picks up', () => {
    clearMIDIInputMonitor();
    // Fader 1 (CC 19) drives the slot's opacity (0.25); the fader sits at the top.
    const binding = slotKnob({ message: { type: 'control-change', channel: 1, control: 19 } });
    const control = MIDIMIX_PROFILE.controls.find((candidate) => candidate.id === 'fader-1')!;
    const label = { title: 'Opacity', detail: 'Solid', full: 'Solid / Opacity', short: 'Solid Opacity' };
    const entry = { id: binding.id, scope: 'parameter', parameterBinding: binding } as unknown as MIDIMappingSummaryEntry;
    const displays = new Map<string, MIDIControlDisplay>([[control.id, { control, targets: [{ entry, label }], summary: label }]]);
    const source = new MIDIControllerLiveSource();
    source.setDeviceIds(new Set(['mix']));

    const view = render(<MIDIControllerSurface profile={MIDIMIX_PROFILE} displays={displays} live={source} variant="panel" />);
    const pickup = () => view.container.querySelector('.midi-controller-pickup');
    const labelGroup = () => Array.from(view.container.querySelectorAll('g > title'))
      .find((title) => title.textContent === `${control.name}\nSolid / Opacity`)?.parentElement;
    expect(labelGroup()).toBeDefined();
    // Position unknown: only the dashed target cap, no arrow; the label is dimmed.
    expect(pickup()?.querySelector('rect')).not.toBeNull();
    expect(pickup()?.querySelector('polygon')).toBeNull();
    expect(labelGroup()?.getAttribute('opacity')).toBe('0.42');
    expect(view.container.querySelector('[data-control-id="fader-1"] title')?.textContent).toContain('Pickup: target 25 %. Move to catch.');

    // The fader reports its position: an arrow points down to the target.
    act(() => {
      source.start();
      recordMIDIInputMessage([0xb0, 19, 127], 'mix');
    });
    expect(pickup()?.querySelector('polygon')).not.toBeNull();
    expect(view.container.querySelector('[data-control-id="fader-1"] title')?.textContent).toContain('Move down to 25 %');

    // Picked up: the normal look again.
    act(() => markMIDIPickedUp(binding));
    expect(pickup()).toBeNull();
    expect(labelGroup()?.getAttribute('opacity')).toBeNull();
    source.stop();
    view.unmount();
  });

  it('says which way to move a control, or only the target while its position is unknown', () => {
    const views = [{ bindingId: 'b', pickedUp: false, target: 0.6, outOfRange: false }];
    const bindings = [{ id: 'b', label: 'Opacity' }];
    expect(describeMIDIPickupHint('fader', views, bindings, 25)).toBe('Pickup: Move up to 60 % to take over (now 20 %).');
    expect(describeMIDIPickupHint('knob', views, bindings, 127)).toBe('Pickup: Turn left to 60 % to take over (now 100 %).');
    expect(describeMIDIPickupHint('knob', views, bindings, null)).toBe('Pickup: target 60 %. Move to catch.');
    expect(describeMIDIPickupHint('knob', [{ ...views[0], pickedUp: true }], bindings, 25)).toBe('');
  });
});
