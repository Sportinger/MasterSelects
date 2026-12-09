import type { EntityKey, JsonValue } from '../../services/project/repository/contracts';
import { entityKey } from '../../services/project/repository/domains/jsonBoundary';
import { canonicalJson } from '../../services/project/repository/segments/canonical';
import {
  aggregateWrites,
  contentPrint,
  isObject,
  readAggregate,
  type Aggregate,
  type EntityReader,
  type EntityWrite,
  type JsonObject,
} from '../operations/aggregate';
import { itemId } from '../operations/identifiedList';
import {
  TIMING_FIELDS,
  clipEnd,
  overlappingPairs,
  pairId,
  readClips,
  readTracks,
  sameTiming,
  timingOf,
} from '../operations/timelineState';
import type { ClipTiming } from '../protocol';

interface ClipState {
  print: string;
  timing: ClipTiming;
}
/**
 * A clip of the variant as it was when the variant was made: a print of its content, and its place. `original` is the
 * source clip at that moment where it is stored differently (older projects: missing defaults, times off the frame grid).
 */
export interface VariantBase extends ClipState {
  original?: ClipState;
}
/**
 * Marks a composition as a variant of another one. Both are ordinary compositions, so people and agents edit a
 * variant like anything else. Copies keep their clip ids, which is what pairs the clips.
 */
export interface CompositionVariant {
  of: string;
  clips: Record<string, VariantBase>;
}

export interface VariantChange {
  clipId: string;
  name: string;
  kind: 'added' | 'removed' | 'changed';
  /** What the variant changed about the clip. */
  content: boolean;
  timing: boolean;
  /** The original changed the same since: taking the variant's clip replaces that. */
  conflict: boolean;
}
export interface VariantAdoption {
  writes: EntityWrite[];
  /** Every clip this takes over: the chosen ones, linked ones, and those that make room. */
  clips: string[];
  /** Clips of the original that are in the way. Nothing is taken over then. */
  blocked: string[];
}
interface VariantClip {
  id: string;
  name: string;
  links: string[];
  print: string;
  timing: ClipTiming;
  aggregate: Aggregate & { value: JsonObject };
}

const compositionKey = (id: string): EntityKey => entityKey('composition', 'project', id);
const clipList = (id: string): EntityKey => entityKey('membership', id, 'clips'),
  trackList = (id: string): EntityKey => entityKey('membership', id, 'tracks');
const isTiming = (field: string): boolean => (TIMING_FIELDS as readonly string[]).includes(field);
const pick = (value: JsonObject, timing: boolean): JsonObject =>
  Object.fromEntries(Object.entries(value).filter(([field]) => isTiming(field) === timing));
const TRANSITIONS = ['transitionIn', 'transitionOut'] as const;
/** The private composition of a transition belongs to one copy only; `from` says which one the result belongs to. */
function ownTransitions(value: JsonObject, from: JsonObject | null): JsonObject {
  const result = { ...value };
  for (const field of TRANSITIONS) {
    const transition = result[field];
    if (!isObject(transition)) continue;
    const { compositionId: _foreign, ...rest } = transition,
      own = from?.[field];
    result[field] =
      isObject(own) && typeof own.compositionId === 'string' && own.type === transition.type
        ? { ...rest, compositionId: own.compositionId }
        : rest;
  }
  return result;
}
function readVariantClips(entities: EntityReader, composition: string): Map<string, VariantClip> {
  return new Map(
    readClips(entities, composition).flatMap(({ key }) => {
      const aggregate = readAggregate(entities, key),
        value = aggregate?.value;
      if (!aggregate || !isObject(value) || typeof value.id !== 'string') return [];
      const links = [value.linkedClipId, value.linkedGroupId].filter(
        (link): link is string => typeof link === 'string' && !!link,
      );
      return [
        [
          value.id,
          {
            id: value.id,
            name: typeof value.name === 'string' ? value.name : 'Clip',
            links,
            timing: timingOf(value)!,
            aggregate: { ...aggregate, value },
            print: contentPrint(canonicalJson(ownTransitions(pick(value, false), null))),
          },
        ] as const,
      ];
    }),
  );
}
/** What a variant starts from, read right after it was copied. */
export function variantOf(entities: EntityReader, original: string, copy: string): CompositionVariant {
  const sources = readVariantClips(entities, original);
  return {
    of: original,
    clips: Object.fromEntries(
      [...readVariantClips(entities, copy)].map(([id, { print, timing }]) => {
        const source = sources.get(id);
        return [
          id,
          {
            print,
            timing,
            ...(source && (source.print !== print || !sameTiming(source.timing, timing))
              ? { original: { print: source.print, timing: source.timing } }
              : {}),
          },
        ];
      }),
    ),
  };
}
export function readVariant(entities: EntityReader, composition: string): CompositionVariant | null {
  const value = readAggregate(entities, compositionKey(composition))?.value,
    variant = isObject(value) ? value.variant : undefined;
  return isObject(variant) && typeof variant.of === 'string' && isObject(variant.clips)
    ? (variant as unknown as CompositionVariant)
    : null;
}

function compare(entities: EntityReader, variantId: string, { of, clips: base }: CompositionVariant) {
  const ours = readVariantClips(entities, variantId),
    originals = readVariantClips(entities, of),
    changes = new Map<string, VariantChange>();
  for (const [id, clip] of ours) {
    const was = base[id],
      source = was?.original ?? was,
      original = originals.get(id);
    const content = clip.print !== was?.print && clip.print !== original?.print,
      timing = !sameTiming(clip.timing, was?.timing ?? null) && !sameTiming(clip.timing, original?.timing ?? null);
    if (!content && !timing) continue;
    const conflict =
      !!was &&
      (!original ||
        (content && original.print !== source!.print) ||
        (timing && !sameTiming(original.timing, source!.timing)));
    changes.set(id, { clipId: id, name: clip.name, kind: original ? 'changed' : 'added', content, timing, conflict });
  }
  for (const [id, was] of Object.entries(base)) {
    const original = originals.get(id),
      source = was.original ?? was;
    if (!ours.has(id) && original)
      changes.set(id, {
        clipId: id,
        name: original.name,
        kind: 'removed',
        content: true,
        timing: true,
        conflict: original.print !== source.print || !sameTiming(original.timing, source.timing),
      });
  }
  return { ours, originals, changes };
}
/** What the variant does differently, in timeline order. What only the original changed is no difference of the variant. */
export function compareVariant(entities: EntityReader, variantId: string): VariantChange[] {
  const variant = readVariant(entities, variantId);
  if (!variant || !entities.get(compositionKey(variant.of))) return [];
  const { ours, originals, changes } = compare(entities, variantId, variant);
  const start = (id: string): number => (ours.get(id) ?? originals.get(id))!.timing.startTime;
  return [...changes.values()].toSorted((a, b) => start(a.clipId) - start(b.clipId));
}

/** Takes clips of a variant into its original, together with the clips they cannot do without. */
export function adoptFromVariant(
  entities: EntityReader,
  variantId: string,
  chosen: readonly string[],
): VariantAdoption {
  const variant = readVariant(entities, variantId),
    result: VariantAdoption = { writes: [], clips: [], blocked: [] };
  if (!variant || !entities.get(compositionKey(variant.of))) return result;
  const { ours, originals, changes } = compare(entities, variantId, variant),
    selected = new Set(chosen.filter(id => changes.has(id)));
  const takeLinked = (): void => {
    for (const id of selected)
      for (const other of changes.keys()) {
        const a = ours.get(id) ?? originals.get(id)!,
          b = ours.get(other) ?? originals.get(other)!;
        if (
          !selected.has(other) &&
          (a.links.includes(other) || b.links.includes(id) || a.links.some(link => b.links.includes(link)))
        )
          selected.add(other);
      }
  };
  const keyOf = (id: string): EntityKey => entityKey('clip', variant.of, id),
    idOf = new Map([...ours.keys(), ...originals.keys()].map(id => [keyOf(id), id]));
  const pairs = (composition: string): Set<string> => {
    const clips = readClips(entities, composition),
      rename = new Map(clips.map(clip => [clip.key, keyOf(decodeURIComponent(clip.key.split('/')[2]!))]));
    return new Set(
      overlappingPairs(clips, readTracks(entities, composition), new Set(rename.keys())).map(([a, b]) =>
        pairId(rename.get(a)!, rename.get(b)!),
      ),
    );
  };
  const intended = new Set([...pairs(variant.of), ...pairs(variantId)]);
  for (;;) {
    takeLinked();
    const overlay = build(entities, variantId, variant, ours, originals, changes, selected),
      touched = new Set([...selected].map(keyOf));
    const collisions = overlappingPairs(
      readClips(overlay.state, variant.of),
      readTracks(overlay.state, variant.of),
      touched,
    ).filter(([a, b]) => !intended.has(pairId(a, b)));
    const room = collisions
      .flat()
      .map(key => idOf.get(key)!)
      .filter(id => changes.has(id) && !selected.has(id));
    if (room.length) {
      room.forEach(id => selected.add(id));
      continue;
    }
    result.clips = [...selected];
    if (collisions.length)
      result.blocked = [
        ...new Set(
          collisions
            .flat()
            .map(key => idOf.get(key)!)
            .filter(id => !selected.has(id) || changes.get(id)!.conflict)
            .map(id => (originals.get(id) ?? ours.get(id))!.name),
        ),
      ];
    if (!collisions.length) result.writes = overlay.writes();
    else if (!result.blocked.length)
      result.blocked = [(ours.get(result.clips[0]!) ?? originals.get(result.clips[0]!))!.name];
    return result;
  }
}

function build(
  entities: EntityReader,
  variantId: string,
  variant: CompositionVariant,
  ours: ReadonlyMap<string, VariantClip>,
  originals: ReadonlyMap<string, VariantClip>,
  changes: ReadonlyMap<string, VariantChange>,
  selected: ReadonlySet<string>,
) {
  const overlay = new Map<EntityKey, EntityWrite>();
  const state: EntityReader = {
    get: key => {
      const write = overlay.get(key);
      return write ? (write.after ?? undefined) : entities.get(key);
    },
  };
  const put = (key: EntityKey, next: Aggregate | null): void => {
    for (const write of aggregateWrites(state, key, next))
      overlay.set(write.entityKey, { ...write, before: entities.get(write.entityKey) ?? null });
  };
  const listed = (list: EntityKey, key: EntityKey, present: boolean): void => {
    const aggregate = readAggregate(state, list) ?? { type: 'domain-membership', value: [], blobs: [], references: [] },
      items = aggregate.value as JsonValue[];
    if (items.some(item => itemId(item) === key) !== present)
      put(list, {
        ...aggregate,
        value: present ? [...items, { $repositoryEntity: key }] : items.filter(item => itemId(item) !== key),
      });
  };
  const base = { ...variant.clips };
  let end = 0;
  for (const id of selected) {
    const { kind, content, timing } = changes.get(id)!,
      key = entityKey('clip', variant.of, id),
      clip = ours.get(id),
      original = originals.get(id);
    if (kind === 'removed' || !clip) {
      listed(clipList(variant.of), key, false);
      put(key, null);
      delete base[id];
      continue;
    }
    const place = !original || timing ? clip : original,
      look = !original || content ? clip : original;
    const track = entityKey('track', variant.of, place.timing.trackId);
    if (!state.get(track)) {
      put(track, readAggregate(entities, entityKey('track', variantId, place.timing.trackId)));
      listed(trackList(variant.of), track, true);
    }
    put(key, {
      ...look.aggregate,
      value: {
        ...ownTransitions(pick(look.aggregate.value, false), original?.aggregate.value ?? null),
        ...pick(place.aggregate.value, true),
      },
    });
    listed(clipList(variant.of), key, true);
    const kept = { print: content ? clip.print : (original?.print ?? clip.print), timing: place.timing };
    base[id] = {
      print: clip.print,
      timing: clip.timing,
      ...(kept.print !== clip.print || !sameTiming(kept.timing, clip.timing) ? { original: kept } : {}),
    };
    end = Math.max(end, clipEnd(place.timing));
  }
  return {
    state,
    writes(): EntityWrite[] {
      const original = readAggregate(state, compositionKey(variant.of))!,
        copy = readAggregate(state, compositionKey(variantId))!;
      if (
        isObject(original.value) &&
        original.value.durationLocked !== true &&
        typeof original.value.duration === 'number' &&
        end > original.value.duration
      )
        put(compositionKey(variant.of), { ...original, value: { ...original.value, duration: end } });
      put(compositionKey(variantId), {
        ...copy,
        value: { ...(copy.value as JsonObject), variant: { of: variant.of, clips: base } as unknown as JsonValue },
      });
      return [...overlay.values()];
    },
  };
}
