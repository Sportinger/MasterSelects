import type { Keyframe, TimelineClip } from '../../../types';
import { uniqueIds } from './editOperationResults';

const FADE_DURATION_EPSILON = 0.01;
const FADE_TIME_TOLERANCE = 0.01;

function nearlyEquals(left: number, right: number, tolerance = FADE_TIME_TOLERANCE): boolean {
  return Math.abs(left - right) <= tolerance;
}

function clampFadeDuration(duration: number, clipDuration: number): number {
  return Math.max(0, Math.min(duration, clipDuration * 0.5));
}

function sanitizeKeyframeIdPart(value: string): string {
  return value.replace(/[^a-zA-Z0-9_-]/g, '_');
}

function createStableFadeKeyframeId(
  operationId: string,
  clipId: string,
  edge: 'left' | 'right',
  point: 'zero' | 'one',
  existingIds: Set<string>,
): string {
  const base = `kf_fade_${sanitizeKeyframeIdPart(clipId)}_${edge}_${point}_${sanitizeKeyframeIdPart(operationId)}`;
  if (!existingIds.has(base)) return base;

  let index = 1;
  while (existingIds.has(`${base}_${index}`)) index += 1;
  return `${base}_${index}`;
}

/**
 * Fade pair on one clip edge: the silent keyframe at the edge and the plateau keyframe next to it.
 * The plateau holds the clip's level (any value, not only 1): a fade runs from silence to the level
 * that is set, the same shape the phone Volume sheet writes (phoneAudioLevels.ts).
 */
export function findFadePair(
  keyframes: readonly Keyframe[],
  property: string,
  edge: 'left' | 'right',
  clipDuration: number,
): { zeroKeyframe?: Keyframe; oneKeyframe?: Keyframe } {
  return fadePairOfCurve(keyframes.filter(keyframe => keyframe.property === property), edge, clipDuration);
}

/** findFadePair on plain curve points (time and value), e.g. the drawn fade curve of a clip. */
export function fadePairOfCurve<T extends { time: number; value: number }>(
  points: readonly T[],
  edge: 'left' | 'right',
  clipDuration: number,
): { zeroKeyframe?: T; oneKeyframe?: T } {
  const sorted = points.toSorted((left, right) => left.time - right.time);
  if (sorted.length < 2) return {};
  const half = Math.max(clipDuration * 0.5, FADE_TIME_TOLERANCE);

  if (edge === 'left') {
    const first = sorted[0];
    const next = sorted[1];
    if (!nearlyEquals(first.time, 0) || !nearlyEquals(first.value, 0)) return {};
    const plateau = next.time > FADE_TIME_TOLERANCE && next.time <= half + FADE_TIME_TOLERANCE ? next : undefined;
    return { zeroKeyframe: first, oneKeyframe: plateau };
  }

  const last = sorted[sorted.length - 1];
  const previous = sorted[sorted.length - 2];
  if (!nearlyEquals(last.time, clipDuration) || !nearlyEquals(last.value, 0)) return {};
  const plateau = previous.time >= clipDuration - half - FADE_TIME_TOLERANCE
    && previous.time < clipDuration - FADE_TIME_TOLERANCE ? previous : undefined;
  return { zeroKeyframe: last, oneKeyframe: plateau };
}

/** Duration of the fade on one edge of a curve, 0 without a complete fade pair. */
export function fadeDurationOfCurve(
  points: readonly { time: number; value: number }[],
  edge: 'left' | 'right',
  clipDuration: number,
): number {
  const { zeroKeyframe, oneKeyframe } = fadePairOfCurve(points, edge, clipDuration);
  if (!zeroKeyframe || !oneKeyframe) return 0;
  return Math.max(0, edge === 'left' ? oneKeyframe.time : clipDuration - oneKeyframe.time);
}

/** Duration of the fade on one edge, 0 without a complete fade pair. */
export function fadeDurationOf(
  keyframes: readonly Keyframe[],
  property: string,
  edge: 'left' | 'right',
  clipDuration: number,
): number {
  return fadeDurationOfCurve(keyframes.filter(keyframe => keyframe.property === property), edge, clipDuration);
}

const FADE_LEVEL_TOLERANCE = 1e-3;

/**
 * The plateau keyframes when a property's keyframes are nothing but fades: silent at the clip
 * edge(s) with one flat level in between ([0, L], [L, 0], [0, L, L, 0] or [0, L, 0]). Null for
 * anything else (drawn automation). A level change then moves the plateau with the level.
 */
export function fadeEnvelopePlateau(
  keyframes: readonly Keyframe[],
  property: string,
  clipDuration: number,
): Keyframe[] | null {
  const own = keyframes.filter(keyframe => keyframe.property === property).toSorted((left, right) => left.time - right.time);
  if (own.length < 2) return null;
  const left = findFadePair(own, property, 'left', clipDuration);
  const right = findFadePair(own, property, 'right', clipDuration);
  const startsSilent = Boolean(left.zeroKeyframe && left.oneKeyframe);
  const endsSilent = Boolean(right.zeroKeyframe && right.oneKeyframe);
  if (!startsSilent && !endsSilent) return null;
  const plateau = own.slice(startsSilent ? 1 : 0, endsSilent ? own.length - 1 : own.length);
  if (plateau.length < 1 || plateau.length > 2 || (plateau.length === 2 && !(startsSilent && endsSilent))) return null;
  const level = plateau[0].value;
  return plateau.every(keyframe => Math.abs(keyframe.value - level) <= FADE_LEVEL_TOLERANCE) ? plateau : null;
}

/** The level a fade runs to: the property's static value on the clip (opacity, audio Volume level). */
export function fadeTargetLevel(clip: TimelineClip, property: string): number {
  if (property === 'opacity') {
    const opacity = clip.transform?.opacity;
    return typeof opacity === 'number' && Number.isFinite(opacity) ? opacity : 1;
  }
  const parts = property.split('.');
  if (parts.length === 3 && parts[0] === 'effect') {
    const value = clip.effects?.find(effect => effect.id === parts[1])?.params?.[parts[2]];
    return typeof value === 'number' && Number.isFinite(value) ? value : 1;
  }
  return 1;
}

/** Properties whose fade-only keyframes follow the static level: opacity and the audio Volume level. */
export function isFadeLevelProperty(clip: TimelineClip, property: string): boolean {
  if (property === 'opacity') return true;
  const parts = property.split('.');
  return parts.length === 3 && parts[0] === 'effect' && parts[2] === 'volume'
    && clip.effects?.some(effect => effect.id === parts[1] && effect.type === 'audio-volume') === true;
}

function resolveFadeKeyframePair(
  keyframes: readonly Keyframe[],
  property: string,
  edge: 'left' | 'right',
  clipDuration: number,
  zeroKeyframeId?: string,
  oneKeyframeId?: string,
): { zeroKeyframe?: Keyframe; oneKeyframe?: Keyframe } {
  const keyframesById = new Map(keyframes.map(keyframe => [keyframe.id, keyframe]));
  const inferred = findFadePair(keyframes, property, edge, clipDuration);
  return {
    zeroKeyframe: zeroKeyframeId ? keyframesById.get(zeroKeyframeId) ?? inferred.zeroKeyframe : inferred.zeroKeyframe,
    oneKeyframe: oneKeyframeId ? keyframesById.get(oneKeyframeId) ?? inferred.oneKeyframe : inferred.oneKeyframe,
  };
}

function upsertFadeKeyframe(
  existingKeyframe: Keyframe | undefined,
  fallbackId: string,
  clipId: string,
  property: Keyframe['property'],
  time: number,
  value: number,
  easing: Keyframe['easing'],
): Keyframe {
  if (existingKeyframe) {
    return {
      ...existingKeyframe,
      clipId,
      property,
      time,
      value,
    };
  }

  return {
    id: fallbackId,
    clipId,
    property,
    time,
    value,
    easing,
  };
}

export function applyFadeKeyframePlan(
  operationId: string,
  clip: TimelineClip,
  keyframePlan: {
    property: Keyframe['property'];
    edge: 'left' | 'right';
    duration: number;
    zeroKeyframeId?: string;
    oneKeyframeId?: string;
    createdKeyframeIds?: readonly string[];
    removedKeyframeIds?: readonly string[];
  },
  requestedDuration: number,
  clipKeyframes: Map<string, Keyframe[]>,
): { clipKeyframes: Map<string, Keyframe[]>; changed: boolean; removedKeyframeIds: string[] } {
  const existingKeyframes = clipKeyframes.get(clip.id) ?? [];
  const existingIds = new Set(existingKeyframes.map(keyframe => keyframe.id));
  const resolvedDuration = clampFadeDuration(requestedDuration, clip.duration);
  const pair = resolveFadeKeyframePair(
    existingKeyframes,
    keyframePlan.property,
    keyframePlan.edge,
    clip.duration,
    keyframePlan.zeroKeyframeId,
    keyframePlan.oneKeyframeId,
  );
  const removableIds = uniqueIds([
    pair.zeroKeyframe?.id,
    pair.oneKeyframe?.id,
    ...(keyframePlan.removedKeyframeIds ?? []),
  ].filter((keyframeId): keyframeId is string => Boolean(keyframeId)));

  // The fade runs to the level that is set, not to 1 (A1): a clip at -6 dB fades to -6 dB.
  const level = fadeTargetLevel(clip, keyframePlan.property);
  const otherEdge = findFadePair(existingKeyframes, keyframePlan.property, keyframePlan.edge === 'left' ? 'right' : 'left', clip.duration);
  const otherPlateauId = otherEdge.zeroKeyframe && otherEdge.oneKeyframe && !removableIds.includes(otherEdge.oneKeyframe.id)
    ? otherEdge.oneKeyframe.id : undefined;
  let nextKeyframes = existingKeyframes
    .filter(keyframe => !removableIds.includes(keyframe.id))
    // A fade pair written before A1 peaks at 1: touching either fade brings both to the level.
    .map(keyframe => keyframe.id === otherPlateauId && keyframe.value !== level ? { ...keyframe, value: level } : keyframe);

  if (resolvedDuration > FADE_DURATION_EPSILON) {
    const zeroTime = keyframePlan.edge === 'left' ? 0 : clip.duration;
    const oneTime = keyframePlan.edge === 'left' ? resolvedDuration : clip.duration - resolvedDuration;
    const plannedZeroId = keyframePlan.zeroKeyframeId ?? keyframePlan.createdKeyframeIds?.[0];
    const plannedOneId = keyframePlan.oneKeyframeId ?? keyframePlan.createdKeyframeIds?.[1];
    const zeroId = plannedZeroId && !existingIds.has(plannedZeroId)
      ? plannedZeroId
      : pair.zeroKeyframe?.id ?? createStableFadeKeyframeId(operationId, clip.id, keyframePlan.edge, 'zero', existingIds);
    existingIds.add(zeroId);
    const oneId = plannedOneId && !existingIds.has(plannedOneId)
      ? plannedOneId
      : pair.oneKeyframe?.id ?? createStableFadeKeyframeId(operationId, clip.id, keyframePlan.edge, 'one', existingIds);

    nextKeyframes = [
      ...nextKeyframes,
      upsertFadeKeyframe(
        pair.zeroKeyframe,
        zeroId,
        clip.id,
        keyframePlan.property,
        zeroTime,
        0,
        keyframePlan.edge === 'left' ? 'ease-out' : 'linear',
      ),
      upsertFadeKeyframe(
        pair.oneKeyframe,
        oneId,
        clip.id,
        keyframePlan.property,
        oneTime,
        level,
        keyframePlan.edge === 'left' ? 'linear' : 'ease-in',
      ),
    ];
  }

  nextKeyframes = nextKeyframes.toSorted((left, right) => left.time - right.time);
  const changed = JSON.stringify(existingKeyframes) !== JSON.stringify(nextKeyframes);
  if (!changed) {
    return { clipKeyframes, changed: false, removedKeyframeIds: [] };
  }
  const nextKeyframeIds = new Set(nextKeyframes.map(keyframe => keyframe.id));
  const removedKeyframeIds = existingKeyframes
    .filter(keyframe => !nextKeyframeIds.has(keyframe.id))
    .map(keyframe => keyframe.id);

  const nextMap = new Map(clipKeyframes);
  if (nextKeyframes.length > 0) {
    nextMap.set(clip.id, nextKeyframes);
  } else {
    nextMap.delete(clip.id);
  }

  return { clipKeyframes: nextMap, changed: true, removedKeyframeIds };
}

export function applyFadeCancel(
  clipId: string,
  discardKeyframeIds: readonly string[],
  clipKeyframes: Map<string, Keyframe[]>,
): { clipKeyframes: Map<string, Keyframe[]>; changed: boolean; removedKeyframeIds: string[] } {
  if (discardKeyframeIds.length === 0) {
    return { clipKeyframes, changed: false, removedKeyframeIds: [] };
  }

  const discardIds = new Set(discardKeyframeIds);
  const existingKeyframes = clipKeyframes.get(clipId) ?? [];
  const nextKeyframes = existingKeyframes.filter(keyframe => !discardIds.has(keyframe.id));
  const removedKeyframeIds = existingKeyframes
    .filter(keyframe => discardIds.has(keyframe.id))
    .map(keyframe => keyframe.id);
  if (removedKeyframeIds.length === 0) {
    return { clipKeyframes, changed: false, removedKeyframeIds: [] };
  }

  const nextMap = new Map(clipKeyframes);
  if (nextKeyframes.length > 0) {
    nextMap.set(clipId, nextKeyframes);
  } else {
    nextMap.delete(clipId);
  }
  return { clipKeyframes: nextMap, changed: true, removedKeyframeIds };
}
