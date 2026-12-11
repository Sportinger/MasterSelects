import type { Keyframe } from '../../../types/keyframes';
import type { TimelineClip } from '../../../types/timeline';

// Reading a fade from keyframes: which keyframes form the fade on a clip edge, how long it is, and
// the level it runs to. fadeKeyframePlan.ts writes fades; the timeline drawing and the level rows read them.

const FADE_TIME_TOLERANCE = 0.01;

function nearlyEquals(left: number, right: number, tolerance = FADE_TIME_TOLERANCE): boolean {
  return Math.abs(left - right) <= tolerance;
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
