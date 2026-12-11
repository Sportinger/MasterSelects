/**
 * Shared text fields: text that several people type in at the same time (Yjs), beside the plain value everybody
 * else reads. Pure data and the registry of fields; the Yjs code itself lives in yjsTextEngine.ts and loads on demand.
 */
import type { EntityKey, JsonValue } from '../../services/project/repository/contracts';
import { contentPrint, isObject } from '../operations/aggregate';
import { isClipKey } from '../operations/timelineState';
import type { OperationPath } from '../protocol';

/**
 * The merge state of one text field, stored next to its plain text. `print` is the print of the text the state
 * holds: when the plain text no longer matches it, someone replaced the text without typing (an older editor, an
 * assistant tool) and the state is stale. `vector` (client, clock pairs) identifies the state without its bytes.
 */
export interface SharedTextState {
  epoch: string;
  print: string;
  vector: [number, number][];
  /** Yjs update (v1) of the whole document, base64. */
  state: string;
  /** Set when a size snapshot started this epoch. */
  compacted?: TextSnapshot;
}

/** Where an epoch that a size snapshot started came from. */
export interface TextSnapshot {
  /** The epoch it continues. */
  from: string;
  /** Creation time of the operation that took the snapshot (its author's clock, the same on every replica). */
  at: number;
  /**
   * The whole state of `from` when the snapshot was taken. An editor whose typing of that epoch had not been placed
   * yet lays it on again from here (textSessions.ts). Dropped by the first step made `TEXT_COMPACTION.keepPreviousMs`
   * after the snapshot; typing of the old epoch that arrives later is lost with a notice.
   */
  previous?: string;
}

/** One kind of text that can be typed in together. New kinds are one more entry, not a copy of the code. */
export interface SharedTextField {
  id: string;
  /** Whether objects under this key carry the field. */
  matches(entity: EntityKey): boolean;
  /** Where the plain text is. */
  text: OperationPath;
  /** Where its merge state is, a sibling of the text. */
  state: OperationPath;
  /**
   * A value the editor makes from the text on every input (a clip's name from the text's start). Under the text rules
   * it is not sent as a value of its own, which would replace what the others typed meanwhile: every replica makes it
   * from the merged text, as long as it still follows the text (a name set by hand stays).
   */
  follower?: TextFollower;
}
export interface TextFollower {
  path: OperationPath;
  /** The value for `text` in `owner` (the object that holds the field), or null where it does not follow the text. */
  of(owner: JsonValue, text: string): string | null;
}

/** Where the text of a text clip is. */
export const CLIP_TEXT_PATH: OperationPath = ['textProperties', 'text'];
/** Where the text of a 3D text clip is. */
export const CLIP_TEXT_3D_PATH: OperationPath = ['text3DProperties', 'text'];
/** The name of a text clip: the start of its text (textClipSlice.updateTextProperties); a caption keeps its name. */
const TEXT_CLIP_NAME: TextFollower = {
  path: ['name'],
  of: (owner, text) => (isObject(owner) && owner.captionProperties ? null : text.substring(0, 20) || 'Text'),
};
/** The name of a 3D text clip (meshClipSlice.updateText3DProperties). */
const TEXT_3D_CLIP_NAME: TextFollower = { path: ['name'], of: (_owner, text) => text.trim().slice(0, 30) || '3D Text' };
export const SHARED_TEXT_FIELDS: readonly SharedTextField[] = [
  { id: 'text-clip', matches: isClipKey, text: CLIP_TEXT_PATH, state: ['textProperties', 'textCrdt'], follower: TEXT_CLIP_NAME },
  {
    id: 'text-3d-clip',
    matches: isClipKey,
    text: CLIP_TEXT_3D_PATH,
    state: ['text3DProperties', 'textCrdt'],
    follower: TEXT_3D_CLIP_NAME,
  },
];

export const samePath = (a: OperationPath, b: OperationPath): boolean =>
  a.length === b.length && a.every((segment, index) => segment === b[index]);
function valueAt(root: JsonValue | undefined, path: OperationPath): JsonValue | undefined {
  let value = root;
  for (const segment of path) {
    if (typeof segment !== 'string' || !isObject(value) || !Object.hasOwn(value, segment)) return undefined;
    value = value[segment];
  }
  return value;
}
/** Whether the follower of `field` in `owner` is what the editor makes from `text`. */
export const followsText = (field: SharedTextField, owner: JsonValue | undefined, text: string): boolean =>
  !!field.follower && owner !== undefined && valueAt(owner, field.follower.path) === field.follower.of(owner, text);
/** The shared text field whose plain text is at `path`, or null. */
export function sharedTextField(entity: EntityKey, path: OperationPath): SharedTextField | null {
  return SHARED_TEXT_FIELDS.find(field => field.matches(entity) && samePath(field.text, path)) ?? null;
}
/** Whether `path` is (inside) the merge state of a shared text field. Only `text` steps write there. */
export function isSharedTextState(entity: EntityKey, path: OperationPath): boolean {
  return SHARED_TEXT_FIELDS.some(
    field => field.matches(entity) && path.length >= field.state.length && samePath(field.state, path.slice(0, field.state.length)),
  );
}

/** `value` of an object under `entity` without the merge states of its shared text fields. */
export function withoutTextStates(entity: EntityKey, value: JsonValue): JsonValue {
  let result = value;
  for (const field of SHARED_TEXT_FIELDS) if (field.matches(entity)) result = removeAt(result, field.state);
  return result;
}
function removeAt(value: JsonValue, path: OperationPath): JsonValue {
  const [segment, ...rest] = path;
  if (typeof segment !== 'string' || !isObject(value) || !Object.hasOwn(value, segment)) return value;
  const copy = { ...value };
  if (rest.length) copy[segment] = removeAt(value[segment]!, rest);
  else delete copy[segment];
  return copy;
}

export const textPrint = (text: string): string => contentPrint(`text\n${text}`);
/** Epoch of a state seeded from `text`. Every replica derives the same one from the same ordered state. */
export const seedEpoch = (previous: string | null, text: string): string =>
  contentPrint(`text-epoch\n${previous ?? ''}\n${text}`);

/** A stored merge state, or null when it is missing or not one (a damaged file is treated like a missing state). */
export function readSharedTextState(value: JsonValue | undefined): SharedTextState | null {
  if (!isObject(value)) return null;
  const { epoch, print, vector, state, compacted } = value;
  if (typeof epoch !== 'string' || typeof print !== 'string' || typeof state !== 'string') return null;
  if (
    !Array.isArray(vector) ||
    !vector.every(pair => Array.isArray(pair) && pair.length === 2 && pair.every(part => Number.isSafeInteger(part)))
  )
    return null;
  const snapshot = readSnapshot(compacted);
  if (compacted !== undefined && !snapshot) return null;
  return { epoch, print, vector: vector as [number, number][], state, ...(snapshot ? { compacted: snapshot } : {}) };
}
function readSnapshot(value: JsonValue | undefined): TextSnapshot | null {
  if (!isObject(value)) return null;
  const { from, at, previous } = value;
  if (typeof from !== 'string' || typeof at !== 'number' || (previous !== undefined && typeof previous !== 'string'))
    return null;
  return { from, at, ...(previous === undefined ? {} : { previous }) };
}

/** The state is valid for this plain text. A stale one is replaced by a new seed, never merged. */
export const matchesText = (state: SharedTextState | null, text: string): state is SharedTextState =>
  state !== null && state.print === textPrint(text);

/** Digest form: the state without its bytes, which two Yjs versions may encode differently for equal content. */
export function digestForm(state: SharedTextState): JsonValue {
  const { state: _bytes, compacted, ...rest } = state;
  const snapshot = compacted && { from: compacted.from, at: compacted.at, kept: compacted.previous !== undefined };
  return { ...rest, ...(snapshot ? { compacted: snapshot } : {}) } as unknown as JsonValue;
}
const STATE_NAMES = new Set(SHARED_TEXT_FIELDS.map(field => field.state.at(-1)));
/**
 * `value` with every merge state in digest form, for the state digest: equal text, epoch and Yjs state vector
 * count as equal content even when another Yjs version encoded the bytes differently. Copies only what it changes.
 */
export function digestValue(value: JsonValue): JsonValue {
  if (Array.isArray(value)) {
    const items = value.map(digestValue);
    return items.some((item, index) => item !== value[index]) ? items : value;
  }
  if (!isObject(value)) return value;
  let copy: Record<string, JsonValue> | null = null;
  for (const [key, child] of Object.entries(value)) {
    const shared = STATE_NAMES.has(key) ? readSharedTextState(child) : null,
      next = shared ? digestForm(shared) : digestValue(child);
    if (next === child) continue;
    copy ??= { ...value };
    copy[key] = next;
  }
  return copy ?? value;
}

/**
 * A state is snapshot (a new epoch seeded from its text) once it is larger than this and much larger than its text:
 * Yjs keeps a small record of every deleted run. Measured on simulated typing (docs/Features/Collaboration-Protocol.md):
 * 8 to 18 bytes per character of text. These numbers are part of the text rules: every replica of a room must use
 * the same ones, so changing them needs a new rules version. Only tests lower them, for one process.
 */
export const TEXT_COMPACTION = { bytes: 32 * 1024, ratio: 8, keepPreviousMs: 30 * 24 * 60 * 60 * 1000 };
