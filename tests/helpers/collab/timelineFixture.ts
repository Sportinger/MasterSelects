import type { Aggregate, EntityReader } from '../../../src/collab/operations/aggregate';
import { readAggregate } from '../../../src/collab/operations/aggregate';
import { overlappingPairs, readClips, readTracks, type PlacedClip } from '../../../src/collab/operations/timelineState';
import type { EntityDTO, EntityKey, JsonValue } from '../../../src/services/project/repository/contracts';
import { encodeAggregate, entityKey } from '../../../src/services/project/repository/domains/jsonBoundary';

type Fields = Record<string, JsonValue>;
export const COMP = 'comp';
export const clipKey = (id: string): EntityKey => entityKey('clip', COMP, id);
export const trackKey = (id: string): EntityKey => entityKey('track', COMP, id);
export const CLIPS = entityKey('membership', COMP, 'clips');
export const TRACKS = entityKey('membership', COMP, 'tracks');
const refs = (keys: readonly string[]): JsonValue => keys.map(key => ({ $repositoryEntity: key }));
export const clipValue = (id: string, trackId: string, startTime: number, duration: number, extra: Fields = {}): Fields =>
  ({ id, trackId, startTime, duration, inPoint: 0, outPoint: duration, name: id, mediaId: 'm1', color: 'none', effects: [], keyframes: [], ...extra });

/** A small project in the real repository encoding: `clips` as [id, track, start, duration]. */
export function timelineProject(clips: readonly (readonly [string, string, number, number])[], tracks: readonly (readonly [string, string])[] = [['v1', 'video'], ['a1', 'audio'], ['m1', 'midi']]): Map<EntityKey, EntityDTO> {
  const entities = new Map<EntityKey, EntityDTO>();
  const add = (key: EntityKey, type: string, value: unknown) => { for (const [id, entity] of encodeAggregate(key, type, value)) entities.set(id, entity); };
  add(entityKey('media', 'project', 'm1'), 'media-aggregate', { id: 'm1', name: 'Media' });
  for (const [id, type] of tracks) add(trackKey(id), 'track-aggregate', { id, type, name: id });
  add(TRACKS, 'domain-membership', refs(tracks.map(([id]) => trackKey(id))));
  for (const [id, track, start, duration] of clips) add(clipKey(id), 'clip-aggregate', clipValue(id, track, start, duration));
  add(CLIPS, 'domain-membership', refs(clips.map(([id]) => clipKey(id))));
  add(entityKey('composition', 'project', COMP), 'composition-aggregate', { id: COMP, name: 'Comp', clips: { $repositoryEntity: CLIPS }, tracks: { $repositoryEntity: TRACKS } });
  return entities;
}

/** Collects object changes of one edit, like an editor transaction. */
export class Draft {
  readonly changes = new Map<EntityKey, Aggregate | null>();
  private readonly entities: EntityReader;
  constructor(entities: EntityReader) { this.entities = entities; }
  read(key: EntityKey): Aggregate | null { const changed = this.changes.get(key); return changed !== undefined ? changed : readAggregate(this.entities, key); }
  patch(id: string, fields: Fields): this { const key = clipKey(id), current = this.read(key)!; this.changes.set(key, { ...current, value: { ...current.value as Fields, ...fields } }); return this; }
  private members(list: EntityKey, change: (keys: JsonValue[]) => JsonValue[]): void { const current = this.read(list)!; this.changes.set(list, { ...current, value: change(current.value as JsonValue[]) }); }
  add(value: Fields): this {
    this.changes.set(clipKey(value.id as string), { type: 'clip-aggregate', value, blobs: [], references: [] });
    this.members(CLIPS, keys => [...keys, { $repositoryEntity: clipKey(value.id as string) }]); return this;
  }
  remove(id: string): this { this.changes.set(clipKey(id), null); this.members(CLIPS, keys => keys.filter(item => (item as Fields).$repositoryEntity !== clipKey(id))); return this; }
  addTrack(id: string, type: string): this {
    this.changes.set(trackKey(id), { type: 'track-aggregate', value: { id, type, name: id }, blobs: [], references: [] });
    this.members(TRACKS, keys => [{ $repositoryEntity: trackKey(id) }, ...keys]); return this;
  }
  removeTrack(id: string): this { this.changes.set(trackKey(id), null); this.members(TRACKS, keys => keys.filter(item => (item as Fields).$repositoryEntity !== trackKey(id))); return this; }
  /** Deletes a clip and closes its gap. */
  rippleDelete(id: string): this {
    const clips = clipsOf(this.entities), gone = clips.find(clip => clip.key === clipKey(id))!;
    this.remove(id);
    for (const clip of clips) if (clip.trackId === gone.trackId && clip.startTime >= gone.startTime + gone.duration - 1e-4) this.patch(idOf(clip), { startTime: clip.startTime - gone.duration });
    return this;
  }
  split(id: string, time: number, newId: string): this {
    const clip = this.read(clipKey(id))!.value as Fields, start = clip.startTime as number, duration = clip.duration as number, first = time - start, cut = (clip.inPoint as number) + first;
    return this.patch(id, { duration: first, outPoint: cut }).add({ ...clip, id: newId, startTime: time, duration: duration - first, inPoint: cut });
  }
}
export const idOf = (clip: PlacedClip): string => decodeURIComponent(clip.key.split('/')[2]!);
export const clipsOf = (entities: EntityReader): PlacedClip[] => readClips(entities, COMP);
/** `id@start+duration` per clip of a track, in time order. */
export const layout = (entities: EntityReader, trackId = 'v1'): string => clipsOf(entities).filter(clip => clip.trackId === trackId)
  .toSorted((a, b) => a.startTime - b.startTime).map(clip => `${idOf(clip)}@${Number(clip.startTime.toFixed(3))}+${Number(clip.duration.toFixed(3))}`).join(' ');
export const fieldOf = (entities: EntityReader, id: string, field: string): JsonValue | undefined => (readAggregate(entities, clipKey(id))?.value as Fields | undefined)?.[field];
/** Broken timeline rules, empty when all hold. */
export function brokenRules(entities: EntityReader): string[] {
  const clips = clipsOf(entities), tracks = readTracks(entities, COMP);
  return [...clips.filter(clip => !tracks.has(clip.trackId)).map(clip => `${idOf(clip)} has no track`),
    ...overlappingPairs(clips, tracks, new Set(clips.map(clip => clip.key))).map(pair => `overlap ${pair.join(' ')}`)];
}
