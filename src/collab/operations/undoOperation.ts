import type { EntityDTO, EntityKey } from '../../services/project/repository/contracts';
import type { OperationBody } from '../protocol';
import { readAggregate, rootKey, type EntityReader, type EntityWrite } from './aggregate';
import { applyOperation, type LostStep, type RejectionCode } from './applyOperation';
import { buildOperation, deriveOperation, stateBefore, type OperationMeta } from './deriveOperation';
import {
  compositionOf,
  isClipKey,
  overlappingPairs,
  pairId,
  readClips,
  readTracks,
  sameTiming,
  timingOf,
} from './timelineState';

export type UndoPlan =
  /** `kept`: parts of the step that stay because someone else changed or uses them. */
  | { status: 'ready'; body: OperationBody; kept: LostStep[] }
  | { status: 'nothing'; kept: LostStep[] }
  | { status: 'blocked'; code: RejectionCode; entities: EntityKey[] };

/** One own operation as undo needs it. `overlaps`: clips that lay on top of each other before it, see `overlapsBefore`. */
export interface UndoableOperation {
  writes: readonly EntityWrite[];
  overlaps: readonly string[];
}
/** Pairs of clips that lay on top of each other before `writes`: only these may come back with an undo. Nearly always none. */
export function overlapsBefore(after: EntityReader, writes: readonly EntityWrite[]): string[] {
  const before = stateBefore(after, writes),
    touched = new Map<string, Set<EntityKey>>();
  for (const key of new Set(writes.map(write => rootKey(write.entityKey)))) {
    if (
      !isClipKey(key) ||
      sameTiming(timingOf(readAggregate(before, key)?.value), timingOf(readAggregate(after, key)?.value))
    )
      continue;
    const composition = compositionOf(key)!,
      keys = touched.get(composition);
    if (keys) keys.add(key);
    else touched.set(composition, new Set([key]));
  }
  return [...touched].flatMap(([composition, keys]) =>
    overlappingPairs(readClips(before, composition), readTracks(before, composition), keys).map(pair =>
      pairId(...pair),
    ),
  );
}
/** The same for a row of past steps, oldest first: walks back from the state after the last one. */
export function walkOverlaps<Step extends { writes: readonly EntityWrite[] }>(
  current: EntityReader,
  steps: readonly Step[],
): (Step & { overlaps: string[] })[] {
  const past = new Map<EntityKey, EntityDTO | null>(),
    reader: EntityReader = { get: key => (past.has(key) ? (past.get(key) ?? undefined) : current.get(key)) };
  return steps
    .toReversed()
    .map(step => {
      const overlaps = overlapsBefore(reader, step.writes);
      for (const write of step.writes) past.set(write.entityKey, write.before);
      return { ...step, overlaps };
    })
    .toReversed();
}
/** Someone else's clip can lie where the undo puts a clip back: that is a conflict, not the author's intention. */
const allowing = (body: OperationBody, allowed: ReadonlySet<string>): OperationBody => {
  const { overlaps, ...rest } = body,
    kept = overlaps?.filter(pair => allowed.has(pairId(...pair))) ?? [];
  return kept.length ? { ...rest, overlaps: kept } : rest;
};
/**
 * Guarded, with deletions first: a guarded list removal keeps the entry while its object still exists, and steps
 * come in key order, where `membership/…` sorts before `track/…`. Without this, undoing a paste that made a track
 * deleted the track but kept it in the track list, and the project could no longer be shown.
 */
const guarded = (body: OperationBody): OperationBody => ({
  ...body,
  steps: [
    ...body.steps.filter(step => step.kind === 'delete'),
    ...body.steps.filter(step => step.kind !== 'delete'),
  ].map(step => ({ ...step, guard: true as const })),
});
const overlay = (base: EntityReader, writes: readonly EntityWrite[], side: 'before' | 'after'): EntityReader => {
  const values = new Map<EntityKey, EntityDTO | null>(writes.map(write => [write.entityKey, write[side]]));
  return { get: key => (values.has(key) ? (values.get(key) ?? undefined) : base.get(key)) };
};

/**
 * Operation that takes back one own step on the current state. `steps` are its operations, oldest
 * first. Every part is guarded: it applies only while the value is still the own one, also when someone else's
 * change reaches the sequencer first.
 */
export function planUndo(current: EntityReader, steps: readonly UndoableOperation[], meta: OperationMeta): UndoPlan {
  const kept: LostStep[] = [],
    working = new Map<EntityKey, EntityDTO | null>(),
    original = new Map<EntityKey, EntityDTO | null>();
  const state: EntityReader = { get: key => (working.has(key) ? (working.get(key) ?? undefined) : current.get(key)) };
  let single: OperationBody | null = null;
  const allowed = new Set(steps.flatMap(step => step.overlaps));
  for (const { writes } of steps.toReversed()) {
    const keys = [...new Set(writes.map(write => rootKey(write.entityKey)))].toSorted();
    const body = allowing(
      guarded(buildOperation(keys, overlay(state, writes, 'after'), overlay(state, writes, 'before'), meta, true)),
      allowed,
    );
    if (!body.steps.length) continue;
    const outcome = applyOperation(state, body);
    if (outcome.status === 'rejected') return { status: 'blocked', code: outcome.code, entities: outcome.entities };
    if (outcome.status === 'redundant') continue;
    kept.push(...outcome.lost);
    single = body;
    for (const write of outcome.writes) {
      if (!original.has(write.entityKey)) original.set(write.entityKey, write.before);
      working.set(write.entityKey, write.after);
    }
  }
  const changes = [...working].map(([entityKey, after]): EntityWrite => ({
    entityKey,
    before: original.get(entityKey) ?? null,
    after,
  }));
  if (!changes.length || !single) return { status: 'nothing', kept };
  if (steps.length === 1) return { status: 'ready', body: single, kept };
  const combined = deriveOperation(changes, state, meta);
  return combined
    ? { status: 'ready', body: allowing(guarded(combined.body), allowed), kept }
    : { status: 'nothing', kept };
}
