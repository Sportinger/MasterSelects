/**
 * The deterministic rule for `text` steps. Every replica applies the same steps in the same order and reaches the
 * same text and state; a Yjs update merges with everything typed in the same epoch, whatever order they came in.
 */
import type { JsonValue } from '../../services/project/repository/contracts';
import { isObject, type JsonObject } from '../operations/aggregate';
import type { OperationPath, TextStep } from '../protocol';
import {
  TEXT_COMPACTION,
  matchesText,
  readSharedTextState,
  followsText,
  seedEpoch,
  sharedTextField,
  type SharedTextState,
} from './sharedText';
import { textEngine, type TextEngine } from './textEngine';

/** Why a `text` step had no effect. `compacted`: a size snapshot came first; the author's editor types it in again. */
export type TextStepLoss = 'deleted' | 'changed' | 'compacted';

export function readAt(root: JsonValue, path: OperationPath): JsonValue | undefined {
  let value: JsonValue | undefined = root;
  for (const segment of path) {
    if (typeof segment !== 'string' || !isObject(value)) return undefined;
    value = Object.hasOwn(value, segment) ? value[segment] : undefined;
  }
  return value;
}
function writeAt(root: JsonValue, path: OperationPath, value: JsonValue): JsonValue {
  const [segment, ...rest] = path;
  if (segment === undefined) return value;
  if (typeof segment !== 'string' || segment === '__proto__' || !isObject(root))
    throw new TypeError('A shared text field must sit in plain objects');
  return { ...(root as JsonObject), [segment]: writeAt(root[segment] ?? {}, rest, value) };
}

const readable = new Map<string, boolean>();
/** A stored state that matches the plain text and whose bytes hold exactly that text. Cached: it is read often. */
export function validState(engine: TextEngine, stored: SharedTextState | null, text: string): SharedTextState | null {
  if (!matchesText(stored, text)) return null;
  let ok = readable.get(stored.state);
  if (ok === undefined) {
    ok = engine.read(stored) !== null;
    readable.set(stored.state, ok);
    if (readable.size > 64) readable.delete(readable.keys().next().value!);
  }
  return ok ? stored : null;
}

const utf8Length = (text: string): number => new TextEncoder().encode(text).length;
/** Whether a state is snapshot into a new epoch: large, and mostly records of deleted text. */
export function needsCompaction(state: SharedTextState, text: string): boolean {
  const bytes = Math.floor((state.state.length * 3) / 4);
  return bytes > TEXT_COMPACTION.bytes && bytes > TEXT_COMPACTION.ratio * Math.max(1, utf8Length(text));
}

/**
 * The value of the object after the step, or why the step was lost. Throws a TypeError for a malformed step,
 * which rejects the operation identically everywhere.
 */
export function applyTextStep(
  value: JsonValue,
  step: TextStep,
  createdAt: number,
): { value: JsonValue } | { lost: TextStepLoss } {
  const field = sharedTextField(step.entity, step.path);
  if (!field || typeof step.epoch !== 'string' || typeof step.update !== 'string')
    throw new TypeError('Not a shared text field');
  const text = readAt(value, field.text);
  if (typeof text !== 'string') return { lost: 'deleted' };
  const engine = textEngine();
  // Not loaded where it must be: stop here rather than let this device's copy differ from everybody else's.
  if (!engine) throw new Error('Shared text arrived before its engine was loaded (loadTextEngine)');
  const stored = readSharedTextState(readAt(value, field.state)),
    valid = validState(engine, stored, text),
    epoch = valid ? valid.epoch : seedEpoch(stored?.epoch ?? null, text);
  if (step.epoch !== epoch) {
    const snapshot = valid?.compacted;
    // Typing of the epoch before a size snapshot is laid on again by its author, as long as the old state is kept.
    return { lost: snapshot?.from === step.epoch && snapshot.previous !== undefined ? 'compacted' : 'changed' };
  }
  let next = engine.apply(valid ?? engine.seed(text, epoch), step.update);
  const snapshot = next.state.compacted;
  if (snapshot?.previous !== undefined && createdAt - snapshot.at > TEXT_COMPACTION.keepPreviousMs)
    next = { ...next, state: { ...next.state, compacted: { from: snapshot.from, at: snapshot.at } } };
  if (needsCompaction(next.state, next.text)) {
    const compacted = { from: next.state.epoch, at: createdAt, previous: next.state.state };
    next = { state: engine.seed(next.text, seedEpoch(next.state.epoch, next.text), compacted), text: next.text };
  }
  let result = writeAt(writeAt(value, field.text, next.text), field.state, next.state as unknown as JsonValue);
  // The clip name that follows the text follows the merged text, the same on every replica.
  if (field.follower && followsText(field, value, text)) {
    const follower = field.follower.of(value, next.text);
    if (follower !== null) result = writeAt(result, field.follower.path, follower);
  }
  return { value: result };
}
