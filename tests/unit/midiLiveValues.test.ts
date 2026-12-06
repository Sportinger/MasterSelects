import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useTimelineStore } from '../../src/stores/timeline';
import { useMIDIStore } from '../../src/stores/midiStore';
import { resetDampedMIDIParameterBindings, triggerMIDIParameterBinding } from '../../src/services/midi/midiCommands';
import { dispatchMIDIInputMessage } from '../../src/services/midi/midiInputDispatcher';
import {
  applyMIDILiveValuesToEffects,
  applyMIDILiveValuesToTransform,
  clearMIDILiveValues,
  getMIDILiveValue,
  getMIDILiveValueRevision,
  setMIDILiveValue,
} from '../../src/services/midi/midiLiveValues';
import type { Effect } from '../../src/types/effects';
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

function effectClip(id: string, effectId: string): TimelineClip {
  return {
    id,
    trackId: 'track-1',
    startTime: 0,
    duration: 10,
    transform: TRANSFORM,
    effects: [{ id: effectId, name: 'Analog Signal Lab', type: 'analog-signal-lab', enabled: true, params: { lumaBandwidth: 0.72, rfNoise: 0.22 } } as Effect],
  } as unknown as TimelineClip;
}

function ccBinding(clipId: string, property: string, control: number, extra: Partial<MIDIParameterBinding> = {}): MIDIParameterBinding {
  return {
    id: `parameter:${clipId}:${property}`,
    clipId,
    property,
    label: property,
    min: 0,
    max: 1,
    message: { type: 'control-change', channel: 16, control },
    ...extra,
  };
}

describe('MIDI live values', () => {
  const originalRequestAnimationFrame = globalThis.requestAnimationFrame;
  const originalCancelAnimationFrame = globalThis.cancelAnimationFrame;
  let frameCallbacks: FrameRequestCallback[];

  const runFrames = (count: number, startMs = 0) => {
    for (let i = 0; i < count && frameCallbacks.length > 0; i += 1) {
      const pending = frameCallbacks.splice(0);
      for (const callback of pending) callback(startMs + i * 16);
    }
  };

  beforeEach(() => {
    frameCallbacks = [];
    globalThis.requestAnimationFrame = vi.fn((callback: FrameRequestCallback) => {
      frameCallbacks.push(callback);
      return frameCallbacks.length;
    });
    globalThis.cancelAnimationFrame = vi.fn();
    useTimelineStore.setState({
      clips: [effectClip('clip-a', 'fx-a'), effectClip('clip-b', 'fx-b')],
      tracks: [{ id: 'track-1', name: 'Video 1', type: 'video', height: 60, muted: false, visible: true, solo: false }],
      clipKeyframes: new Map(),
      keyframeRecordingEnabled: new Set(),
      playheadPosition: 1,
      isExporting: false,
    } as unknown as Partial<TimelineState>);
    useMIDIStore.setState({ parameterBindings: {}, learnTarget: null, lastMessage: null, activeMappingIds: {} });
  });

  afterEach(() => {
    resetDampedMIDIParameterBindings();
    clearMIDILiveValues();
    useMIDIStore.setState({ parameterBindings: {}, learnTarget: null, lastMessage: null, activeMappingIds: {} });
    globalThis.requestAnimationFrame = originalRequestAnimationFrame;
    globalThis.cancelAnimationFrame = originalCancelAnimationFrame;
    vi.restoreAllMocks();
  });

  it('applies live values over stored effect parameters and transforms, and ignores them once the stored value changes', () => {
    const effects = (useTimelineStore.getState().clips[0].effects);
    expect(setMIDILiveValue('clip-a', 'effect.fx-a.lumaBandwidth', 0.1, 0.72, 'b1')).toBe(true);
    expect(setMIDILiveValue('clip-a', 'scale.y', 1.5, 1, 'b2')).toBe(true);
    expect(setMIDILiveValue('clip-a', 'scale.y', 1.5, 1, 'b2')).toBe(false);

    const live = applyMIDILiveValuesToEffects('clip-a', effects);
    expect(live[0].params.lumaBandwidth).toBe(0.1);
    expect(live[0].params.rfNoise).toBe(0.22);
    expect(effects[0].params.lumaBandwidth).toBe(0.72);
    expect(applyMIDILiveValuesToTransform('clip-a', TRANSFORM).scale).toEqual({ x: 1, y: 1.5 });
    expect(TRANSFORM.scale).toEqual({ x: 1, y: 1 });

    // A newer stored value (slider, undo, preset) wins over an older live value.
    const edited = [{ ...effects[0], params: { ...effects[0].params, lumaBandwidth: 0.5 } }];
    expect(applyMIDILiveValuesToEffects('clip-a', edited)[0].params.lumaBandwidth).toBe(0.5);
    expect(applyMIDILiveValuesToEffects('clip-b', effects)).toBe(effects);
  });

  it('shows live values through the store interpolation but not in an export', () => {
    setMIDILiveValue('clip-a', 'effect.fx-a.lumaBandwidth', 0.1, 0.72, 'b1');
    setMIDILiveValue('clip-a', 'opacity', 0.25, 1, 'b2');
    const state = useTimelineStore.getState();
    expect(state.getInterpolatedEffects('clip-a', 1)[0].params.lumaBandwidth).toBe(0.1);
    expect(state.getInterpolatedTransform('clip-a', 1).opacity).toBe(0.25);

    useTimelineStore.setState({ isExporting: true });
    expect(useTimelineStore.getState().getInterpolatedEffects('clip-a', 1)[0].params.lumaBandwidth).toBe(0.72);
    expect(useTimelineStore.getState().getInterpolatedTransform('clip-a', 1).opacity).toBe(1);
  });

  it('runs all bindings in one frame loop with no project writes', async () => {
    const bindings = [
      ccBinding('clip-a', 'effect.fx-a.lumaBandwidth', 20, { damping: true }),
      ccBinding('clip-a', 'effect.fx-a.rfNoise', 21, { damping: true }),
      ccBinding('clip-b', 'effect.fx-b.lumaBandwidth', 22),
      ccBinding('clip-b', 'scale.y', 23, { min: 0.5, max: 2, damping: true }),
    ];
    for (const binding of bindings) useMIDIStore.getState().setParameterBinding(binding);
    const timelineListener = vi.fn();
    const unsubscribe = useTimelineStore.subscribe(timelineListener);
    const clipsBefore = useTimelineStore.getState().clips;

    for (let burst = 0; burst < 5; burst += 1) {
      for (const [index] of bindings.entries()) dispatchMIDIInputMessage([0xbf, 20 + index, 127 - burst]);
    }
    expect(globalThis.requestAnimationFrame).toHaveBeenCalledTimes(1);
    runFrames(200);
    unsubscribe();

    expect(timelineListener).not.toHaveBeenCalled();
    expect(useTimelineStore.getState().clips).toBe(clipsBefore);
    expect(getMIDILiveValue('clip-a', 'effect.fx-a.lumaBandwidth', 0.72)).toBeCloseTo(123 / 127, 4);
    expect(getMIDILiveValue('clip-b', 'effect.fx-b.lumaBandwidth', 0.72)).toBeCloseTo(123 / 127, 4);
    expect(getMIDILiveValue('clip-b', 'scale.y', 1)).toBeCloseTo(0.5 + (123 / 127) * 1.5, 4);
    // Idle again: no frame stays scheduled.
    expect(frameCallbacks).toHaveLength(0);
  });

  it('drives every parameter on one CC with its own range and invert', () => {
    useMIDIStore.getState().setParameterBinding(ccBinding('clip-a', 'effect.fx-a.rfNoise', 20, { min: 0.2, max: 0.6 }));
    useMIDIStore.getState().setParameterBinding(ccBinding('clip-b', 'effect.fx-b.rfNoise', 20, { invert: true }));
    useMIDIStore.getState().setParameterBinding(ccBinding('clip-b', 'scale.y', 20, { min: 1, max: 3 }));

    dispatchMIDIInputMessage([0xbf, 20, 127]);
    runFrames(1);

    expect(getMIDILiveValue('clip-a', 'effect.fx-a.rfNoise', 0.22)).toBeCloseTo(0.6, 6);
    expect(getMIDILiveValue('clip-b', 'effect.fx-b.rfNoise', 0.22)).toBe(0);
    expect(getMIDILiveValue('clip-b', 'scale.y', 1)).toBeCloseTo(3, 6);
  });

  it('gates a note binding back to its minimum on Note-Off', () => {
    useMIDIStore.getState().setParameterBinding({
      ...ccBinding('clip-a', 'opacity', 0),
      message: { type: 'note', channel: 1, note: 60 },
      gate: true,
    });
    dispatchMIDIInputMessage([0x90, 60, 127]);
    runFrames(1);
    expect(getMIDILiveValue('clip-a', 'opacity', 1)).toBe(1);
    dispatchMIDIInputMessage([0x80, 60, 0]);
    runFrames(1);
    expect(getMIDILiveValue('clip-a', 'opacity', 1)).toBe(0);
  });

  it('writes keyframes when the property is recording, bundled once per frame', async () => {
    const addKeyframe = vi.fn();
    useTimelineStore.setState({
      keyframeRecordingEnabled: new Set(['clip-a:effect.fx-a.lumaBandwidth', 'clip-a:effect.fx-a.rfNoise']),
      addKeyframe,
    } as unknown as Partial<TimelineState>);

    await triggerMIDIParameterBinding(ccBinding('clip-a', 'effect.fx-a.lumaBandwidth', 20), 127);
    await triggerMIDIParameterBinding(ccBinding('clip-a', 'effect.fx-a.rfNoise', 21), 0);
    await triggerMIDIParameterBinding(ccBinding('clip-a', 'effect.fx-a.rfNoise', 21), 64);
    expect(addKeyframe).not.toHaveBeenCalled();
    runFrames(1);

    expect(addKeyframe).toHaveBeenCalledTimes(2);
    expect(addKeyframe).toHaveBeenCalledWith('clip-a', 'effect.fx-a.lumaBandwidth', 1);
    expect(addKeyframe).toHaveBeenCalledWith('clip-a', 'effect.fx-a.rfNoise', 64 / 127);
    expect(getMIDILiveValue('clip-a', 'effect.fx-a.lumaBandwidth', 0.72)).toBeUndefined();
  });

  it('drops the live value with its binding', async () => {
    const binding = ccBinding('clip-a', 'effect.fx-a.lumaBandwidth', 20);
    useMIDIStore.getState().setParameterBinding(binding);
    await triggerMIDIParameterBinding(binding, 0);
    runFrames(1);
    expect(getMIDILiveValue('clip-a', 'effect.fx-a.lumaBandwidth', 0.72)).toBe(0);
    const revision = getMIDILiveValueRevision();

    useMIDIStore.getState().removeParameterBinding(binding.id);

    expect(getMIDILiveValue('clip-a', 'effect.fx-a.lumaBandwidth', 0.72)).toBeUndefined();
    expect(getMIDILiveValueRevision()).toBeGreaterThan(revision);
    expect(useTimelineStore.getState().getInterpolatedEffects('clip-a', 1)[0].params.lumaBandwidth).toBe(0.72);
  });

  it('takes no value on a locked track', async () => {
    useTimelineStore.setState({
      tracks: [{ id: 'track-1', name: 'Video 1', type: 'video', height: 60, muted: false, visible: true, solo: false, locked: true }],
    } as unknown as Partial<TimelineState>);
    await triggerMIDIParameterBinding(ccBinding('clip-a', 'opacity', 7), 0);
    runFrames(1);
    expect(getMIDILiveValue('clip-a', 'opacity', 1)).toBeUndefined();
  });
});
