import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { MIDISensitivitySlider } from '../../src/components/panels/midiMapping/MIDISensitivitySlider';
import { setParameterMIDIBinding } from '../../src/services/midi/midiBindingMutations';
import { resetDampedMIDIParameterBindings, triggerMIDIParameterBinding } from '../../src/services/midi/midiCommands';
import { clearMIDILiveValues, getMIDILiveValue } from '../../src/services/midi/midiLiveValues';
import { toMIDIKnobPosition } from '../../src/services/midi/midiPickupView';
import { midiSensitivityFromSlider, midiSensitivityToSlider } from '../../src/services/midi/midiSensitivity';
import { useMediaStore } from '../../src/stores/mediaStore';
import { useMIDIStore } from '../../src/stores/midiStore';
import { useTimelineStore } from '../../src/stores/timeline';
import type { MIDIParameterBinding } from '../../src/types/midi';

const BINDING: MIDIParameterBinding = {
  id: 'parameter:clip-1:opacity',
  clipId: 'clip-1',
  property: 'opacity',
  label: 'Opacity',
  min: 0,
  max: 1,
  message: { type: 'control-change', channel: 16, control: 20 },
};
const saved = () => useMIDIStore.getState().parameterBindings[BINDING.id];
const opacity = () => getMIDILiveValue('clip-1', 'opacity', 1);

describe('MIDI sensitivity', () => {
  beforeEach(() => {
    vi.stubGlobal('requestAnimationFrame', (callback: FrameRequestCallback) => { callback(0); return 1; });
    useTimelineStore.setState({ clips: [{ id: 'clip-1' }] } as Partial<ReturnType<typeof useTimelineStore.getState>>);
    useMediaStore.setState({ slotAssignments: {} });
    useMIDIStore.setState({ parameterBindings: { [BINDING.id]: BINDING } });
  });

  afterEach(() => {
    cleanup();
    resetDampedMIDIParameterBindings();
    clearMIDILiveValues();
    useMIDIStore.setState({ parameterBindings: {} });
    useTimelineStore.setState({ clips: [] });
    vi.unstubAllGlobals();
  });

  it('scales the signal inside Min and Max, before Invert', async () => {
    await triggerMIDIParameterBinding({ ...BINDING, sensitivity: 2 }, 127 / 4);
    expect(opacity()).toBeCloseTo(0.5);
    await triggerMIDIParameterBinding({ ...BINDING, sensitivity: 4 }, 127);
    expect(opacity()).toBe(1);
    await triggerMIDIParameterBinding({ ...BINDING, sensitivity: 0.5 }, 127);
    expect(opacity()).toBeCloseTo(0.5);
    await triggerMIDIParameterBinding({ ...BINDING, sensitivity: 2, invert: true }, 127 / 4);
    expect(opacity()).toBeCloseTo(0.5);
    await triggerMIDIParameterBinding({ ...BINDING, sensitivity: 2, invert: true }, 0);
    expect(opacity()).toBe(1);
  });

  it('leaves toggle buttons at Min and Max', async () => {
    await triggerMIDIParameterBinding(
      { ...BINDING, sensitivity: 0.5, press: 'toggle', message: { type: 'note', channel: 1, note: 60 } }, 127);
    expect(opacity()).toBe(1);
  });

  it('gives the pickup position of a scaled knob', () => {
    expect(toMIDIKnobPosition({ min: 0, max: 1, sensitivity: 2 }, 0.5)).toEqual({ position: 0.25, outOfRange: false });
    expect(toMIDIKnobPosition({ min: 0, max: 1, sensitivity: 0.5 }, 0.75)).toEqual({ position: 1, outOfRange: true });
  });

  it('has 1x in the middle of the slider and 0.1x / 10x at its ends', () => {
    expect([-1, 0, 0.02, 1].map(midiSensitivityFromSlider)).toEqual([0.1, 1, 1, 10]);
    expect(midiSensitivityToSlider(1)).toBe(0);
  });

  it('acts while dragging, saves once on release, and resets on double-click', async () => {
    const { rerender } = render(<MIDISensitivitySlider binding={BINDING} />);
    const slider = screen.getByRole('slider', { name: 'Sensitivity' });
    fireEvent.change(slider, { target: { value: '0.3' } });
    expect(saved().sensitivity).toBeUndefined();
    await triggerMIDIParameterBinding(saved(), 127 / 4);
    expect(opacity()).toBeCloseTo(0.5);

    fireEvent.pointerUp(slider);
    expect(saved().sensitivity).toBe(2);
    rerender(<MIDISensitivitySlider binding={saved()} />);
    expect(screen.getByText('2×')).toBeTruthy();

    fireEvent.doubleClick(slider);
    expect(saved().sensitivity).toBeUndefined();
  });

  it('keeps the value when its menu closes during a drag', () => {
    const { unmount } = render(<MIDISensitivitySlider binding={BINDING} />);
    fireEvent.change(screen.getByRole('slider', { name: 'Sensitivity' }), { target: { value: '1' } });
    unmount();
    expect(saved().sensitivity).toBe(10);
  });

  it('keeps it for the same signal and starts at 1x for another one', () => {
    useMIDIStore.setState({ parameterBindings: { [BINDING.id]: { ...BINDING, sensitivity: 3 } } });
    setParameterMIDIBinding({ ...BINDING, slotScope: null }, BINDING.message);
    expect(saved().sensitivity).toBe(3);
    setParameterMIDIBinding({ ...BINDING, slotScope: null }, { type: 'control-change', channel: 1, control: 19 });
    expect(saved().sensitivity).toBeUndefined();
  });
});
