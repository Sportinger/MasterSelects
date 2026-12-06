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
//
// Slot Grid knobs (binding.slotScope) keep their values per slot composition: duplicated slot
// compositions share clip ids, so a value is stored under `<compositionId>/<clipId>` and applies
// only to that composition's clip (its live slot rig, or the editor while it shows that
// composition), on top of an unscoped value of the same clip id.

import type { Effect } from '../../types/effects';
import type { ClipTransform } from '../../types/timelineCore';

interface MIDILiveValueEntry {
  value: number;
  /** The stored value this live value overrides. A different stored value means a newer write. */
  base: number;
  bindingId: string;
}

interface MIDILiveValueRuntime {
  /** Entries per live key: the clip id, or `<compositionId>/<clipId>` for a slot knob. */
  clips: Map<string, Map<string, MIDILiveValueEntry>>;
  /** Clip id of every scoped live key. */
  scopedClipIds: Map<string, string>;
  clipRevisions: Map<string, number>;
  revision: number;
  listeners: Set<() => void>;
  notifyScheduled: boolean;
  /** Composition the editor timeline shows (its scoped values apply to editor clips). */
  editorScope: (() => string | null) | null;
}

// Shared across module reloads (Vite HMR): the MIDI commands and the timeline store must read and
// write one overlay, not one per module instance.
const RUNTIME_KEY = Symbol.for('masterselects.midiLiveValues');
const globalRecord = globalThis as typeof globalThis & { [RUNTIME_KEY]?: MIDILiveValueRuntime };
const runtime: MIDILiveValueRuntime = globalRecord[RUNTIME_KEY] ??= {
  clips: new Map(),
  scopedClipIds: new Map(),
  clipRevisions: new Map(),
  revision: 0,
  listeners: new Set(),
  notifyScheduled: false,
  editorScope: null,
};
// A runtime created by an older module version (HMR) lacks the newer fields.
runtime.scopedClipIds ??= new Map();
runtime.editorScope ??= null;

/** Live key of a clip: the clip id, or `<compositionId>/<clipId>` for a value of one slot composition. */
export function getMIDILiveValueKey(clipId: string, scope?: string | null): string {
  return scope ? `${scope}/${clipId}` : clipId;
}

/** Registered by the MIDI applicators: the composition the editor timeline shows. */
export function registerMIDILiveEditorScope(source: (() => string | null) | null): void {
  runtime.editorScope = source;
}

/** Scope of editor clips; only asked while scoped values exist. */
function resolveEditorScope(): string | null {
  return runtime.scopedClipIds.size > 0 ? runtime.editorScope?.() ?? null : null;
}

function clipIdOfKey(key: string): string {
  return runtime.scopedClipIds.get(key) ?? key;
}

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

/** A live key changed: panels follow the plain clip id, scoped or not. */
function bumpClip(key: string): void {
  const clipId = clipIdOfKey(key);
  runtime.revision += 1;
  runtime.clipRevisions.set(clipId, (runtime.clipRevisions.get(clipId) ?? 0) + 1);
}

function deleteKey(key: string): void {
  runtime.clips.delete(key);
  runtime.scopedClipIds.delete(key);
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

/**
 * Set a live value; returns whether anything the renderer reads changed. `scope`: the slot
 * composition the value belongs to (a slot knob), or none (every clip with this id).
 */
export function setMIDILiveValue(
  clipId: string,
  property: string,
  value: number,
  base: number,
  bindingId: string,
  scope?: string | null,
): boolean {
  if (!Number.isFinite(value) || !Number.isFinite(base)) return false;
  const key = getMIDILiveValueKey(clipId, scope);
  let entries = runtime.clips.get(key);
  const existing = entries?.get(property);
  if (existing && existing.value === value && existing.base === base) {
    existing.bindingId = bindingId;
    return false;
  }
  if (!entries) {
    entries = new Map();
    runtime.clips.set(key, entries);
    if (key !== clipId) runtime.scopedClipIds.set(key, clipId);
  }
  entries.set(property, { value, base, bindingId });
  bumpClip(key);
  scheduleNotify();
  return true;
}

function readEntry(key: string, property: string, base: number): number | undefined {
  const entry = runtime.clips.get(key)?.get(property);
  return entry && entry.base === base ? entry.value : undefined;
}

/**
 * The live value that currently applies to a stored value, or undefined: the value of the
 * composition `scope` first, then the unscoped one.
 */
export function getMIDILiveValue(clipId: string, property: string, base: number, scope?: string | null): number | undefined {
  return (scope ? readEntry(getMIDILiveValueKey(clipId, scope), property, base) : undefined)
    ?? readEntry(clipId, property, base);
}

/** Whether live values exist (for one clip: unscoped, or of the composition `scope`). */
export function hasMIDILiveValues(clipId?: string, scope?: string | null): boolean {
  if (clipId === undefined) return runtime.clips.size > 0;
  return runtime.clips.has(clipId) || (Boolean(scope) && runtime.clips.has(getMIDILiveValueKey(clipId, scope)));
}

/**
 * A binding got a new id or scope ("S" on a slot knob): its live values move along, so the
 * parameter keeps its value instead of falling back to the stored one.
 */
export function rekeyMIDILiveValues(fromBindingId: string, toBindingId: string, scope?: string | null): boolean {
  let changed = false;
  for (const [key, entries] of [...runtime.clips]) {
    for (const [property, entry] of [...entries]) {
      if (entry.bindingId !== fromBindingId) continue;
      const clipId = clipIdOfKey(key);
      const targetKey = getMIDILiveValueKey(clipId, scope);
      entries.delete(property);
      let target = runtime.clips.get(targetKey);
      if (!target) {
        target = new Map();
        runtime.clips.set(targetKey, target);
        if (targetKey !== clipId) runtime.scopedClipIds.set(targetKey, clipId);
      }
      target.set(property, { ...entry, bindingId: toBindingId });
      bumpClip(targetKey);
      changed = true;
    }
    if (entries.size === 0) deleteKey(key);
  }
  if (changed) scheduleNotify();
  return changed;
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
    bumpClip(clipId);
    if (entries.size === 0) deleteKey(clipId);
  }
  if (changed) scheduleNotify();
  return changed;
}

export function clearMIDILiveValues(): boolean {
  if (runtime.clips.size === 0) return false;
  for (const key of runtime.clips.keys()) bumpClip(key);
  runtime.clips.clear();
  runtime.scopedClipIds.clear();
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

/**
 * Effects with live parameter values applied (the same array when none applies): the clip's
 * unscoped values, then those of the composition `scope` (default: the one the editor shows).
 */
export function applyMIDILiveValuesToEffects(clipId: string, effects: Effect[], scope: string | null = resolveEditorScope()): Effect[] {
  const plain = applyEffectEntries(runtime.clips.get(clipId), effects, effects);
  return scope ? applyEffectEntries(runtime.clips.get(getMIDILiveValueKey(clipId, scope)), plain, effects) : plain;
}

/** Applies entries onto `effects`; an entry counts while `stored` still holds its base value. */
function applyEffectEntries(entries: Map<string, MIDILiveValueEntry> | undefined, effects: Effect[], stored: Effect[]): Effect[] {
  if (!entries) return effects;
  let result: Effect[] | null = null;
  for (const [property, entry] of entries) {
    const target = parseMIDILiveEffectProperty(property);
    if (!target) continue;
    const list: Effect[] = result ?? effects;
    const index = list.findIndex((effect) => effect.id === target.effectId);
    if (index < 0) continue;
    if (stored[index]?.params[target.paramName] !== entry.base) continue;
    const effect = list[index];
    result ??= [...effects];
    result[index] = { ...effect, params: { ...effect.params, [target.paramName]: entry.value } };
  }
  return result ?? effects;
}

/** A transform with live values applied (the same object when none applies); scopes as for effects. */
export function applyMIDILiveValuesToTransform<T extends ClipTransform>(
  clipId: string,
  transform: T,
  scope: string | null = resolveEditorScope(),
): T {
  const plain = applyTransformEntries(runtime.clips.get(clipId), transform, transform);
  return scope ? applyTransformEntries(runtime.clips.get(getMIDILiveValueKey(clipId, scope)), plain, transform) : plain;
}

function applyTransformEntries<T extends ClipTransform>(entries: Map<string, MIDILiveValueEntry> | undefined, transform: T, stored: T): T {
  if (!entries) return transform;
  let result: T | null = null;
  for (const [property, entry] of entries) {
    if (!isMIDILiveTransformProperty(property)) continue;
    if (readMIDILiveTransformBase(stored, property) !== entry.base) continue;
    result ??= { ...transform };
    writeTransformValue(result, property, entry.value);
  }
  return result ?? transform;
}
