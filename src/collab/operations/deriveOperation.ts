import type { EntityDTO, EntityKey, JsonValue } from '../../services/project/repository/contracts';
import { entityKey } from '../../services/project/repository/domains/jsonBoundary';
import { canonicalJson } from '../../services/project/repository/segments/canonical';
import {
  COLLAB_RULES_VERSION,
  type ClipTiming,
  type OperationBody,
  type OperationPath,
  type OperationStep,
  type PlaceStep,
  type PlacementWitness,
  type RippleStep,
  type TextStep,
} from '../protocol';
import { SHARED_TEXT_FIELDS, followsText, isSharedTextState, samePath, sharedTextField, withoutTextStates } from '../text/sharedText';
import {
  isObject,
  readAggregate,
  rootKey,
  sameJson,
  type Aggregate,
  type EntityReader,
  type EntityWrite,
  type JsonObject,
} from './aggregate';
import { applyOperation, seenValue } from './applyOperation';
import { isIdentifiedList, itemId, stableIds } from './identifiedList';
import {
  TIME_EPSILON,
  TIMING_FIELDS,
  clipEnd,
  compositionOf,
  isClipKey,
  overlappingPairs,
  readClips,
  readTracks,
  sameTiming,
  timingOf,
  type PlacedClip,
} from './timelineState';

export interface OperationMeta {
  label: string;
  source: string;
  createdAt: number;
  undoes?: string;
  /** Rules of the room; COLLAB_RULES_VERSION when absent. */
  rules?: number;
  /**
   * Turns a change of a shared text field into a `text` step (rules 2), or null for a plain `set`. Where it is
   * given, merge states are never written by steps: only `text` steps change them.
   */
  text?: TextStepMaker;
}
export type TextStepMaker = (entity: EntityKey, path: OperationPath, before: string, after: string) => TextStep | null;
export interface DerivedOperation {
  body: OperationBody;
  /** False when the timeline intent could not be expressed exactly, so clip times are sent as plain values. */
  intentful: boolean;
}
const isMarker = (value: JsonObject): boolean => '$repositoryEntity' in value;
const MAX_RIPPLE_ANCHORS = 8;
/** Equal up to float rounding of one subtraction. */
const sameDelta = (a: number, b: number): boolean => Math.abs(a - b) <= 1e-7;

/** Field and item steps between two versions of one object. */
function diffValue(
  entity: EntityKey,
  path: OperationPath,
  before: JsonValue | undefined,
  after: JsonValue | undefined,
  steps: OperationStep[],
  text?: TextStepMaker,
): void {
  if (sameJson(before, after)) return;
  if (text && isSharedTextState(entity, path)) return;
  if (text && typeof before === 'string' && typeof after === 'string' && sharedTextField(entity, path)) {
    const step = text(entity, path, before, after);
    if (step) {
      steps.push(step);
      return;
    }
  }
  if (isObject(before) && isObject(after) && !isMarker(before) && !isMarker(after)) {
    const from = steps.length;
    for (const key of [...new Set([...Object.keys(before), ...Object.keys(after)])].toSorted())
      diffValue(entity, [...path, key], before[key], after[key], steps, text);
    if (text && path.length === 0) dropFollowers(entity, before, after, steps, from);
    return;
  }
  if (isIdentifiedList(before) && isIdentifiedList(after)) {
    diffList(entity, path, before, after, steps, text);
    return;
  }
  steps.push({ kind: 'set', entity, path, seen: seenValue(before), ...(after === undefined ? {} : { value: after }) });
}
/**
 * Under the text rules a value that follows a typed text (a clip's name) is made by every replica from the merged
 * text (applyTextStep), so it is not sent as well: a plain value would replace what the others typed meanwhile.
 * It is sent when it did not follow the text before or after (a name set by hand) or the text went as a plain value.
 */
function dropFollowers(entity: EntityKey, before: JsonValue, after: JsonValue, steps: OperationStep[], from: number): void {
  for (const field of SHARED_TEXT_FIELDS) {
    const follower = field.follower;
    if (!follower || !field.matches(entity)) continue;
    const typed = steps.slice(from).find(step => step.kind === 'text' && samePath(step.path, field.text));
    if (typed?.kind !== 'text') continue;
    const textBefore = readText(before, field.text),
      textAfter = readText(after, field.text);
    if (textBefore === null || textAfter === null) continue;
    if (!followsText(field, before, textBefore) || !followsText(field, after, textAfter)) continue;
    const at = steps.findIndex((step, index) => index >= from && step.kind === 'set' && samePath(step.path, follower.path));
    if (at >= 0) steps.splice(at, 1);
  }
}
function readText(value: JsonValue, path: OperationPath): string | null {
  let current: JsonValue | undefined = value;
  for (const segment of path) current = typeof segment === 'string' && isObject(current) ? current[segment] : undefined;
  return typeof current === 'string' ? current : null;
}
function diffList(
  entity: EntityKey,
  path: OperationPath,
  before: JsonValue[],
  after: JsonValue[],
  steps: OperationStep[],
  text?: TextStepMaker,
): void {
  const beforeById = new Map(before.map(item => [itemId(item)!, item])),
    ids = after.map(item => itemId(item)!),
    kept = new Set(ids);
  for (const [id, item] of beforeById)
    if (!kept.has(id)) steps.push({ kind: 'remove', entity, path, id, seen: seenValue(item) });
  const stable = stableIds([...beforeById.keys()], ids);
  after.forEach((item, index) => {
    const id = ids[index]!,
      previous = beforeById.get(id);
    const place = { after: ids[index - 1] ?? null, before: ids[index + 1] ?? null };
    if (previous === undefined) {
      steps.push({ kind: 'insert', entity, path, id, ...place, value: item });
      return;
    }
    if (!stable.has(id)) steps.push({ kind: 'move', entity, path, id, ...place });
    diffValue(entity, [...path, { id }], previous, item, steps, text);
  });
}

function requirements(value: JsonValue, after: EntityReader): EntityKey[] {
  if (!isObject(value)) return [];
  const keys: EntityKey[] = [];
  if (typeof value.mediaId === 'string' && value.mediaId) keys.push(entityKey('media', 'project', value.mediaId));
  if (typeof value.compositionId === 'string' && value.compositionId)
    keys.push(entityKey('composition', 'project', value.compositionId));
  return keys.filter(key => after.get(key));
}
const withoutTiming = (value: JsonValue): JsonValue =>
  isObject(value)
    ? Object.fromEntries(Object.entries(value).filter(([name]) => !(TIMING_FIELDS as readonly string[]).includes(name)))
    : value;

function diffAggregate(
  key: EntityKey,
  before: Aggregate | null,
  after: Aggregate | null,
  state: EntityReader,
  intent: boolean,
  steps: OperationStep[],
  text?: TextStepMaker,
): void {
  if (!after) {
    if (before) steps.push({ kind: 'delete', entity: key, seen: seenValue(before.value) });
    return;
  }
  if (!before || before.type !== after.type) {
    const requires = isClipKey(key) ? requirements(after.value, state) : [];
    if (before) steps.push({ kind: 'delete', entity: key, seen: seenValue(before.value) });
    steps.push({
      kind: 'create',
      entity: key,
      type: after.type,
      value: after.value,
      ...(after.blobs.length ? { blobs: after.blobs } : {}),
      ...(requires.length ? { requires } : {}),
    });
    return;
  }
  const split = intent && isClipKey(key);
  diffValue(
    key,
    [],
    split ? withoutTiming(before.value) : before.value,
    split ? withoutTiming(after.value) : after.value,
    steps,
    text,
  );
  if (canonicalJson(before.blobs) !== canonicalJson(after.blobs))
    steps.push({ kind: 'blobs', entity: key, blobs: after.blobs });
}

/** Uniformly shifted tail of one track, read as a ripple. */
function findRipple(
  composition: string,
  trackId: string,
  before: readonly PlacedClip[],
  after: ReadonlyMap<EntityKey, PlacedClip>,
  structural: boolean,
): RippleStep | null {
  const track = before.filter(clip => clip.trackId === trackId).toSorted((a, b) => a.startTime - b.startTime);
  const moved = (clip: PlacedClip): number | null => {
    const next = after.get(clip.key);
    return next && next.startTime !== clip.startTime && sameTiming({ ...next, startTime: 0 }, { ...clip, startTime: 0 })
      ? next.startTime - clip.startTime
      : null;
  };
  const tail: PlacedClip[] = [];
  let delta: number | null = null;
  for (const clip of track.toReversed()) {
    const next = after.get(clip.key);
    if (!next || next.trackId !== trackId) continue;
    const shift = moved(clip);
    if (shift === null || (delta !== null && !sameDelta(shift, delta))) break;
    delta ??= shift;
    tail.unshift(clip);
  }
  if (delta === null || tail.length < (structural ? 1 : 2)) return null;
  // The shift most clips reproduce exactly; the others carry their rounded value.
  const counts = new Map<number, number>();
  for (const clip of tail) counts.set(moved(clip)!, (counts.get(moved(clip)!) ?? 0) + 1);
  const best = [...counts].toSorted((a, b) => b[1] - a[1])[0]![0];
  const exact = tail.flatMap(clip =>
    clip.startTime + best === after.get(clip.key)!.startTime
      ? []
      : [[clip.key, clip.startTime, after.get(clip.key)!.startTime] as [EntityKey, number, number]],
  );
  const closes =
    best < 0
      ? track.filter(clip => !after.has(clip.key)).map(clip => [clip.key, clip.duration] as [EntityKey, number])
      : [];
  return {
    kind: 'ripple',
    entity: entityKey('composition', 'project', composition),
    trackId,
    clips: tail.slice(0, MAX_RIPPLE_ANCHORS).map(clip => clip.key),
    delta: best,
    ...(exact.length ? { exact } : {}),
    ...(closes.length ? { closes } : {}),
  };
}

/** Neighbours of the new place, with the edge they had before the edit (what other people's replicas compare against). */
function witnessesOf(
  clip: PlacedClip,
  before: ReadonlyMap<EntityKey, PlacedClip>,
  track: readonly PlacedClip[],
): PlacementWitness[] {
  const index = track.findIndex(other => other.key === clip.key),
    witnesses: PlacementWitness[] = [];
  const known = (other: PlacedClip | undefined) => {
    const seen = other && before.get(other.key);
    return seen && seen.trackId === clip.trackId ? seen : undefined;
  };
  for (let i = index - 1; i >= 0; i--) {
    const seen = known(track[i]);
    if (seen) {
      witnesses.push({ clip: seen.key, edge: 'end', time: clipEnd(seen) });
      break;
    }
  }
  for (let i = index + 1; i < track.length; i++) {
    const seen = known(track[i]);
    if (seen) {
      witnesses.push({ clip: seen.key, edge: 'start', time: seen.startTime });
      break;
    }
  }
  return witnesses;
}

function timelineSteps(
  composition: string,
  before: EntityReader,
  after: EntityReader,
  overlaps: [EntityKey, EntityKey][],
): OperationStep[] {
  const beforeList = readClips(before, composition),
    afterList = readClips(after, composition);
  const beforeClips = new Map(beforeList.map(clip => [clip.key, clip])),
    afterClips = new Map(afterList.map(clip => [clip.key, clip]));
  const changed = afterList.filter(clip => !sameTiming(clip, beforeClips.get(clip.key) ?? null));
  const removed = beforeList.filter(clip => !afterClips.has(clip.key));
  const ripples: RippleStep[] = [],
    rippled = new Set<EntityKey>();
  for (const trackId of new Set(changed.map(clip => clip.trackId))) {
    const structural =
      removed.some(clip => clip.trackId === trackId) ||
      changed.some(
        clip =>
          clip.trackId === trackId &&
          (beforeClips.get(clip.key)?.trackId !== trackId || beforeClips.get(clip.key)!.duration !== clip.duration),
      );
    const ripple = findRipple(composition, trackId, beforeList, afterClips, structural);
    if (!ripple) continue;
    ripples.push(ripple);
    const from = beforeClips.get(ripple.clips[0]!)!.startTime;
    for (const clip of changed) {
      const seen = beforeClips.get(clip.key);
      if (seen && seen.trackId === trackId && clip.trackId === trackId && seen.startTime >= from - TIME_EPSILON)
        rippled.add(clip.key);
    }
  }
  const tracks = new Map<string, PlacedClip[]>();
  for (const clip of afterList.toSorted((a, b) => a.startTime - b.startTime || (a.key < b.key ? -1 : 1))) {
    const list = tracks.get(clip.trackId);
    if (list) list.push(clip);
    else tracks.set(clip.trackId, [clip]);
  }
  const timing = ({ key: _key, ...value }: PlacedClip): ClipTiming => value;
  const places = changed
    .filter(clip => !rippled.has(clip.key))
    .map((clip): PlaceStep => {
      const seen = beforeClips.get(clip.key),
        track = tracks.get(clip.trackId)!;
      // The new half of a split starts where the trimmed first half now ends.
      const lead = seen
        ? undefined
        : track.find(other => {
            const was = beforeClips.get(other.key);
            return (
              was &&
              was.startTime === other.startTime &&
              Math.abs(clipEnd(other) - clip.startTime) <= TIME_EPSILON &&
              clipEnd(was) >= clipEnd(clip) - TIME_EPSILON &&
              was.duration > other.duration
            );
          });
      return {
        kind: 'place',
        entity: clip.key,
        seen: seen ? timing(seen) : null,
        value: timing(clip),
        witnesses: witnessesOf(clip, beforeClips, track),
        ...(lead ? { follows: lead.key } : {}),
      };
    });
  const touched = new Set(changed.map(clip => clip.key)),
    tracksAfter = readTracks(after, composition);
  overlaps.push(...overlappingPairs(afterList, tracksAfter, touched));
  return [...places, ...ripples];
}

export function buildOperation(
  keys: readonly EntityKey[],
  before: EntityReader,
  after: EntityReader,
  meta: OperationMeta,
  intent: boolean,
): OperationBody {
  const steps: OperationStep[] = [],
    compositions = new Set<string>(),
    overlaps: [EntityKey, EntityKey][] = [];
  for (const key of keys) {
    const previous = readAggregate(before, key),
      next = readAggregate(after, key);
    diffAggregate(key, previous, next, after, intent, steps, meta.text);
    if (isClipKey(key) && !sameTiming(timingOf(previous?.value), timingOf(next?.value)))
      compositions.add(compositionOf(key)!);
  }
  for (const composition of compositions) {
    const timeline = timelineSteps(composition, before, after, overlaps);
    if (intent) steps.push(...timeline);
  }
  return {
    rules: meta.rules ?? COLLAB_RULES_VERSION,
    label: meta.label,
    source: meta.source,
    createdAt: meta.createdAt,
    steps,
    ...(overlaps.length ? { overlaps } : {}),
    ...(meta.undoes ? { undoes: meta.undoes } : {}),
  };
}

/** The state before `changes`, read through the current one. */
export function stateBefore(after: EntityReader, changes: readonly EntityWrite[]): EntityReader {
  const previous = new Map<EntityKey, EntityDTO | null>(changes.map(change => [change.entityKey, change.before]));
  return { get: key => (previous.has(key) ? (previous.get(key) ?? undefined) : after.get(key)) };
}

/** A `text` step as the plain values it leads to in the edited state: the text, and a follower made from it. */
function asPlainValues(step: OperationStep, body: OperationBody, after: EntityReader): OperationStep[] {
  if (step.kind !== 'text') return [step];
  const owner = readAggregate(after, step.entity)?.value,
    plain = (path: OperationPath): OperationStep => {
      const value = readPathValue(owner, path);
      return { kind: 'set', entity: step.entity, path, seen: {}, ...(value === undefined ? {} : { value }) };
    };
  const follower = sharedTextField(step.entity, step.path)?.follower?.path,
    sent = follower && body.steps.some(other => other.kind === 'set' && other.entity === step.entity && samePath(other.path, follower));
  return follower && !sent ? [plain(step.path), plain(follower)] : [plain(step.path)];
}
const readPathValue = (root: JsonValue | undefined, path: OperationPath): JsonValue | undefined =>
  path.reduce<JsonValue | undefined>((value, segment) => (typeof segment === 'string' && isObject(value) ? value[segment] : undefined), root);

/** Whether applying `body` on `before` gives exactly the edited objects (physical record references aside). */
function reproduces(
  body: OperationBody,
  keys: readonly EntityKey[],
  before: EntityReader,
  after: EntityReader,
): boolean {
  // Typing is checked by its session; here its result counts as a plain value, merge states aside.
  const plain = body.steps.some(step => step.kind === 'text');
  const outcome = applyOperation(before, plain ? { ...body, steps: body.steps.flatMap(step => asPlainValues(step, body, after)) } : body);
  if (outcome.status !== 'applied' || outcome.lost.length) return false;
  const written = new Map(outcome.writes.map(write => [write.entityKey, write.after]));
  const result: EntityReader = { get: key => (written.has(key) ? (written.get(key) ?? undefined) : before.get(key)) };
  return [...new Set([...keys, ...[...written.keys()].map(rootKey)])].every(key => {
    const a = readAggregate(result, key),
      b = readAggregate(after, key);
    return (
      a === b ||
      (!!a &&
        !!b &&
        a.type === b.type &&
        (plain ? sameJson(withoutTextStates(key, a.value), withoutTextStates(key, b.value)) : sameJson(a.value, b.value)) &&
        canonicalJson(a.blobs) === canonicalJson(b.blobs))
    );
  });
}

/**
 * Reads the author's intent out of a finished edit, whichever of the editor's many actions made it: changed
 * fields and list items, placed and rippled clips. Null when nothing shared changed.
 */
export function deriveOperation(
  changes: readonly EntityWrite[],
  after: EntityReader,
  meta: OperationMeta,
): DerivedOperation | null {
  const before = stateBefore(after, changes);
  const keys = [...new Set(changes.map(change => rootKey(change.entityKey)))].toSorted();
  const body = buildOperation(keys, before, after, meta, true);
  if (!body.steps.length) return null;
  if (reproduces(body, keys, before, after)) return { body, intentful: true };
  const plain = buildOperation(keys, before, after, meta, false);
  if (!reproduces(plain, keys, before, after))
    throw new Error(`The edit "${meta.label}" cannot be shared: replaying it gives a different result`);
  return { body: plain, intentful: false };
}
