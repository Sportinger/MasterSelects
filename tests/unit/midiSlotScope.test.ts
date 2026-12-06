import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useTimelineStore } from '../../src/stores/timeline';
import { useMIDIStore } from '../../src/stores/midiStore';
import { useMediaStore } from '../../src/stores/mediaStore';
import { resetDampedMIDIParameterBindings } from '../../src/services/midi/midiCommands';
import { dispatchMIDIInputMessage } from '../../src/services/midi/midiInputDispatcher';
import { clearMIDILiveValues, getMIDILiveValue } from '../../src/services/midi/midiLiveValues';
import { setParameterMIDIBinding } from '../../src/services/midi/midiBindingMutations';
import { registerLiveSlotClipSource } from '../../src/services/midi/midiSlotClipTargets';
import {
  isMIDIParameterBindingInScope,
  resetMIDIPickup,
  resolveLearnSlotScope,
  shouldApplyPickup,
} from '../../src/services/midi/midiSlotScope';
import type { MIDIParameterBinding } from '../../src/types/midi';
import type { TimelineClip } from '../../src/types/timeline';

type TimelineState = ReturnType<typeof useTimelineStore.getState>;

const TRANSFORM = {
  opacity: 1,
  blendMode: 'normal' as const,
  position: { x: 0, y: 0, z: 0 },
  scale: { x: 1, y: 1 },
  rotation: { x: 0, y: 0, z: 0 },
};

function solid(id: string): TimelineClip {
  return { id, trackId: 'track-1', startTime: 0, duration: 10, transform: TRANSFORM, effects: [] } as unknown as TimelineClip;
}

function knob(clipId: string, control: number, extra: Partial<MIDIParameterBinding> = {}): MIDIParameterBinding {
  return {
    id: `parameter:${clipId}:opacity`,
    clipId,
    property: 'opacity',
    label: 'Opacity',
    min: 0,
    max: 1,
    message: { type: 'control-change', channel: 1, control },
    ...extra,
  };
}

let mediaState: Record<string, unknown>;

describe('knob setups per slot', () => {
  beforeEach(() => {
    // No animation frame: bindings apply synchronously.
    vi.stubGlobal('requestAnimationFrame', undefined);
    mediaState = {
      focusedSlotCompositionId: null,
      activeCompositionId: 'comp-a',
      slotAssignments: { 'comp-a': 0, 'comp-b': 1 },
      compositions: [
        { id: 'comp-a', timelineData: { clips: [{ id: 'solid-a' }] } },
        { id: 'comp-b', timelineData: { clips: [{ id: 'solid-b' }] } },
        { id: 'comp-free', timelineData: { clips: [{ id: 'solid-free' }] } },
      ],
    };
    vi.mocked(useMediaStore.getState).mockImplementation(() => mediaState as unknown as ReturnType<typeof useMediaStore.getState>);
    useTimelineStore.setState({
      clips: [solid('solid-a'), solid('solid-b')],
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
    registerLiveSlotClipSource(null);
    resetDampedMIDIParameterBindings();
    clearMIDILiveValues();
    useMIDIStore.setState({ parameterBindings: {}, learnTarget: null, lastMessage: null, activeMappingIds: {} });
    vi.unstubAllGlobals();
  });

  it('fires scoped knobs only while their slot is focused, unscoped ones always', () => {
    expect(isMIDIParameterBindingInScope({}, null)).toBe(true);
    expect(isMIDIParameterBindingInScope({ slotScope: 'comp-a' }, 'comp-a')).toBe(true);
    expect(isMIDIParameterBindingInScope({ slotScope: 'comp-a' }, 'comp-b')).toBe(false);
    expect(isMIDIParameterBindingInScope({ slotScope: 'comp-a' }, null)).toBe(false);
  });

  it('lets one controller knob drive a different parameter per focused slot', () => {
    // comp-a is open in the editor, comp-b plays on a live layer.
    useTimelineStore.setState({ clips: [solid('solid-a')] } as unknown as Partial<TimelineState>);
    registerLiveSlotClipSource((clipId, compositionId) =>
      (clipId === 'solid-b' && (compositionId === undefined || compositionId === 'comp-b') ? solid('solid-b') : null));
    useMIDIStore.getState().setParameterBinding(knob('solid-a', 21, { slotScope: 'comp-a' }));
    useMIDIStore.getState().setParameterBinding(knob('solid-b', 21, { slotScope: 'comp-b' }));

    mediaState.focusedSlotCompositionId = 'comp-b';
    dispatchMIDIInputMessage([0xb0, 21, 0]);
    expect(getMIDILiveValue('solid-b', 'opacity', 1, 'comp-b')).toBe(0);
    expect(getMIDILiveValue('solid-a', 'opacity', 1, 'comp-a')).toBeUndefined();

    mediaState.focusedSlotCompositionId = 'comp-a';
    dispatchMIDIInputMessage([0xb0, 21, 64]);
    expect(getMIDILiveValue('solid-a', 'opacity', 1, 'comp-a')).toBeCloseTo(64 / 127, 3);
    expect(getMIDILiveValue('solid-b', 'opacity', 1, 'comp-b')).toBe(0);
  });

  it('scopes a knob learned while a slot is focused to that slot, with pickup for CC', () => {
    // The editor shows another composition: the slot compositions' saved clips decide.
    mediaState.activeCompositionId = null;
    mediaState.focusedSlotCompositionId = 'comp-a';
    expect(resolveLearnSlotScope({ clipId: 'solid-a' })).toBe('comp-a');
    expect(resolveLearnSlotScope({ clipId: 'solid-b' })).toBeUndefined();
    expect(resolveLearnSlotScope({ clipId: '__slot-layers__' })).toBeUndefined();

    setParameterMIDIBinding(
      { clipId: 'solid-a', property: 'opacity', label: 'Opacity', min: 0, max: 1 },
      { type: 'control-change', channel: 1, control: 21 },
    );
    expect(useMIDIStore.getState().parameterBindings['parameter:comp-a/solid-a:opacity']).toMatchObject({ slotScope: 'comp-a', pickup: true });

    // The same knob learned for the next slot keeps the first slot's binding.
    mediaState.focusedSlotCompositionId = 'comp-b';
    setParameterMIDIBinding(
      { clipId: 'solid-b', property: 'opacity', label: 'Opacity', min: 0, max: 1 },
      { type: 'control-change', channel: 1, control: 21 },
    );
    expect(Object.keys(useMIDIStore.getState().parameterBindings).sort()).toEqual([
      'parameter:comp-a/solid-a:opacity',
      'parameter:comp-b/solid-b:opacity',
    ]);

    // Without a focused slot (or a note) nothing is scoped and no pickup is set.
    mediaState.focusedSlotCompositionId = null;
    setParameterMIDIBinding(
      { clipId: 'solid-free', property: 'opacity', label: 'Opacity', min: 0, max: 1 },
      { type: 'note', channel: 1, note: 60 },
    );
    const free = useMIDIStore.getState().parameterBindings['parameter:solid-free:opacity'];
    expect(free.slotScope).toBeUndefined();
    expect(free.pickup).toBeUndefined();
  });

  it('picks the value up only when the knob reaches it (near or crossing)', () => {
    const binding = knob('solid-a', 21, { slotScope: 'comp-a', pickup: true });
    // Parameter at 0.5, knob far away: ignored.
    expect(shouldApplyPickup(binding, 0.9, 0.5)).toBe(false);
    expect(shouldApplyPickup(binding, 0.8, 0.5)).toBe(false);
    // Crossing the current value takes over.
    expect(shouldApplyPickup(binding, 0.3, 0.5)).toBe(true);
    expect(shouldApplyPickup(binding, 0.95, 0.5)).toBe(true);

    // Focusing the slot again asks for the pickup again; a near value takes over at once.
    resetMIDIPickup('comp-a');
    expect(shouldApplyPickup(binding, 0.1, 0.5)).toBe(false);
    expect(shouldApplyPickup(binding, 0.52, 0.5)).toBe(true);

    // Without pickup (or for notes) every value applies.
    expect(shouldApplyPickup({ ...binding, pickup: false }, 0.9, 0.1)).toBe(true);
    expect(shouldApplyPickup({ ...binding, message: { type: 'note', channel: 1, note: 60 } }, 0.9, 0.1)).toBe(true);
  });

  it('applies pickup on the dispatched knob of a focused slot', () => {
    mediaState.focusedSlotCompositionId = 'comp-a';
    useMIDIStore.getState().setParameterBinding(knob('solid-a', 21, { slotScope: 'comp-a', pickup: true }));
    // Opacity is 1; the knob at 0 does nothing until it comes up to 1.
    dispatchMIDIInputMessage([0xb0, 21, 0]);
    expect(getMIDILiveValue('solid-a', 'opacity', 1, 'comp-a')).toBeUndefined();
    dispatchMIDIInputMessage([0xb0, 21, 126]);
    expect(getMIDILiveValue('solid-a', 'opacity', 1, 'comp-a')).toBeCloseTo(126 / 127, 3);
    dispatchMIDIInputMessage([0xb0, 21, 64]);
    expect(getMIDILiveValue('solid-a', 'opacity', 1, 'comp-a')).toBeCloseTo(64 / 127, 3);
  });
});
