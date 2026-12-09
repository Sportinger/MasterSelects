import type { EntityKey, JsonValue } from '../../services/project/repository/contracts';
import { entityKey } from '../../services/project/repository/domains/jsonBoundary';
import { isCommentKey } from './commentKeys';
import { aggregateWrites, isObject, readAggregate, type EntityReader, type EntityWrite } from '../operations/aggregate';
import { deriveOperation } from '../operations/deriveOperation';
import type { OperationBody } from '../protocol';
import { readClips, topFields, type PlacedClip } from '../operations/timelineState';

/** Points as x, y pairs between 0 and 1 of the picture. */
export interface Stroke {
  color: string;
  points: number[];
}
/** The moment of a clip a comment is about, in the clip's own source time, so it moves along when the cut changes. */
export interface CommentAnchor {
  clip: string;
  media: string;
  source: number;
}
/**
 * Part of the project, stored as one object per comment under `comments/<member>/<id>`. The key names the author, so
 * people who may only comment can change nothing but their own.
 */
export interface ReviewComment {
  id: string;
  name: string;
  text: string;
  createdAt: number;
  composition: string;
  /** Where it was made; shown while its clip is gone. */ time: number;
  anchor?: CommentAnchor;
  strokes?: Stroke[];
  /** Key of the comment this one answers. */ replyTo?: EntityKey;
  resolved?: boolean;
}
export interface PlacedComment extends ReviewComment {
  key: EntityKey;
  member: string;
  /** Where it is in the cut now. */ at: number;
  /** Its clip is no longer in the cut. */ lost: boolean;
}

const MAX_POINTS = 600,
  MAX_STROKES = 30,
  MIN_STEP = 0.003,
  MAX_LIVE_NUMBERS = 1000,
  EDGE = 0.0005;

interface Source {
  key: EntityKey;
  name: string;
  media: string;
  track: string;
  start: number;
  end: number;
  inPoint: number;
  outPoint: number;
  speed: number;
  reversed: boolean;
}
function sources(entities: EntityReader, composition: string): Source[] {
  return readClips(entities, composition).map((clip: PlacedClip) => {
    const fields = topFields(entities, clip.key) ?? {},
      speed = Math.abs(typeof fields.speed === 'number' && fields.speed ? fields.speed : 1),
      inPoint = clip.inPoint ?? 0;
    const name = typeof fields.name === 'string' ? fields.name : '';
    return {
      key: clip.key,
      name,
      media: typeof fields.mediaId === 'string' && fields.mediaId ? fields.mediaId : name,
      track: clip.trackId,
      start: clip.startTime,
      end: clip.startTime + clip.duration,
      inPoint,
      outPoint: clip.outPoint ?? inPoint + clip.duration * speed,
      speed,
      reversed: fields.reversed === true,
    };
  });
}
const sourceAt = (clip: Source, time: number): number =>
  clip.reversed ? clip.outPoint - (time - clip.start) * clip.speed : clip.inPoint + (time - clip.start) * clip.speed;
const timeOf = (clip: Source, source: number): number =>
  clip.start + (clip.reversed ? clip.outPoint - source : source - clip.inPoint) / clip.speed;
const holds = (clip: Source, time: number): boolean => time >= clip.start - EDGE && time < clip.end - EDGE;

/** What a comment at this moment hangs on: the topmost picture there, otherwise a sound. */
export function anchorAt(entities: EntityReader, composition: string, time: number): CommentAnchor | undefined {
  const there = sources(entities, composition).filter(clip => holds(clip, time));
  const order = (
    (readAggregate(entities, entityKey('membership', composition, 'tracks'))?.value as JsonValue[] | undefined) ?? []
  ).map(item => (isObject(item) ? String(item.$repositoryEntity) : ''));
  const rank = (clip: Source): number => {
    const key = entityKey('track', composition, clip.track);
    return order.indexOf(key) + (topFields(entities, key)?.type === 'video' ? 0 : order.length);
  };
  const clip = there.toSorted((a, b) => rank(a) - rank(b))[0];
  return clip && { clip: clip.key, media: clip.media, source: Math.round(sourceAt(clip, time) * 1e4) / 1e4 };
}
/** All comments with their present place in the cut, in timeline order. A split or copied clip keeps them. */
export function readComments(entities: ReadonlyMap<EntityKey, unknown> & EntityReader): PlacedComment[] {
  const clips = new Map<string, Source[]>(),
    result: PlacedComment[] = [];
  for (const key of entities.keys()) {
    if (!isCommentKey(key) || key.includes('/block/')) continue;
    const value = readAggregate(entities, key)?.value;
    if (
      !isObject(value) ||
      typeof value.text !== 'string' ||
      typeof value.composition !== 'string' ||
      typeof value.time !== 'number'
    )
      continue;
    const comment = value as unknown as ReviewComment,
      { anchor, composition } = comment;
    let at = comment.time,
      lost = false;
    if (anchor) {
      let there = clips.get(composition);
      if (!there) {
        there = sources(entities, composition);
        clips.set(composition, there);
      }
      const own = there.find(clip => clip.key === anchor.clip);
      const fits = (clip: Source): boolean => holds(clip, timeOf(clip, anchor.source));
      // The other part of a split clip is closest to where the own clip would show that moment.
      const near = own ? timeOf(own, anchor.source) : comment.time,
        distance = (clip: Source): number => Math.abs(timeOf(clip, anchor.source) - near);
      const now =
        own && fits(own)
          ? own
          : there
              .filter(clip => clip.media === anchor.media && fits(clip))
              .toSorted((x, y) => distance(x) - distance(y))[0];
      if (now) at = timeOf(now, anchor.source);
      else {
        lost = true;
        if (own) at = Math.min(Math.max(timeOf(own, anchor.source), own.start), own.end);
      }
    }
    result.push({ ...comment, key, member: decodeURIComponent(key.split('/')[1]!), at: Math.max(0, at), lost });
  }
  return result.toSorted((a, b) => a.at - b.at || a.createdAt - b.createdAt);
}
export function commentWrites(entities: EntityReader, key: EntityKey, comment: ReviewComment | null): EntityWrite[] {
  return aggregateWrites(
    entities,
    key,
    comment && { type: 'comment-aggregate', value: comment as unknown as JsonValue, blobs: [], references: [] },
  );
}
/** The same edit for a device that holds no project files. */
export function commentOperation(
  entities: EntityReader,
  key: EntityKey,
  comment: ReviewComment | null,
  label: string,
): OperationBody | null {
  const changes = commentWrites(entities, key, comment),
    after = new Map(changes.map(change => [change.entityKey, change.after]));
  return (
    deriveOperation(
      changes,
      { get: entity => (after.has(entity) ? (after.get(entity) ?? undefined) : entities.get(entity)) },
      { label, source: 'user', createdAt: Date.now() },
    )?.body ?? null
  );
}
/** Without the derived fields. */
export function storedComment({
  key: _key,
  member: _member,
  at: _at,
  lost: _lost,
  ...comment
}: PlacedComment): ReviewComment {
  return comment;
}

/** Adds a point to the line being drawn; tiny steps are left out, so a drawing stays small enough to send live. */
export function extendStroke(stroke: Stroke, x: number, y: number): Stroke {
  const { points } = stroke,
    round = (value: number): number => Math.round(Math.min(Math.max(value, 0), 1) * 1e4) / 1e4;
  if (
    points.length >= MAX_POINTS * 2 ||
    (points.length && Math.hypot(x - points.at(-2)!, y - points.at(-1)!) < MIN_STEP)
  )
    return stroke;
  return { ...stroke, points: [...points, round(x), round(y)] };
}
/** What fits into the live state; the comment itself carries the whole drawing. */
export function liveSketch(strokes: readonly Stroke[]): Stroke[] {
  const result: Stroke[] = [];
  let room = MAX_LIVE_NUMBERS;
  for (const stroke of strokes.toReversed()) {
    const points = stroke.points.slice(-room);
    room -= points.length;
    result.unshift({ ...stroke, points });
    if (room <= 0) break;
  }
  return result;
}
export const mayAddStroke = (strokes: readonly Stroke[]): boolean => strokes.length < MAX_STROKES;
