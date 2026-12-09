import type { EntityKey, JsonValue } from '../../services/project/repository/contracts';
import { entityKey } from '../../services/project/repository/domains/jsonBoundary';
import type { ClipTiming } from '../protocol';
import { isObject, readAggregate, type EntityReader, type JsonObject } from './aggregate';
import { itemId } from './identifiedList';

/** Same tolerance as the editor's own edit operations. */
export const TIME_EPSILON = 0.0001;
export const TIMING_FIELDS = ['trackId', 'startTime', 'duration', 'inPoint', 'outPoint'] as const;
export interface PlacedClip extends ClipTiming {
  key: EntityKey;
}
export interface TrackInfo {
  id: string;
  stacks: boolean;
}

export const isClipKey = (key: EntityKey): boolean => key.startsWith('clip/') && !key.includes('/block/');
/** Composition id of a clip, track or timeline membership key. */
export function compositionOf(key: EntityKey): string | null {
  const [domain, owner, id] = key.split('/');
  if (domain === 'clip' || domain === 'track') return decodeURIComponent(owner!);
  return domain === 'membership' && owner !== 'project' && (id === 'clips' || id === 'tracks')
    ? decodeURIComponent(owner!)
    : null;
}
export function timingOf(value: JsonValue | undefined): ClipTiming | null {
  if (
    !isObject(value) ||
    typeof value.trackId !== 'string' ||
    typeof value.startTime !== 'number' ||
    typeof value.duration !== 'number'
  )
    return null;
  return {
    trackId: value.trackId,
    startTime: value.startTime,
    duration: value.duration,
    ...(typeof value.inPoint === 'number' ? { inPoint: value.inPoint } : {}),
    ...(typeof value.outPoint === 'number' ? { outPoint: value.outPoint } : {}),
  };
}
export function sameTiming(a: ClipTiming | null, b: ClipTiming | null): boolean {
  return a === b || (!!a && !!b && TIMING_FIELDS.every(field => a[field] === b[field]));
}
/** Top-level fields of an object without resolving its blocks, unless the object itself is stored in blocks. */
export function topFields(entities: EntityReader, key: EntityKey): JsonObject | null {
  const root = entities.get(key)?.value;
  if (!isObject(root)) return null;
  const value = '$repositoryShape' in root ? readAggregate(entities, key)!.value : root;
  return isObject(value) ? value : null;
}
function members(entities: EntityReader, key: EntityKey): EntityKey[] {
  const list = readAggregate(entities, key)?.value;
  return Array.isArray(list) ? list.flatMap(item => itemId(item) ?? []) : [];
}
export function readClips(entities: EntityReader, composition: string): PlacedClip[] {
  return members(entities, entityKey('membership', composition, 'clips')).flatMap(key => {
    const timing = timingOf(topFields(entities, key) ?? undefined);
    return timing ? [{ key, ...timing }] : [];
  });
}
export function readTracks(entities: EntityReader, composition: string): Map<string, TrackInfo> {
  return new Map(
    members(entities, entityKey('membership', composition, 'tracks')).flatMap(key => {
      const track = topFields(entities, key);
      // MIDI and score tracks stack overlapping clips (helpers/overlapPolicy.ts).
      return track && typeof track.id === 'string'
        ? [[track.id, { id: track.id, stacks: track.type === 'midi' || track.type === 'score' }] as const]
        : [];
    }),
  );
}
export const clipEnd = (clip: ClipTiming): number => clip.startTime + clip.duration;
export const pairId = (a: EntityKey, b: EntityKey): string => (a < b ? `${a}|${b}` : `${b}|${a}`);

/** Overlapping clip pairs on non-stacking tracks that involve at least one of `changed`. */
export function overlappingPairs(
  clips: readonly PlacedClip[],
  tracks: ReadonlyMap<string, TrackInfo>,
  changed: ReadonlySet<EntityKey>,
): [EntityKey, EntityKey][] {
  const byTrack = new Map<string, PlacedClip[]>(),
    touched = new Set<string>();
  for (const clip of clips) if (changed.has(clip.key)) touched.add(clip.trackId);
  for (const clip of clips) {
    if (!touched.has(clip.trackId) || tracks.get(clip.trackId)?.stacks) continue;
    const list = byTrack.get(clip.trackId);
    if (list) list.push(clip);
    else byTrack.set(clip.trackId, [clip]);
  }
  const pairs: [EntityKey, EntityKey][] = [];
  for (const list of byTrack.values()) {
    const sorted = list.toSorted((a, b) => a.startTime - b.startTime || (a.key < b.key ? -1 : 1));
    let open: PlacedClip[] = [];
    for (const clip of sorted) {
      open = open.filter(other => clipEnd(other) > clip.startTime + TIME_EPSILON);
      if (clip.duration > TIME_EPSILON) {
        for (const other of open)
          if (changed.has(clip.key) || changed.has(other.key)) pairs.push([other.key, clip.key]);
        open.push(clip);
      }
    }
  }
  return pairs;
}
