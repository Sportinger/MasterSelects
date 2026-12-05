// Live values of MIDI-driven parameters: a runtime overlay over the project.
//
// A controller (a knob, the Live Notes analysis) sends up to ~50 values per second per control.
// Writing each one into the timeline store was a full project mutation: a new clips array, a
// repository revision with the clip re-encoded, an undo step and a re-render of every subscriber.
// With 13 damped bindings on 4K effect clips the editor dropped to about one frame per second.
//
// Static effect parameters, opacity and transform values (no keyframes, not recording) now live
// here instead. `getInterpolatedEffects` and `getInterpolatedTransform` apply them on top of the
// stored base values, before keyframe evaluation, exactly where a stored value would be read. The
// project keeps the owner's base values: nothing is saved, nothing enters undo, and a reload shows
// the stored values again, as with a live controller.
//
// Each entry remembers the base value it was set against. When the stored value changes (the
// slider, undo, a preset, an AI tool), the entry no longer matches and is ignored: the newest
// write wins without every write path having to know about MIDI. A controller that keeps sending
// takes over again with its next value.

import type { Effect } from '../../types/effects';
import type { ClipTransform } from '../../types/timelineCore';

interface MIDILiveValueEntry {
  value: number;
  /** The stored value this live value overrides. A different stored value means a newer write. */
  base: number;
  bindingId: string;
}

interface MIDILiveValueRuntime {
  clips: Map<string, Map<string, MIDILiveValueEntry>>;
  clipRevisions: Map<string, number>;
  revision: number;
  listeners: Set<() => void>;
  notifyScheduled: boolean;
}

// Shared across module reloads (Vite HMR): the MIDI commands and the timeline store must read and
// write one overlay, not one per module instance.
const RUNTIME_KEY = Symbol.for('masterselects.midiLiveValues');
const globalRecord = globalThis as typeof globalThis & { [RUNTIME_KEY]?: MIDILiveValueRuntime };
const runtime: MIDILiveValueRuntime = globalRecord[RUNTIME_KEY] ??= {
  clips: new Map(),
  clipRevisions: new Map(),
  revision: 0,
  listeners: new Set(),
  notifyScheduled: false,
};

const TRANSFORM_PROPERTY_PATTERN = /^(?:opacity|(?:position|rotation|anchor)\.[xyz]|scale\.(?:x|y|z|all))$/u;

export function isMIDILiveTransformProperty(property: string): boolean {
  return TRANSFORM_PROPERTY_PATTERN.test(property);
}

/** `effect.<effectId>.<param>` with a plain parameter name, or null. */
export function parseMIDILiveEffectProperty(property: string): { effectId: string; paramName: string } | null {
  if (!property.startsWith('effect.')) return null;
  const parts = property.split('.');
  if (parts.length !== 3 || !parts[1] || !parts[2]) return null;
  return { effectId: parts[1], paramName: parts[2] };
}

type TransformLike = Partial<Pick<ClipTransform, 'opacity' | 'position' | 'anchor' | 'scale' | 'rotation'>> | undefined;

/** The stored transform value a live value overrides (defaults as in DEFAULT_TRANSFORM). */
export function readMIDILiveTransformBase(transform: TransformLike, property: string): number {
  if (property === 'opacity') return transform?.opacity ?? 1;
  const [group, axis] = property.split('.');
  if (group === 'position') return transform?.position?.[axis as 'x' | 'y' | 'z'] ?? 0;
  if (group === 'anchor') return transform?.anchor?.[axis as 'x' | 'y' | 'z'] ?? 0;
  if (group === 'rotation') return transform?.rotation?.[axis as 'x' | 'y' | 'z'] ?? 0;
  if (group === 'scale') return transform?.scale?.[axis as 'x' | 'y' | 'z' | 'all'] ?? 1;
  return Number.NaN;
}

function writeTransformValue(transform: ClipTransform, property: string, value: number): void {
  if (property === 'opacity') {
    transform.opacity = value;
    return;
  }
  const [group, axis] = property.split('.');
  if (group === 'position') transform.position = { ...transform.position, [axis]: value };
  else if (group === 'rotation') transform.rotation = { ...transform.rotation, [axis]: value };
  else if (group === 'scale') transform.scale = { ...transform.scale, [axis]: value };
  else if (group === 'anchor') transform.anchor = { ...(transform.anchor ?? { x: 0, y: 0, z: 0 }), [axis]: value };
}

function bumpClip(clipId: string): void {
  runtime.revision += 1;
  runtime.clipRevisions.set(clipId, (runtime.clipRevisions.get(clipId) ?? 0) + 1);
}

function notifyListeners(): void {
  runtime.notifyScheduled = false;
  for (const listener of [...runtime.listeners]) listener();
}

/** Listeners hear at most one notification per animation frame. */
function scheduleNotify(): void {
  if (runtime.notifyScheduled || runtime.listeners.size === 0) return;
  runtime.notifyScheduled = true;
  if (typeof globalThis.requestAnimationFrame === 'function') globalThis.requestAnimationFrame(notifyListeners);
  else setTimeout(notifyListeners, 0);
}

/** Set a live value; returns whether anything the renderer reads changed. */
export function setMIDILiveValue(clipId: string, property: string, value: number, base: number, bindingId: string): boolean {
  if (!Number.isFinite(value) || !Number.isFinite(base)) return false;
  let entries = runtime.clips.get(clipId);
  const existing = entries?.get(property);
  if (existing && existing.value === value && existing.base === base) {
    existing.bindingId = bindingId;
    return false;
  }
  if (!entries) {
    entries = new Map();
    runtime.clips.set(clipId, entries);
  }
  entries.set(property, { value, base, bindingId });
  bumpClip(clipId);
  scheduleNotify();
  return true;
}

/** The live value that currently applies to a stored value, or undefined. */
export function getMIDILiveValue(clipId: string, property: string, base: number): number | undefined {
  const entry = runtime.clips.get(clipId)?.get(property);
  return entry && entry.base === base ? entry.value : undefined;
}

export function hasMIDILiveValues(clipId?: string): boolean {
  return clipId === undefined ? runtime.clips.size > 0 : runtime.clips.has(clipId);
}

/** Drop live values whose binding no longer exists (removed binding, other project). */
export function pruneMIDILiveValues(isBindingAlive: (bindingId: string) => boolean): boolean {
  let changed = false;
  for (const [clipId, entries] of runtime.clips) {
    let clipChanged = false;
    for (const [property, entry] of entries) {
      if (isBindingAlive(entry.bindingId)) continue;
      entries.delete(property);
      clipChanged = true;
    }
    if (!clipChanged) continue;
    changed = true;
    if (entries.size === 0) runtime.clips.delete(clipId);
    bumpClip(clipId);
  }
  if (changed) scheduleNotify();
  return changed;
}

export function clearMIDILiveValues(): boolean {
  if (runtime.clips.size === 0) return false;
  for (const clipId of runtime.clips.keys()) bumpClip(clipId);
  runtime.clips.clear();
  scheduleNotify();
  return true;
}

/** Changes whenever any live value changes (render caches compare it). */
export function getMIDILiveValueRevision(): number {
  return runtime.revision;
}

/** Changes whenever a live value of this clip changes (panels compare it). */
export function getMIDILiveClipRevision(clipId: string): number {
  return runtime.clipRevisions.get(clipId) ?? 0;
}

export function subscribeMIDILiveValues(listener: () => void): () => void {
  runtime.listeners.add(listener);
  return () => {
    runtime.listeners.delete(listener);
  };
}

/** Effects with live parameter values applied (the same array when none applies). */
export function applyMIDILiveValuesToEffects(clipId: string, effects: Effect[]): Effect[] {
  const entries = runtime.clips.get(clipId);
  if (!entries) return effects;
  let result: Effect[] | null = null;
  for (const [property, entry] of entries) {
    const target = parseMIDILiveEffectProperty(property);
    if (!target) continue;
    const list: Effect[] = result ?? effects;
    const index = list.findIndex((effect) => effect.id === target.effectId);
    if (index < 0) continue;
    const effect = list[index];
    if (effect.params[target.paramName] !== entry.base) continue;
    result ??= [...effects];
    result[index] = { ...effect, params: { ...effect.params, [target.paramName]: entry.value } };
  }
  return result ?? effects;
}

/** A transform with live values applied (the same object when none applies). */
export function applyMIDILiveValuesToTransform<T extends ClipTransform>(clipId: string, transform: T): T {
  const entries = runtime.clips.get(clipId);
  if (!entries) return transform;
  let result: T | null = null;
  for (const [property, entry] of entries) {
    if (!isMIDILiveTransformProperty(property)) continue;
    if (readMIDILiveTransformBase(transform, property) !== entry.base) continue;
    result ??= { ...transform };
    writeTransformValue(result, property, entry.value);
  }
  return result ?? transform;
}
