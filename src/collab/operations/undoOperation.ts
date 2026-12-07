import type { EntityDTO, EntityKey } from '../../services/project/repository/contracts';
import type { OperationBody } from '../protocol';
import { rootKey, type EntityReader, type EntityWrite } from './aggregate';
import { applyOperation, type LostStep, type RejectionCode } from './applyOperation';
import { buildOperation, deriveOperation, type OperationMeta } from './deriveOperation';

export type UndoPlan =
  /** `kept`: parts of the step that stay because someone else changed or uses them. */
  | { status: 'ready'; body: OperationBody; kept: LostStep[] }
  | { status: 'nothing'; kept: LostStep[] }
  | { status: 'blocked'; code: RejectionCode; entities: EntityKey[] };

const guarded = (body: OperationBody): OperationBody => ({ ...body, steps: body.steps.map(step => ({ ...step, guard: true as const })) });
const overlay = (base: EntityReader, writes: readonly EntityWrite[], side: 'before' | 'after'): EntityReader => {
  const values = new Map<EntityKey, EntityDTO | null>(writes.map(write => [write.entityKey, write[side]]));
  return { get: key => values.has(key) ? values.get(key) ?? undefined : base.get(key) };
};

/**
 * Operation that takes back one own step on the current state. `steps` are the changes of its operations, oldest
 * first. Every part is guarded: it applies only while the value is still the own one, also when someone else's
 * change reaches the sequencer first.
 */
export function planUndo(current: EntityReader, steps: readonly (readonly EntityWrite[])[], meta: OperationMeta): UndoPlan {
  const kept: LostStep[] = [], working = new Map<EntityKey, EntityDTO | null>(), original = new Map<EntityKey, EntityDTO | null>();
  const state: EntityReader = { get: key => working.has(key) ? working.get(key) ?? undefined : current.get(key) };
  let single: OperationBody | null = null;
  for (const writes of steps.toReversed()) {
    const keys = [...new Set(writes.map(write => rootKey(write.entityKey)))].toSorted();
    const body = guarded(buildOperation(keys, overlay(state, writes, 'after'), overlay(state, writes, 'before'), meta, true));
    if (!body.steps.length) continue;
    const outcome = applyOperation(state, body);
    if (outcome.status === 'rejected') return { status: 'blocked', code: outcome.code, entities: outcome.entities };
    if (outcome.status === 'redundant') continue;
    kept.push(...outcome.lost); single = body;
    for (const write of outcome.writes) {
      if (!original.has(write.entityKey)) original.set(write.entityKey, write.before);
      working.set(write.entityKey, write.after);
    }
  }
  const changes = [...working].map(([entityKey, after]): EntityWrite => ({ entityKey, before: original.get(entityKey) ?? null, after }));
  if (!changes.length || !single) return { status: 'nothing', kept };
  if (steps.length === 1) return { status: 'ready', body: single, kept };
  const combined = deriveOperation(changes, state, meta);
  return combined ? { status: 'ready', body: guarded(combined.body), kept } : { status: 'nothing', kept };
}
