import type { MIDIParameterBinding } from '../../types/midi';
import { useMIDIStore } from '../../stores/midiStore';
import {
  applyMIDIParameterBindingValues,
  publishMIDILiveValueChange,
  type MIDIParameterWrite,
} from './midiParameterApplicators';
import { pruneMIDILiveValues } from './midiLiveValues';
import { resolveMIDIParameterCurrentValue } from './midiParameterValueResolvers';
import { resolveParameterRange } from './midiParameterUtils';
import { resolveMIDISensitivity } from './midiSensitivity';
import { isMIDIParameterBindingInScope, shouldApplyPickup } from './midiSlotScope';

const MIDI_PARAMETER_DAMPING_TIME_CONSTANT_MS = 90;
const MIDI_PARAMETER_DAMPING_MIN_EPSILON = 0.0001;
const MIDI_PARAMETER_DAMPING_FALLBACK_DELTA_MS = 1000 / 60;
const MIDI_PARAMETER_DAMPING_MAX_DELTA_MS = 50;

// One frame loop for all bindings. A message only records its target; the next animation frame
// steps every damped binding, takes the newest value of every undamped one and applies them all
// in one batch (midiParameterApplicators.applyMIDIParameterBindingValues). However many messages
// arrive, the editor sees at most one update per frame.
interface MIDIParameterFrameState {
  binding: MIDIParameterBinding;
  currentValue: number;
  targetValue: number;
}

const pendingMIDIParameterStates = new Map<string, MIDIParameterFrameState>();
let frameScheduled = false;
let frameId: number | null = null;
let lastFrameTimestamp: number | null = null;

function mapMIDIValueToParameter(binding: MIDIParameterBinding, midiValue: number): number {
  const signal = (Number.isFinite(midiValue) ? midiValue : 0) * resolveMIDISensitivity(binding);
  const safeMIDIValue = Math.max(0, Math.min(127, signal));
  const { min, max } = resolveParameterRange(binding);
  const normalizedValue = binding.invert ? 127 - safeMIDIValue : safeMIDIValue;
  return min + (normalizedValue / 127) * (max - min);
}

function resolveDampingEpsilon(binding: MIDIParameterBinding): number {
  const { min, max } = resolveParameterRange(binding);
  return Math.max(Math.abs(max - min) * 0.0005, MIDI_PARAMETER_DAMPING_MIN_EPSILON);
}

function getDampingStepFactor(deltaMs: number): number {
  const safeDeltaMs = !Number.isFinite(deltaMs) || deltaMs <= 0
    ? MIDI_PARAMETER_DAMPING_FALLBACK_DELTA_MS
    : Math.min(deltaMs, MIDI_PARAMETER_DAMPING_MAX_DELTA_MS);

  return Math.min(1, 1 - Math.exp(-safeDeltaMs / MIDI_PARAMETER_DAMPING_TIME_CONSTANT_MS));
}

function stopFrameLoop(): void {
  if (frameId !== null && typeof globalThis.cancelAnimationFrame === 'function') {
    globalThis.cancelAnimationFrame(frameId);
  }
  frameScheduled = false;
  frameId = null;
  lastFrameTimestamp = null;
}

export function cancelDampedMIDIParameterBinding(bindingId: string): void {
  pendingMIDIParameterStates.delete(bindingId);
  if (pendingMIDIParameterStates.size === 0) stopFrameLoop();
}

export function resetDampedMIDIParameterBindings(): void {
  pendingMIDIParameterStates.clear();
  stopFrameLoop();
}

function scheduleMIDIParameterFrame(): void {
  if (frameScheduled) return;
  frameScheduled = true;
  const id = globalThis.requestAnimationFrame(runMIDIParameterFrame);
  // A synchronous frame callback (test doubles) has already run and cleared the flag.
  if (frameScheduled) frameId = id;
}

function runMIDIParameterFrame(timestamp: number): void {
  frameScheduled = false;
  frameId = null;
  const deltaMs = lastFrameTimestamp === null ? 0 : Math.max(0, timestamp - lastFrameTimestamp);
  lastFrameTimestamp = timestamp;
  const stepFactor = getDampingStepFactor(deltaMs);

  const writes: MIDIParameterWrite[] = [];
  const settled: string[] = [];
  for (const [bindingId, state] of pendingMIDIParameterStates) {
    const epsilon = resolveDampingEpsilon(state.binding);
    const diff = state.targetValue - state.currentValue;
    const nextValue = !state.binding.damping || Math.abs(diff) <= epsilon
      ? state.targetValue
      : state.currentValue + diff * stepFactor;
    const done = Math.abs(state.targetValue - nextValue) <= epsilon;
    state.currentValue = done ? state.targetValue : nextValue;
    writes.push({ binding: state.binding, value: state.currentValue });
    if (done) settled.push(bindingId);
  }

  const missing = applyMIDIParameterBindingValues(writes);
  for (const bindingId of settled) pendingMIDIParameterStates.delete(bindingId);
  for (const bindingId of missing) pendingMIDIParameterStates.delete(bindingId);

  if (pendingMIDIParameterStates.size > 0) scheduleMIDIParameterFrame();
  else lastFrameTimestamp = null;
}

export async function triggerMIDIParameterBinding(
  binding: MIDIParameterBinding,
  midiValue: number
): Promise<void> {
  // A knob of a slot that is not focused does nothing (also when a caller skips the dispatcher).
  if (!isMIDIParameterBindingInScope(binding)) return;
  const value = mapMIDIValueToParameter(binding, midiValue);
  if (binding.pickup && !shouldApplyPickup(binding, value, resolveMIDIParameterCurrentValue(binding, value))) return;

  if (typeof globalThis.requestAnimationFrame !== 'function') {
    pendingMIDIParameterStates.delete(binding.id);
    applyMIDIParameterBindingValues([{ binding, value }]);
    return;
  }

  const existingState = pendingMIDIParameterStates.get(binding.id);
  if (existingState) {
    existingState.binding = binding;
    existingState.targetValue = value;
    if (!binding.damping) existingState.currentValue = value;
  } else {
    pendingMIDIParameterStates.set(binding.id, {
      binding,
      targetValue: value,
      currentValue: binding.damping ? resolveMIDIParameterCurrentValue(binding, value) : value,
    });
  }
  scheduleMIDIParameterFrame();
}

// A removed binding (or another project's bindings) takes its live values with it: the
// parameter shows its stored value again.
const unsubscribeBindingPrune = useMIDIStore.subscribe(
  (state) => state.parameterBindings,
  (parameterBindings) => {
    for (const bindingId of pendingMIDIParameterStates.keys()) {
      if (!parameterBindings[bindingId]) pendingMIDIParameterStates.delete(bindingId);
    }
    if (pruneMIDILiveValues((bindingId) => Boolean(parameterBindings[bindingId]))) publishMIDILiveValueChange();
  },
);
if (import.meta.hot) import.meta.hot.dispose(unsubscribeBindingPrune);
