import type { EntityKey } from '../../services/project/repository/contracts';
import type { ClipTiming, PlaceStep, RippleStep } from '../protocol';
import { TIME_EPSILON, clipEnd, type PlacedClip } from './timelineState';

const MAX_SHIFT_CANDIDATES = 8;
const near = (a: number, b: number): boolean => Math.abs(a - b) <= TIME_EPSILON;
const isMove = (step: PlaceStep): boolean => !step.seen
  || (step.seen.startTime !== step.value.startTime && clipEnd(step.seen) !== clipEnd(step.value)) || step.seen.trackId !== step.value.trackId;

/** How far others moved a clip as a whole since the author saw it; a trim by others is no movement. */
function selfShift(current: ClipTiming, seen: ClipTiming): number {
  const shift = current.startTime - seen.startTime;
  return near(clipEnd(current) - clipEnd(seen), shift) ? shift : 0;
}

/**
 * How far the target place may have moved since the author looked, best first: what all neighbours agree on,
 * then the smallest displacement. The caller takes the first one that keeps the timeline rules.
 */
export function shiftCandidates(steps: readonly PlaceStep[], current: ReadonlyMap<EntityKey, PlacedClip>): number[] {
  const shifts: number[] = [];
  for (const step of steps) {
    if (step.follows || !isMove(step)) continue;
    for (const witness of step.witnesses) {
      const clip = current.get(witness.clip);
      if (!clip || clip.trackId !== step.value.trackId) continue;
      const shift = (witness.edge === 'start' ? clip.startTime : clipEnd(clip)) - witness.time;
      shifts.push(near(shift, 0) ? 0 : shift);
    }
  }
  if (shifts.length && shifts.every(shift => near(shift, shifts[0]!))) return near(shifts[0]!, 0) ? [0] : [shifts[0]!, 0];
  const unique = [0, ...shifts].filter((shift, index, all) => all.findIndex(other => near(other, shift)) === index);
  return unique.toSorted((a, b) => Math.abs(a) - Math.abs(b) || b - a).slice(0, MAX_SHIFT_CANDIDATES);
}

/** Resolved timing of one clip, or null when the trims of two people leave nothing of it. */
export function resolvePlacement(step: PlaceStep, current: ClipTiming, shift: number, clips: ReadonlyMap<EntityKey, PlacedClip>, followed?: ClipTiming | null): ClipTiming | null {
  const { seen, value } = step;
  const next: ClipTiming = { ...current };
  for (const field of ['inPoint', 'outPoint'] as const) if (!seen || seen[field] !== value[field]) {
    if (value[field] === undefined) delete next[field]; else next[field] = value[field];
  }
  if (!seen || seen.trackId !== value.trackId) next.trackId = value.trackId;
  if (step.follows && followed) {
    const lead = clips.get(step.follows);
    next.startTime = value.startTime + (lead ? selfShift(lead, followed) : 0); next.duration = value.duration;
  } else if (isMove(step)) {
    next.startTime = value.startTime + shift;
    // A move keeps a trim someone else made meanwhile.
    next.duration = seen && seen.duration === value.duration ? current.duration : value.duration;
  } else if (seen) {
    const own = selfShift(current, seen);
    const startChanged = seen.startTime !== value.startTime, endChanged = clipEnd(seen) !== clipEnd(value);
    const start = startChanged ? value.startTime + own : current.startTime;
    const end = endChanged ? clipEnd(value) + own : clipEnd(current);
    if (startChanged || endChanged) {
      const untouched = current.duration === seen.duration;
      next.startTime = start; next.duration = untouched ? value.duration : end - start;
    } else if (seen.duration !== value.duration) next.duration = value.duration;
  }
  if (next.startTime < -TIME_EPSILON || next.duration < 0 || (next.duration === 0 && value.duration > 0)) return null;
  if (next.startTime < 0) next.startTime = 0;
  return next;
}

/** New start times of a ripple, or null when it would push a clip before the start of the timeline. */
export function resolveRipple(step: RippleStep, clips: readonly PlacedClip[], excluded: ReadonlySet<EntityKey>, isGone: (key: EntityKey) => boolean): Map<EntityKey, number> | null {
  const byKey = new Map(clips.map(clip => [clip.key, clip]));
  const first = step.clips.map(key => byKey.get(key)).find(clip => clip?.trackId === step.trackId && !excluded.has(clip.key));
  const result = new Map<EntityKey, number>();
  if (!first) return result;
  // Someone else already closed the gap of a clip both deleted: move only by what is left to close.
  const closed = (step.closes ?? []).filter(([key]) => isGone(key)).reduce((sum, [, duration]) => sum + duration, 0);
  const delta = closed ? Math.min(0, step.delta + closed) : step.delta;
  if (Math.abs(delta) <= TIME_EPSILON && closed) return result;
  const exact = new Map((step.exact ?? []).map(([key, seen, value]) => [key, { seen, value }]));
  for (const clip of clips) {
    if (clip.trackId !== step.trackId || excluded.has(clip.key) || clip.startTime < first.startTime - TIME_EPSILON) continue;
    const known = exact.get(clip.key);
    const start = !closed && known && known.seen === clip.startTime ? known.value : clip.startTime + delta;
    if (start < -TIME_EPSILON) return null;
    result.set(clip.key, Math.max(0, start));
  }
  return result;
}
