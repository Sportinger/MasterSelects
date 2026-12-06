import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  createSlotFade,
  getIncomingSlotOpacity,
  getOutgoingSlotOpacity,
  isSlotFadeDone,
  resolveSlotFadeProgress,
} from '../../src/services/layerPlayback/slotTransition';
import {
  DEFAULT_SLOT_TRANSITION_SECONDS,
  MAX_SLOT_TRANSITION_SECONDS,
  areSlotClipSettingsEqual,
  getDefaultSlotClipSettings,
  normalizeSlotClipSettings,
  resolveSlotTransitionSeconds,
} from '../../src/stores/mediaStore/slices/slotClipSettingsModel';
import { splitNestedDomain } from '../../src/services/project/repository/domains/nestedOwnership';
import { mapSlotClipSettings } from '../../src/services/render/renderFrameMediaSnapshotMappers';
import { useMediaStore } from '../../src/stores/mediaStore';
import {
  SLOT_LAYER_MIDI_CLIP_ID,
  applySlotLayerMIDIValue,
  createSlotLayerOpacityTarget,
  parseSlotLayerOpacityProperty,
} from '../../src/services/midi/midiSlotLayerTargets';
import { applyMIDIParameterBindingValues } from '../../src/services/midi/midiParameterApplicators';
import { resolveMIDIParameterCurrentValue } from '../../src/services/midi/midiParameterValueResolvers';
import { createMIDIParameterBindingId, type MIDIParameterBinding } from '../../src/types/midi';
import type { TimelineClip } from '../../src/types/timeline';
import { clearMIDILiveValues, getMIDILiveValue } from '../../src/services/midi/midiLiveValues';
import { registerLiveSlotClipSource } from '../../src/services/midi/midiSlotClipTargets';

describe('slot transition timing', () => {
  it('is a cut for 0 s and a fade for positive times', () => {
    expect(createSlotFade(0)).toBeNull();
    expect(createSlotFade(-1)).toBeNull();
    expect(createSlotFade(1.5)).toEqual({ startedAt: null, durationMs: 1500, from: 0 });
  });

  it('waits until the incoming slot renders, then fades in over the transition time', () => {
    const fade = createSlotFade(1)!;
    expect(resolveSlotFadeProgress(fade, 5000)).toBe(0);
    expect(getIncomingSlotOpacity(fade, 5000)).toBe(0);
    expect(isSlotFadeDone(fade, 5000)).toBe(false);

    fade.startedAt = 1000;
    expect(getIncomingSlotOpacity(fade, 1000)).toBe(0);
    expect(getIncomingSlotOpacity(fade, 1500)).toBeCloseTo(0.5, 5);
    expect(getIncomingSlotOpacity(fade, 2000)).toBe(1);
    expect(isSlotFadeDone(fade, 1999)).toBe(false);
    expect(isSlotFadeDone(fade, 2000)).toBe(true);
  });

  it('keeps the outgoing slot nearly opaque under the incoming one until late in the fade', () => {
    const fade = { startedAt: 0, durationMs: 1000, from: 1 };
    expect(getOutgoingSlotOpacity(fade, 0, { underIncoming: true })).toBe(1);
    expect(getOutgoingSlotOpacity(fade, 500, { underIncoming: true })).toBeCloseTo(0.9375, 5);
    expect(getOutgoingSlotOpacity(fade, 1000, { underIncoming: true })).toBe(0);
    // Alone (layer cleared) it fades out symmetrically.
    expect(getOutgoingSlotOpacity(fade, 500, { underIncoming: false })).toBeCloseTo(0.5, 5);
  });

  it('continues an interrupted fade from its current level', () => {
    const fade = createSlotFade(2, 0.4)!;
    fade.startedAt = 0;
    expect(getIncomingSlotOpacity(fade, 0)).toBeCloseTo(0.4, 5);
    expect(getIncomingSlotOpacity(fade, 2000)).toBe(1);
    expect(getOutgoingSlotOpacity({ startedAt: 0, durationMs: 1000, from: 0.4 }, 0, { underIncoming: true })).toBeCloseTo(0.4, 5);
  });
});

describe('slot transition setting', () => {
  it('defaults to one second, also for slots saved before the setting existed', () => {
    expect(DEFAULT_SLOT_TRANSITION_SECONDS).toBe(1);
    expect(getDefaultSlotClipSettings(10).transitionTime).toBe(1);
    expect(resolveSlotTransitionSeconds(undefined)).toBe(1);
    expect(resolveSlotTransitionSeconds({ trimIn: 0, trimOut: 10, endBehavior: 'loop' })).toBe(1);
  });

  it('clamps to 0 (cut) .. max and keeps it through trim normalization', () => {
    const base = { trimIn: 0, trimOut: 10, endBehavior: 'loop' as const };
    expect(resolveSlotTransitionSeconds({ ...base, transitionTime: 0 })).toBe(0);
    expect(resolveSlotTransitionSeconds({ ...base, transitionTime: -3 })).toBe(0);
    expect(resolveSlotTransitionSeconds({ ...base, transitionTime: 99 })).toBe(MAX_SLOT_TRANSITION_SECONDS);
    expect(resolveSlotTransitionSeconds({ ...base, transitionTime: Number.NaN })).toBe(1);

    const normalized = normalizeSlotClipSettings(10, { ...base, trimIn: 12, transitionTime: 0.25 });
    expect(normalized.transitionTime).toBe(0.25);
    expect(normalized.trimIn).toBeLessThan(normalized.trimOut);
    expect(areSlotClipSettingsEqual(normalized, { ...normalized, transitionTime: 0.5 })).toBe(false);
    expect(areSlotClipSettingsEqual(normalized, { ...normalized })).toBe(true);
  });

  it('is saved with the project and reaches the render snapshot', () => {
    const settings = { trimIn: 1, trimOut: 9, endBehavior: 'hold' as const, transitionTime: 0.5 };
    const split = splitNestedDomain({ slotClipSettings: { 'comp-1': settings } }, 'ProjectFile');
    expect(split.content).toEqual({ slotClipSettings: { 'comp-1': settings } });
    expect(mapSlotClipSettings({ 'comp-1': settings })?.['comp-1']).toMatchObject({ transitionTime: 0.5 });
  });
});

describe('MIDI for Slot Grid layer opacity', () => {
  // tests/setup.ts mocks the media store; this keeps the two layer fields of multiLayerSlice.
  let layerState: {
    layerOpacities: Record<number, number>;
    masterLayerOpacity: number;
    setLayerOpacity: (layerIndex: number, opacity: number) => void;
    setMasterLayerOpacity: (opacity: number) => void;
  };
  const clamp = (value: number) => Math.max(0, Math.min(1, value));

  beforeEach(() => {
    layerState = {
      layerOpacities: {},
      masterLayerOpacity: 1,
      setLayerOpacity: (layerIndex, opacity) => {
        layerState.layerOpacities = { ...layerState.layerOpacities, [layerIndex]: clamp(opacity) };
      },
      setMasterLayerOpacity: (opacity) => { layerState.masterLayerOpacity = clamp(opacity); },
    };
    vi.mocked(useMediaStore.getState).mockImplementation(() => layerState as unknown as ReturnType<typeof useMediaStore.getState>);
  });

  function bindingFor(layer: number | 'master'): MIDIParameterBinding {
    const target = createSlotLayerOpacityTarget(layer);
    return {
      id: createMIDIParameterBindingId(target),
      clipId: target.clipId,
      property: target.property,
      label: target.label,
      min: 0,
      max: 1,
      message: { type: 'control-change', channel: 1, control: 7 },
    };
  }

  it('names a target per layer and one for all layers', () => {
    expect(createSlotLayerOpacityTarget(2)).toMatchObject({
      clipId: SLOT_LAYER_MIDI_CLIP_ID,
      property: 'layer.2.opacity',
      label: 'Layer C opacity',
      min: 0,
      max: 1,
      currentValue: 1,
    });
    expect(parseSlotLayerOpacityProperty('layer.master.opacity')).toBe('master');
    expect(parseSlotLayerOpacityProperty('layer.3.opacity')).toBe(3);
    expect(parseSlotLayerOpacityProperty('layer.4.opacity')).toBeNull();
    expect(parseSlotLayerOpacityProperty('opacity')).toBeNull();
  });

  it('writes layer and master opacity from MIDI values without a clip in the timeline', () => {
    expect(applyMIDIParameterBindingValues([
      { binding: bindingFor(1), value: 0.25 },
      { binding: bindingFor('master'), value: 0.5 },
    ])).toEqual([]);
    expect(useMediaStore.getState().layerOpacities[1]).toBe(0.25);
    expect(useMediaStore.getState().masterLayerOpacity).toBe(0.5);
    expect(applySlotLayerMIDIValue('layer.0.opacity', 3)).toBe(true);
    expect(useMediaStore.getState().layerOpacities[0]).toBe(1);
  });

  it('reads the current layer value for damping and pickup', () => {
    useMediaStore.getState().setLayerOpacity(3, 0.4);
    expect(resolveMIDIParameterCurrentValue(bindingFor(3), 0)).toBeCloseTo(0.4, 5);
    expect(resolveMIDIParameterCurrentValue(bindingFor('master'), 0)).toBe(1);
  });
});

describe('MIDI values for clips of a playing slot', () => {
  const solid = {
    id: 'slotrig1-solid',
    trackId: 't',
    startTime: 0,
    duration: 10,
    transform: { opacity: 1, blendMode: 'normal', position: { x: 0, y: 0, z: 0 }, scale: { x: 1, y: 1 }, rotation: { x: 0, y: 0, z: 0 } },
    effects: [{ id: 'fx1', name: 'Analog Signal Lab', type: 'analog-signal-lab', enabled: true, params: { rfNoise: 0.2 } }],
  } as unknown as TimelineClip;

  function binding(property: string): MIDIParameterBinding {
    return {
      id: `parameter:solid-1:${property}`,
      clipId: 'solid-1',
      property,
      label: property,
      min: 0,
      max: 1,
      message: { type: 'control-change', channel: 1, control: 20 },
    };
  }

  beforeEach(() => {
    clearMIDILiveValues();
    registerLiveSlotClipSource((sourceClipId) => (sourceClipId === 'solid-1' ? solid : null));
  });

  it('drives a clip that is not in the open timeline but plays on a live layer', () => {
    expect(applyMIDIParameterBindingValues([
      { binding: binding('effect.fx1.rfNoise'), value: 0.8 },
      { binding: binding('opacity'), value: 0.3 },
    ])).toEqual([]);
    expect(getMIDILiveValue('solid-1', 'effect.fx1.rfNoise', 0.2)).toBeCloseTo(0.8, 5);
    expect(getMIDILiveValue('solid-1', 'opacity', 1)).toBeCloseTo(0.3, 5);
    expect(resolveMIDIParameterCurrentValue(binding('opacity'), 0)).toBeCloseTo(0.3, 5);
  });

  it('leaves keyframed properties to their animation and reports clips no layer plays', () => {
    const keyed = { ...solid, keyframes: [{ id: 'k', clipId: solid.id, time: 0, property: 'opacity', value: 1, easing: 'linear' }] };
    registerLiveSlotClipSource(() => keyed as unknown as TimelineClip);
    expect(applyMIDIParameterBindingValues([{ binding: binding('opacity'), value: 0.3 }])).toEqual([]);
    expect(getMIDILiveValue('solid-1', 'opacity', 1)).toBeUndefined();

    registerLiveSlotClipSource(() => null);
    const missing = binding('opacity');
    expect(applyMIDIParameterBindingValues([{ binding: missing, value: 0.3 }])).toEqual([missing.id]);
  });
});
