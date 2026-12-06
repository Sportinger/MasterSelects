// Duplicated slot compositions keep their clip ids (duplicateComposition): each slot still gets
// its own knob on the same CC, and a knob drives only its own composition's clip.

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useTimelineStore } from '../../src/stores/timeline';
import { useMIDIStore } from '../../src/stores/midiStore';
import { useMediaStore } from '../../src/stores/mediaStore';
import { resetDampedMIDIParameterBindings } from '../../src/services/midi/midiCommands';
import { dispatchMIDIInputMessage } from '../../src/services/midi/midiInputDispatcher';
import {
  applyMIDILiveValuesToTransform,
  clearMIDILiveValues,
  getMIDILiveValue,
} from '../../src/services/midi/midiLiveValues';
import {
  removeParameterMIDIBinding,
  setParameterMIDIBinding,
  updateParameterMIDIBinding,
} from '../../src/services/midi/midiBindingMutations';
import { registerLiveSlotClipSource } from '../../src/services/midi/midiSlotClipTargets';
import { resetMIDIPickup } from '../../src/services/midi/midiSlotScope';
import { createMIDIParameterBindingId, type MIDIParameterTarget } from '../../src/types/midi';
import type { TimelineClip } from '../../src/types/timeline';
import type { ClipTransform } from '../../src/types/timelineCore';

type TimelineState = ReturnType<typeof useTimelineStore.getState>;

const TRANSFORM: ClipTransform = {
  opacity: 1,
  blendMode: 'normal',
  position: { x: 0, y: 0, z: 0 },
  scale: { x: 1, y: 1 },
  rotation: { x: 0, y: 0, z: 0 },
};

function solid(id: string): TimelineClip {
  return { id, trackId: 'track-1', startTime: 0, duration: 10, transform: TRANSFORM, effects: [] } as unknown as TimelineClip;
}

const OPACITY: MIDIParameterTarget = { clipId: 'clip-dup', property: 'opacity', label: 'Opacity', min: 0, max: 1 };
const CC21 = { type: 'control-change', channel: 1, control: 21 } as const;
const R2_ID = 'parameter:comp-r2/clip-dup:opacity';
const R3_ID = 'parameter:comp-r3/clip-dup:opacity';
const PLAIN_ID = 'parameter:clip-dup:opacity';

let mediaState: Record<string, unknown>;

/** Open a slot in the editor and trigger it (focus). */
function openAndFocus(compositionId: string): void {
  mediaState.activeCompositionId = compositionId;
  mediaState.focusedSlotCompositionId = compositionId;
}

describe('knobs per slot on duplicated slot compositions', () => {
  beforeEach(() => {
    vi.stubGlobal('requestAnimationFrame', undefined);
    mediaState = {
      focusedSlotCompositionId: null,
      activeCompositionId: null,
      slotAssignments: { 'comp-r2': 1, 'comp-r3': 2 },
      // R3 is a copy of R2: the same clip ids.
      compositions: [
        { id: 'comp-r2', timelineData: { clips: [{ id: 'clip-dup' }] } },
        { id: 'comp-r3', timelineData: { clips: [{ id: 'clip-dup' }] } },
      ],
    };
    vi.mocked(useMediaStore.getState).mockImplementation(() => mediaState as unknown as ReturnType<typeof useMediaStore.getState>);
    useTimelineStore.setState({
      clips: [solid('clip-dup')],
      tracks: [{ id: 'track-1', name: 'Video 1', type: 'video', height: 60, muted: false, visible: true, solo: false }],
      clipKeyframes: new Map(),
      keyframeRecordingEnabled: new Set(),
      playheadPosition: 0,
      isExporting: false,
    } as unknown as Partial<TimelineState>);
    // R2 plays on a live layer; a lookup without a composition finds nothing (no guessing).
    registerLiveSlotClipSource((clipId, compositionId) => (clipId === 'clip-dup' && compositionId === 'comp-r2' ? solid('clip-dup') : null));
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

  function learnBothSlots(): void {
    // An unscoped knob on the source clip, learned without a focused slot.
    setParameterMIDIBinding(OPACITY, { type: 'control-change', channel: 1, control: 30 });
    openAndFocus('comp-r2');
    setParameterMIDIBinding(OPACITY, CC21);
    openAndFocus('comp-r3');
    setParameterMIDIBinding({ ...OPACITY, max: 0.5 }, CC21);
  }

  it('gives each slot its own knob on the same CC; only the focused one fires, on its own composition', () => {
    learnBothSlots();
    const bindings = useMIDIStore.getState().parameterBindings;
    expect(Object.keys(bindings).sort()).toEqual([R2_ID, R3_ID, PLAIN_ID].sort());
    expect(createMIDIParameterBindingId(OPACITY, 'comp-r3')).toBe(R3_ID);
    // Learning R3 replaced neither R2's knob nor the unscoped one.
    expect(bindings[R2_ID]).toMatchObject({ slotScope: 'comp-r2', max: 1, pickup: true, message: CC21 });
    expect(bindings[R3_ID]).toMatchObject({ slotScope: 'comp-r3', max: 0.5, pickup: true, message: CC21 });
    expect(bindings[PLAIN_ID].slotScope).toBeUndefined();
    expect(bindings[PLAIN_ID].message).toMatchObject({ control: 30 });

    // R3 focused and open in the editor: its knob drives R3's clip only.
    dispatchMIDIInputMessage([0xb0, 21, 127]);
    expect(getMIDILiveValue('clip-dup', 'opacity', 1, 'comp-r3')).toBeCloseTo(0.5, 3);
    expect(getMIDILiveValue('clip-dup', 'opacity', 1, 'comp-r2')).toBeUndefined();
    expect(getMIDILiveValue('clip-dup', 'opacity', 1)).toBeUndefined();

    // R2 focused while R3 stays in the editor (a crossfade R3 -> R2): R2's knob drives the clip
    // in R2's live rig, never the same-id clip of R3 in the editor.
    mediaState.focusedSlotCompositionId = 'comp-r2';
    dispatchMIDIInputMessage([0xb0, 21, 0]);
    expect(getMIDILiveValue('clip-dup', 'opacity', 1, 'comp-r2')).toBe(0);
    expect(getMIDILiveValue('clip-dup', 'opacity', 1, 'comp-r3')).toBeCloseTo(0.5, 3);

    // Each rig, and the editor, applies only its own composition's value.
    expect(applyMIDILiveValuesToTransform('clip-dup', TRANSFORM, 'comp-r2').opacity).toBe(0);
    expect(applyMIDILiveValuesToTransform('clip-dup', TRANSFORM, 'comp-r3').opacity).toBeCloseTo(0.5, 3);
    expect(applyMIDILiveValuesToTransform('clip-dup', TRANSFORM, null).opacity).toBe(1);
    expect(applyMIDILiveValuesToTransform('clip-dup', TRANSFORM).opacity).toBeCloseTo(0.5, 3);
  });

  it('re-keys a knob when its scope is switched, and removes the one a target or id names', () => {
    learnBothSlots();
    removeParameterMIDIBinding(PLAIN_ID);
    dispatchMIDIInputMessage([0xb0, 21, 127]);

    // "S" off: R3's knob becomes the unscoped one; its live value moves along.
    updateParameterMIDIBinding(R3_ID, { slotScope: undefined });
    let bindings = useMIDIStore.getState().parameterBindings;
    expect(bindings[R3_ID]).toBeUndefined();
    expect(bindings[PLAIN_ID]).toMatchObject({ id: PLAIN_ID, max: 0.5, message: CC21 });
    expect(bindings[PLAIN_ID].slotScope).toBeUndefined();
    expect(bindings[R2_ID]).toBeDefined();
    expect(getMIDILiveValue('clip-dup', 'opacity', 1)).toBeCloseTo(0.5, 3);

    // "S" on again: back to R3's id.
    updateParameterMIDIBinding(PLAIN_ID, { slotScope: 'comp-r3' });
    bindings = useMIDIStore.getState().parameterBindings;
    expect(bindings[PLAIN_ID]).toBeUndefined();
    expect(bindings[R3_ID]).toMatchObject({ id: R3_ID, slotScope: 'comp-r3' });

    // A target with its scope (MIDI Mapping panel) removes that slot's knob, whatever is focused.
    setParameterMIDIBinding({ ...OPACITY, slotScope: 'comp-r2' }, null);
    expect(Object.keys(useMIDIStore.getState().parameterBindings)).toEqual([R3_ID]);
  });

  it('moves a slot knob saved under the old id format to its scoped id when it is learned again', () => {
    useMIDIStore.getState().setParameterBinding({ ...OPACITY, id: PLAIN_ID, message: CC21, slotScope: 'comp-r3', pickup: true, invert: true });
    openAndFocus('comp-r3');
    setParameterMIDIBinding(OPACITY, { type: 'control-change', channel: 1, control: 22 });
    const bindings = useMIDIStore.getState().parameterBindings;
    expect(Object.keys(bindings)).toEqual([R3_ID]);
    expect(bindings[R3_ID]).toMatchObject({ slotScope: 'comp-r3', invert: true, message: { control: 22 } });
  });
});
