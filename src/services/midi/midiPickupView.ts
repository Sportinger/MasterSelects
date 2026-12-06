// What the MIDI Controller picture shows for soft takeover (docs/Features/MIDI-Controller-Panel.md,
// "Pickup: where to move a knob"): per pickup binding, whether its knob has caught the parameter
// and where the parameter sits as a knob position (0..1 of the travel, Min/Max/Invert applied).
//
// A watch per control keeps a stable snapshot. It is refreshed at once when the pickup state
// changes (midiSlotScope: a knob caught its value, a slot became focused) and polled about 20 times
// per second while one of its bindings is still pending, for parameters that move on their own
// (keyframes, the slider, another binding). Only a watch whose snapshot changed wakes its listener,
// so the panel re-renders the marks of that one control, never the whole picture.

import type { MIDIParameterBinding } from '../../types/midi';
import { resolveParameterRange } from './midiParameterUtils';
import { resolveMIDIParameterCurrentValue } from './midiParameterValueResolvers';
import { resolveMIDISensitivity } from './midiSensitivity';
import { isMIDIPickupBinding, isMIDIPickupPending, subscribeMIDIPickup } from './midiSlotScope';

export interface MIDIPickupView {
  bindingId: string;
  /** The knob drives the parameter again (normal look). */
  pickedUp: boolean;
  /** Knob position 0..1 at which the knob catches the parameter; null when the value is unknown. */
  target: number | null;
  /** The parameter sits outside Min..Max: the knob catches it only at the end of its travel. */
  outOfRange: boolean;
}

export interface MIDIPickupWatch {
  subscribe: (listener: () => void) => () => void;
  getSnapshot: () => readonly MIDIPickupView[];
}

/** Poll interval for moving parameters while a pickup is pending. */
export const MIDI_PICKUP_POLL_MS = 50;
/** Snapshot resolution of the target (a quarter of one MIDI step). */
const TARGET_STEP = 1 / 508;

const NO_VIEWS: readonly MIDIPickupView[] = Object.freeze([]);

/**
 * A parameter value as a knob position 0..1: the inverse of the CC mapping
 * (min + cc / 127 * sensitivity * (max - min), Invert flips the signal). Clamped to the travel.
 */
export function toMIDIKnobPosition(
  binding: Pick<MIDIParameterBinding, 'min' | 'max' | 'invert' | 'currentValue' | 'sensitivity'>
    & Partial<Pick<MIDIParameterBinding, 'id' | 'message' | 'press' | 'gate'>>,
  parameterValue: number,
): { position: number; outOfRange: boolean } {
  const { min, max } = resolveParameterRange(binding as MIDIParameterBinding);
  const span = max - min;
  const raw = span > 0 ? (parameterValue - min) / span : 0;
  const clamped = Math.max(0, Math.min(1, raw));
  // Below 1x the knob's full travel does not cover the whole range.
  const travel = (binding.invert ? 1 - clamped : clamped) / resolveMIDISensitivity(binding);
  const outOfRange = raw < -TARGET_STEP || raw > 1 + TARGET_STEP || travel > 1 + TARGET_STEP;
  return { position: Math.min(1, travel), outOfRange };
}

/** Pickup view of one binding, read now. */
export function getMIDIPickupView(binding: MIDIParameterBinding): MIDIPickupView {
  const pickedUp = !isMIDIPickupPending(binding);
  const current = resolveMIDIParameterCurrentValue(binding, Number.NaN);
  if (!Number.isFinite(current)) return { bindingId: binding.id, pickedUp, target: null, outOfRange: false };
  const { position, outOfRange } = toMIDIKnobPosition(binding, current);
  return { bindingId: binding.id, pickedUp, target: Math.round(position / TARGET_STEP) * TARGET_STEP, outOfRange };
}

function sameViews(a: readonly MIDIPickupView[], b: readonly MIDIPickupView[]): boolean {
  return a.length === b.length && a.every((view, index) => {
    const other = b[index];
    return view.bindingId === other.bindingId && view.pickedUp === other.pickedUp
      && view.target === other.target && view.outOfRange === other.outOfRange;
  });
}

class PickupWatch {
  private readonly bindings: readonly MIDIParameterBinding[];
  snapshot: readonly MIDIPickupView[];
  listener: (() => void) | null = null;

  constructor(bindings: readonly MIDIParameterBinding[]) {
    this.bindings = bindings;
    this.snapshot = this.read();
  }

  private read(): readonly MIDIPickupView[] {
    return this.bindings.length === 0 ? NO_VIEWS : this.bindings.map(getMIDIPickupView);
  }

  get pending(): boolean {
    return this.snapshot.some((view) => !view.pickedUp);
  }

  /** Re-reads the views; true (and a new snapshot) when anything shown changed. */
  refresh(): boolean {
    const next = this.read();
    if (sameViews(next, this.snapshot)) return false;
    this.snapshot = next;
    return true;
  }
}

const activeWatches = new Set<PickupWatch>();
let frame: number | null = null;
let lastPollAt = Number.NEGATIVE_INFINITY;
let refreshNow = false;
let unsubscribePickup: (() => void) | null = null;

function refreshWatches(): void {
  for (const watch of [...activeWatches]) {
    if (watch.refresh()) watch.listener?.();
  }
}

function hasPendingWatch(): boolean {
  for (const watch of activeWatches) if (watch.pending) return true;
  return false;
}

function schedule(): void {
  if (frame !== null || activeWatches.size === 0) return;
  if (typeof globalThis.requestAnimationFrame !== 'function') {
    // No frames (tests, hidden contexts): pickup changes still refresh synchronously.
    if (refreshNow) {
      refreshNow = false;
      refreshWatches();
    }
    return;
  }
  frame = globalThis.requestAnimationFrame(tick);
}

function tick(now: number): void {
  frame = null;
  if (refreshNow || now - lastPollAt >= MIDI_PICKUP_POLL_MS) {
    refreshNow = false;
    lastPollAt = now;
    refreshWatches();
  }
  if (hasPendingWatch()) schedule();
}

function handlePickupChange(): void {
  refreshNow = true;
  schedule();
}

function stopWhenIdle(): void {
  if (activeWatches.size > 0) return;
  if (frame !== null && typeof globalThis.cancelAnimationFrame === 'function') globalThis.cancelAnimationFrame(frame);
  frame = null;
  refreshNow = false;
  unsubscribePickup?.();
  unsubscribePickup = null;
}

/**
 * A watch over the pickup bindings of one control (bindings without pickup are left out).
 * `getSnapshot` returns the same array until something shown changes (useSyncExternalStore).
 */
export function createMIDIPickupWatch(bindings: readonly MIDIParameterBinding[]): MIDIPickupWatch {
  const watch = new PickupWatch(bindings.filter(isMIDIPickupBinding));
  return {
    getSnapshot: () => watch.snapshot,
    subscribe: (listener) => {
      watch.listener = listener;
      activeWatches.add(watch);
      unsubscribePickup ??= subscribeMIDIPickup(handlePickupChange);
      // The state may have changed between the first read and the subscription.
      if (watch.refresh()) listener();
      schedule();
      return () => {
        if (watch.listener === listener) watch.listener = null;
        activeWatches.delete(watch);
        stopWhenIdle();
      };
    },
  };
}

if (import.meta.hot) {
  import.meta.hot.dispose(() => {
    activeWatches.clear();
    stopWhenIdle();
  });
}
