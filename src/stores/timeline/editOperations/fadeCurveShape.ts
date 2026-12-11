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
  // A plateau below full level counts only on a pure fade curve (silent edges around one flat level),
  // never on drawn automation that merely starts or ends silent. Plateaus at 1 are the fades of old projects.
  const fadeOnly = isFadeOnlyCurve(sorted, clipDuration);
  const accepts = (plateau: T) => fadeOnly || plateau.value >= LEGACY_FULL_LEVEL;

  if (edge === 'left') {
    const first = sorted[0];
    const next = sorted[1];
    if (!nearlyEquals(first.time, 0) || !nearlyEquals(first.value, 0)) return {};
    const plateau = next.time > FADE_TIME_TOLERANCE && next.time <= half + FADE_TIME_TOLERANCE && accepts(next) ? next : undefined;
    return { zeroKeyframe: first, oneKeyframe: plateau };
  }

  const last = sorted[sorted.length - 1];
  const previous = sorted[sorted.length - 2];
  if (!nearlyEquals(last.time, clipDuration) || !nearlyEquals(last.value, 0)) return {};
  const plateau = previous.time >= clipDuration - half - FADE_TIME_TOLERANCE
    && previous.time < clipDuration - FADE_TIME_TOLERANCE && accepts(previous) ? previous : undefined;
  return { zeroKeyframe: last, oneKeyframe: plateau };
}

const LEGACY_FULL_LEVEL = 0.99;

/** Silent at one or both clip edges with one flat level in between: [0, L], [L, 0], [0, L, L, 0] or [0, L, 0]. */
function isFadeOnlyCurve(sorted: readonly { time: number; value: number }[], clipDuration: number): boolean {
  const startsSilent = nearlyEquals(sorted[0].time, 0) && nearlyEquals(sorted[0].value, 0);
  const lastIndex = sorted.length - 1;
  const endsSilent = lastIndex > 0 && nearlyEquals(sorted[lastIndex].time, clipDuration) && nearlyEquals(sorted[lastIndex].value, 0);
  if (!startsSilent && !endsSilent) return false;
  const plateau = sorted.slice(startsSilent ? 1 : 0, endsSilent ? lastIndex : sorted.length);
  if (plateau.length < 1 || plateau.length > 2 || (plateau.length === 2 && !(startsSilent && endsSilent))) return false;
  return plateau.every(point => Math.abs(point.value - plateau[0].value) <= 1e-3);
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

/**
 * fadeEnvelopePlateau, but only while the clip-local time lies on the plateau: from the end of the fade-in
 * (or the clip start) to the start of the fade-out (or the clip end). On a fade slope or edge a typed value
 * is meant for that spot, so the caller keys it there instead.
 */
export function fadeEnvelopePlateauAt(
  keyframes: readonly Keyframe[],
  property: string,
  clipDuration: number,
  localTime: number,
): Keyframe[] | null {
  const plateau = fadeEnvelopePlateau(keyframes, property, clipDuration);
  if (!plateau) return null;
  const own = keyframes.filter(keyframe => keyframe.property === property);
  const first = plateau[0], last = plateau[plateau.length - 1];
  const start = own.some(keyframe => keyframe.time < first.time - FADE_TIME_TOLERANCE) ? first.time : 0;
  const end = own.some(keyframe => keyframe.time > last.time + FADE_TIME_TOLERANCE) ? last.time : clipDuration;
  return localTime >= start - FADE_TIME_TOLERANCE && localTime <= end + FADE_TIME_TOLERANCE ? plateau : null;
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
