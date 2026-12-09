import type { EntityDTO, EntityKey, JsonValue } from '../../services/project/repository/contracts';
import { canonicalJson } from '../../services/project/repository/segments/canonical';
import { applyTextStep } from '../text/applyTextStep';
import {
  COLLAB_SUPPORTED_RULES,
  COLLAB_TEXT_RULES_VERSION,
  type OperationBody,
  type OperationPath,
  type OperationStep,
  type ClipTiming,
  type PlaceStep,
  type RippleStep,
  type SeenValue,
} from '../protocol';
import {
  aggregateWrites,
  contentPrint,
  isObject,
  readAggregate,
  sameJson,
  type Aggregate,
  type EntityReader,
  type EntityWrite,
  type JsonObject,
} from './aggregate';
import { insertionIndex, isIdentifiedList, itemId } from './identifiedList';
import { resolvePlacement, resolveRipple, shiftCandidates } from './placement';
import {
  TIME_EPSILON,
  TIMING_FIELDS,
  compositionOf,
  isClipKey,
  overlappingPairs,
  pairId,
  readClips,
  readTracks,
  sameTiming,
  timingOf,
  topFields,
  type PlacedClip,
} from './timelineState';

export type RejectionCode = 'rules' | 'overlap' | 'missing-track' | 'missing-target' | 'outside-timeline' | 'invalid';
/** A step that had no effect because someone else changed or removed its target first. */
export interface LostStep {
  step: number;
  entity: EntityKey;
  path?: OperationPath;
  /** `compacted`: a shared text was snapshot first; the author's editor types the input in again, nobody is told. */
  reason: 'deleted' | 'changed' | 'compacted';
}
/** A value of someone else this operation replaced although its author had not seen it. */
export interface OverwrittenValue {
  entity: EntityKey;
  path: OperationPath;
  value: JsonValue | undefined;
  by: JsonValue | undefined;
}
export type OperationOutcome =
  | { status: 'applied'; writes: EntityWrite[]; lost: LostStep[]; overwritten: OverwrittenValue[] }
  /** Someone else already did the same (both deleted the clip): nothing changes and nobody lost anything. */
  | { status: 'redundant' }
  | { status: 'rejected'; code: RejectionCode; entities: EntityKey[] };

class Rejection extends Error {
  readonly code: RejectionCode;
  readonly entities: EntityKey[];
  constructor(code: RejectionCode, entities: EntityKey[]) {
    super(code);
    this.code = code;
    this.entities = entities;
  }
}

const SEEN_INLINE_LIMIT = 512;
export function seenValue(value: JsonValue | undefined): SeenValue {
  if (value === undefined) return {};
  const text = canonicalJson(value);
  return text.length <= SEEN_INLINE_LIMIT ? { value } : { print: contentPrint(text) };
}
export function matchesSeen(current: JsonValue | undefined, seen: SeenValue): boolean {
  if (seen.print !== undefined) return current !== undefined && contentPrint(canonicalJson(current)) === seen.print;
  return sameJson(current, seen.value);
}

/** Objects changed by the running operation, over the unchanged project state. */
class Workspace implements EntityReader {
  private readonly aggregates = new Map<EntityKey, Aggregate | null>();
  readonly base: EntityReader;
  constructor(base: EntityReader) {
    this.base = base;
  }
  read(key: EntityKey): Aggregate | null {
    const changed = this.aggregates.get(key);
    return changed !== undefined ? changed : readAggregate(this.base, key);
  }
  write(key: EntityKey, aggregate: Aggregate | null): void {
    this.aggregates.set(key, aggregate);
  }
  keys(): EntityKey[] {
    return [...this.aggregates.keys()];
  }
  /** Changed objects read as one plain entity; their blocks are formed only in `writes`. */
  get(key: EntityKey): EntityDTO | undefined {
    const changed = this.aggregates.get(key);
    if (changed === undefined) return this.base.get(key);
    return changed ? { ...changed, schemaVersion: 1 } : undefined;
  }
  writes(): EntityWrite[] {
    return this.keys()
      .toSorted()
      .flatMap(key => aggregateWrites(this.base, key, this.aggregates.get(key)!));
  }
}

/** Value at `path`; `parent` is false when something on the way there is gone. */
function readPath(root: JsonValue, path: OperationPath): { parent: boolean; value: JsonValue | undefined } {
  let value: JsonValue | undefined = root;
  for (const [index, segment] of path.entries()) {
    let next: JsonValue | undefined;
    if (typeof segment === 'string') {
      if (!isObject(value)) return { parent: false, value: undefined };
      next = Object.hasOwn(value, segment) ? value[segment] : undefined;
    } else {
      if (!Array.isArray(value)) return { parent: false, value: undefined };
      next = value.find(item => itemId(item) === segment.id);
    }
    if (next === undefined && index < path.length - 1) return { parent: false, value: undefined };
    value = next;
  }
  return { parent: true, value };
}
/** Copy of `root` with the value at `path` replaced; undefined removes it. The parent must exist. */
export function writePath(root: JsonValue, path: OperationPath, value: JsonValue | undefined): JsonValue {
  const [segment, ...rest] = path;
  if (segment === undefined) return value ?? null;
  if (typeof segment === 'string') {
    if (segment === '__proto__') throw new Rejection('invalid', []);
    const next = { ...(root as JsonObject) };
    const child = rest.length ? writePath(next[segment]!, rest, value) : value;
    if (child === undefined) delete next[segment];
    else next[segment] = child;
    return next;
  }
  return (root as JsonValue[]).flatMap(item => {
    if (itemId(item) !== segment.id) return [item];
    const child = rest.length ? writePath(item, rest, value) : value;
    return child === undefined ? [] : [child];
  });
}

/** Content steps. Placement and ripple are resolved together afterwards. */
function applyContentStep(
  work: Workspace,
  step: Exclude<OperationStep, PlaceStep | RippleStep>,
  index: number,
  lost: LostStep[],
  overwritten: OverwrittenValue[],
  createdAt: number,
): void {
  const { entity } = step,
    current = work.read(entity);
  const lose = (reason: LostStep['reason']) => {
    lost.push({ step: index, entity, ...('path' in step ? { path: step.path } : {}), reason });
  };
  if (step.kind === 'create') {
    if (!current) {
      work.write(entity, { type: step.type, value: step.value, blobs: step.blobs ?? [], references: [] });
      return;
    }
    if (sameJson(current.value, step.value)) return;
    if (step.guard) {
      lose('changed');
      return;
    }
    // Two devices recorded the same object (an artifact, a media identity): the later value counts.
    overwritten.push({ entity, path: [], value: current.value, by: step.value });
    work.write(entity, { ...current, type: step.type, value: step.value, blobs: step.blobs ?? current.blobs });
    return;
  }
  if (step.kind === 'delete') {
    if (!current) {
      lose('deleted');
      return;
    }
    if (!matchesSeen(current.value, step.seen)) {
      if (step.guard) {
        lose('changed');
        return;
      }
      overwritten.push({ entity, path: [], value: current.value, by: undefined });
    }
    // Undoing an import must not take the media away from a clip someone made of it meanwhile.
    if (step.guard && isUsed(work, entity)) {
      lose('changed');
      return;
    }
    work.write(entity, null);
    return;
  }
  if (!current) {
    // A new object needs the list it belongs to; without it, it would exist nowhere.
    if (step.kind === 'insert' && isObject(step.value) && typeof step.value.$repositoryEntity === 'string')
      throw new Rejection('missing-target', [entity]);
    lose('deleted');
    return;
  }
  if (step.kind === 'blobs') {
    work.write(entity, { ...current, blobs: step.blobs });
    return;
  }
  if (step.kind === 'text') {
    const result = applyTextStep(current.value, step, createdAt);
    if ('lost' in result) lost.push({ step: index, entity, path: step.path, reason: result.lost });
    else work.write(entity, { ...current, value: result.value });
    return;
  }
  const target = readPath(current.value, step.path);
  if (!target.parent) {
    lose('deleted');
    return;
  }
  const put = (value: JsonValue | undefined) =>
    work.write(entity, { ...current, value: writePath(current.value, step.path, value) });
  if (step.kind === 'set') {
    if (sameJson(target.value, step.value)) return;
    if (!matchesSeen(target.value, step.seen)) {
      // Editing inside a list item someone deleted must not bring back half of it.
      if (target.value === undefined && typeof step.path.at(-1) === 'object') {
        lose('deleted');
        return;
      }
      if (step.guard) {
        lose('changed');
        return;
      }
      overwritten.push({ entity, path: step.path, value: target.value, by: step.value });
    }
    put(step.value);
    return;
  }
  const list = target.value === undefined && step.kind === 'insert' ? [] : target.value;
  if (!isIdentifiedList(list)) {
    lose('changed');
    return;
  }
  const position = list.findIndex(item => itemId(item) === step.id);
  if (step.kind === 'insert') {
    if (
      step.guard &&
      isObject(step.value) &&
      typeof step.value.$repositoryEntity === 'string' &&
      !work.get(step.value.$repositoryEntity)
    ) {
      lose('deleted');
      return;
    }
    if (position >= 0) {
      if (!sameJson(list[position], step.value)) lose('changed');
      return;
    }
    put(list.toSpliced(insertionIndex(list, step.after, step.before), 0, step.value));
    return;
  }
  if (position < 0) {
    lose('deleted');
    return;
  }
  const item = list[position]!,
    rest = list.toSpliced(position, 1);
  if (step.kind === 'move') {
    put(rest.toSpliced(insertionIndex(rest, step.after, step.before), 0, item));
    return;
  }
  // A guarded deletion that kept the object keeps its list entry too.
  if (step.guard && isObject(item) && typeof item.$repositoryEntity === 'string' && work.get(item.$repositoryEntity)) {
    lose('changed');
    return;
  }
  if (!matchesSeen(item, step.seen)) {
    if (step.guard) {
      lose('changed');
      return;
    }
    overwritten.push({ entity, path: [...step.path, { id: step.id }], value: item, by: undefined });
  }
  put(rest);
}

/** Whether a clip, track or composition still needs this media, track or composition. */
function isUsed(work: Workspace, key: EntityKey): boolean {
  const [domain, owner, encoded] = key.split('/'),
    id = decodeURIComponent(encoded ?? '');
  if (domain === 'track') return readClips(work, decodeURIComponent(owner!)).some(clip => clip.trackId === id);
  if (domain !== 'media' && domain !== 'composition') return false;
  const compositions = readAggregate(work, 'membership/project/compositions')?.value;
  return (
    Array.isArray(compositions) &&
    compositions.some(item => {
      const composition = itemId(item)?.split('/')[2];
      return (
        composition !== undefined &&
        `composition/project/${composition}` !== key &&
        readClips(work, decodeURIComponent(composition)).some(
          clip => topFields(work, clip.key)?.[domain === 'media' ? 'mediaId' : 'compositionId'] === id,
        )
      );
    })
  );
}
/** A clip nobody placed since the author saw it: unchanged, or carried along with a neighbour by a ripple. */
function keepsPlace(entities: EntityReader, step: PlaceStep, seen: NonNullable<PlaceStep['seen']>): boolean {
  const current = timingOf(topFields(entities, step.entity) ?? undefined);
  if (!current || sameTiming(current, seen)) return true;
  const shift = current.startTime - seen.startTime;
  return (
    sameTiming({ ...current, startTime: 0 }, { ...seen, startTime: 0 }) &&
    step.witnesses.some(witness => {
      const clip = timingOf(topFields(entities, witness.clip) ?? undefined);
      return (
        !!clip &&
        Math.abs((witness.edge === 'start' ? clip.startTime : clip.startTime + clip.duration) - witness.time - shift) <=
          TIME_EPSILON
      );
    })
  );
}

/** Two people moved or trimmed the same edge: the place someone else had chosen is gone. */
function reportReplacedTiming(
  work: Workspace,
  step: PlaceStep,
  seen: ClipTiming,
  overwritten: OverwrittenValue[],
): void {
  const previous = timingOf(topFields(work.base, step.entity) ?? undefined),
    next = timingOf(topFields(work, step.entity) ?? undefined);
  if (!previous || !next) return;
  for (const field of TIMING_FIELDS)
    if (seen[field] !== step.value[field] && previous[field] !== seen[field] && previous[field] !== next[field]) {
      overwritten.push({ entity: step.entity, path: [field], value: previous[field], by: next[field] });
    }
}

/** Writes resolved clip times into `work` for one candidate shift; null when the result is impossible. */
function placeClips(
  work: Workspace,
  body: Pick<OperationBody, 'steps'>,
  before: ReadonlyMap<string, PlacedClip[]>,
  shift: number,
): Map<EntityKey, JsonValue> | null {
  const result = new Map<EntityKey, JsonValue>();
  const places = body.steps.filter(step => step.kind === 'place');
  const seenByClip = new Map(places.map(step => [step.entity, step.seen]));
  for (const step of places) {
    const current = work.read(step.entity)?.value,
      timing = timingOf(current);
    if (!timing || !isObject(current)) continue;
    const clips = new Map((before.get(compositionOf(step.entity)!) ?? []).map(clip => [clip.key, clip]));
    const next = resolvePlacement(step, timing, shift, clips, step.follows ? seenByClip.get(step.follows) : null);
    if (!next) return null;
    const value = { ...current };
    for (const field of TIMING_FIELDS)
      if (next[field] === undefined) delete value[field];
      else value[field] = next[field]!;
    result.set(step.entity, value);
  }
  const excluded = new Set<EntityKey>(places.map(step => step.entity));
  for (const step of body.steps)
    if (step.kind === 'ripple') {
      const clips = (before.get(decodeURIComponent(step.entity.split('/')[2]!)) ?? []).filter(clip =>
        work.get(clip.key),
      );
      const starts = resolveRipple(step, clips, excluded, key => !work.base.get(key));
      if (!starts) return null;
      for (const [key, startTime] of starts) result.set(key, { ...(work.read(key)!.value as JsonObject), startTime });
    }
  return result;
}

/** Rules every replica enforces: clips need their track, and nobody's clip ends up on top of another unseen. */
function timelineViolation(
  work: Workspace,
  body: OperationBody,
  compositions: ReadonlySet<string>,
  before: ReadonlyMap<string, PlacedClip[]>,
  changed: ReadonlySet<EntityKey>,
): Rejection | null {
  const allowed = new Set((body.overlaps ?? []).map(([a, b]) => pairId(a, b)));
  for (const composition of compositions) {
    const clips = readClips(work, composition),
      tracks = readTracks(work, composition);
    const previous = before.get(composition) ?? [];
    const hadTrack = new Set(previous.map(clip => clip.key)),
      tracksBefore = readTracks(work.base, composition);
    const orphans = clips.filter(
      clip =>
        !tracks.has(clip.trackId) &&
        (!hadTrack.has(clip.key) || changed.has(clip.key) || tracksBefore.has(clip.trackId)),
    );
    if (orphans.length)
      return new Rejection(
        'missing-track',
        orphans.map(clip => clip.key),
      );
    let known: Set<string> | null = null;
    const conflicts = overlappingPairs(clips, tracks, changed).filter(([a, b]) => {
      if (allowed.has(pairId(a, b))) return false;
      // Overlaps from before shared editing stay as they are.
      known ??= new Set(overlappingPairs(previous, tracksBefore, changed).map(pair => pairId(...pair)));
      return !known.has(pairId(a, b));
    });
    if (conflicts.length) return new Rejection('overlap', [...new Set(conflicts.flat())]);
  }
  return null;
}

/**
 * Applies one operation to the project state. Pure and deterministic: every replica that applies the same
 * operations in the same order reaches the same state and the same verdicts. Changes `entities` in no way.
 */
export function applyOperation(entities: EntityReader, body: OperationBody): OperationOutcome {
  if (!COLLAB_SUPPORTED_RULES.includes(body.rules)) return { status: 'rejected', code: 'rules', entities: [] };
  // Typing together exists only in rooms that run the text rules; elsewhere such a step is malformed.
  if (body.rules < COLLAB_TEXT_RULES_VERSION && body.steps.some(step => step.kind === 'text'))
    return { status: 'rejected', code: 'invalid', entities: [] };
  const work = new Workspace(entities),
    lost: LostStep[] = [],
    overwritten: OverwrittenValue[] = [];
  try {
    const deletes = body.steps.filter(step => step.kind === 'delete');
    if (
      deletes.length &&
      deletes.every(step => !entities.get(step.entity)) &&
      body.steps.every(step => ['delete', 'remove', 'ripple', 'place'].includes(step.kind))
    )
      return { status: 'redundant' };
    body.steps.forEach((step, index) => {
      if (step.kind !== 'place' && step.kind !== 'ripple')
        applyContentStep(work, step, index, lost, overwritten, body.createdAt);
      else if (step.kind === 'place' && !work.get(step.entity))
        lost.push({ step: index, entity: step.entity, reason: 'deleted' });
    });
    // A list entry needs its object, and a new object needs what it was built on (the clip's media).
    for (const step of body.steps) {
      const needed =
        step.kind === 'create'
          ? (step.requires ?? [])
          : step.kind === 'insert' && isObject(step.value) && typeof step.value.$repositoryEntity === 'string'
            ? [step.value.$repositoryEntity]
            : [];
      const missing = needed.filter(key => !work.get(key));
      if (missing.length) throw new Rejection('missing-target', missing);
    }
    // Judged by what changed, not by what the steps claim: plain field writes obey the same timeline rules.
    const compositions = new Set<string>(),
      retimed = new Set<EntityKey>();
    for (const key of work.keys()) {
      const composition = compositionOf(key);
      if (composition === null) continue;
      if (key.startsWith('membership/')) compositions.add(composition);
      else if (
        isClipKey(key) &&
        !sameTiming(timingOf(topFields(work, key) ?? undefined), timingOf(topFields(entities, key) ?? undefined))
      ) {
        compositions.add(composition);
        retimed.add(key);
      }
    }
    const steps = body.steps.filter((step, index) => {
      if (
        step.kind !== 'place' ||
        !step.guard ||
        !step.seen ||
        !work.get(step.entity) ||
        keepsPlace(entities, step, step.seen)
      )
        return true;
      lost.push({ step: index, entity: step.entity, reason: 'changed' });
      return false;
    });
    const timing = steps.filter(step => step.kind === 'place' || step.kind === 'ripple');
    for (const step of timing) {
      const composition =
        step.kind === 'ripple' ? decodeURIComponent(step.entity.split('/')[2] ?? '') : compositionOf(step.entity);
      if (composition === null) throw new Rejection('invalid', [step.entity]);
      compositions.add(composition);
    }
    if (compositions.size) {
      const before = new Map([...compositions].map(id => [id, readClips(entities, id)]));
      const current = new Map([...before.values()].flat().map(clip => [clip.key, clip]));
      let violation: Rejection | null = null,
        settled = false;
      for (const shift of shiftCandidates(
        steps.filter(step => step.kind === 'place'),
        current,
      )) {
        const placed = placeClips(work, { steps }, before, shift);
        if (!placed) {
          violation ??= new Rejection(
            'outside-timeline',
            timing.map(step => step.entity),
          );
          continue;
        }
        const originals = new Map([...placed.keys()].map(key => [key, work.read(key)!]));
        for (const [key, value] of placed) work.write(key, { ...originals.get(key)!, value });
        const failure = timelineViolation(work, body, compositions, before, new Set([...placed.keys(), ...retimed]));
        if (!failure) {
          settled = true;
          break;
        }
        violation ??= failure;
        for (const [key, aggregate] of originals) work.write(key, aggregate);
      }
      if (!settled) throw violation ?? new Rejection('invalid', []);
      for (const step of steps)
        if (step.kind === 'place' && step.seen) reportReplacedTiming(work, step, step.seen, overwritten);
    }
    return { status: 'applied', writes: work.writes(), lost, overwritten };
  } catch (error) {
    if (error instanceof Rejection) return { status: 'rejected', code: error.code, entities: error.entities };
    // Malformed input (a foreign or damaged client) must reject identically everywhere, not stop one replica.
    if (
      error instanceof TypeError ||
      error instanceof RangeError ||
      (error as { name?: string })?.name === 'RepositoryError'
    )
      return { status: 'rejected', code: 'invalid', entities: [] };
    throw error;
  }
}
