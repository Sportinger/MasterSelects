import type { EntityDTO, JsonValue } from '../contracts';
import type { LogicalEntityChange, ProjectTransactionCoordinator, TransactionToken } from './ProjectTransactionCoordinator';
import { canonicalJson } from '../segments/canonical';

export interface AggregateMutation {
  retainResultBindings?: boolean;
  key: string;
  before: ReadonlyMap<string, EntityDTO>;
  after: ReadonlyMap<string, EntityDTO>;
}
export interface DomainMutationPlan {
  aggregates: AggregateMutation[];
  views: { key: string; value: JsonValue }[];
  journals: { id: string; value: JsonValue }[];
}
export interface StoreDomainAdapter<T = unknown> {
  readonly domain: string;
  /** Pure, bounded aggregate encoding. The before store still owns its runtime. */
  prepare(before: T, patch: Partial<T>, replacing: boolean): DomainMutationPlan;
  restore(projection: ReadonlyMap<string, EntityDTO>, signal: AbortSignal): Promise<void>;
}
export interface PreparedDomainMutation { token: TransactionToken; keys: Set<string>; plan: DomainMutationPlan; }
export function prepareDomainMutation(coordinator: ProjectTransactionCoordinator, token: TransactionToken,
  plan: DomainMutationPlan): PreparedDomainMutation {
  const keys = new Set<string>();
  for (const aggregate of plan.aggregates) {
    for (const key of new Set([...aggregate.before.keys(), ...aggregate.after.keys()])) {
      if (!changesStoredEntity(aggregate, key, coordinator.getEntities())) continue;
      // A preview gesture reserves its clip root without encoding every intermediate value.
      // Block-only writers must respect that reservation too.
      coordinator.touch(token, aggregate.key);
      coordinator.touch(token, key); keys.add(key);
    }
  }
  return { token, keys, plan };
}
const ADJUNCTS = new Set(['$sourceIdentity', '$resultBindings']);
const isJsonObject = (value: JsonValue | undefined): value is { [name: string]: JsonValue } =>
  !!value && typeof value === 'object' && !Array.isArray(value);
/**
 * The entity a write of the aggregate stores under `key`: the encoded store value, plus what only the repository
 * adds to the saved one (the verified source proof, result bindings and the references and blobs of their
 * results). The stores never hold those, so the encoded value alone always differs from a saved one that has them.
 */
export function storedEntityOf(aggregate: AggregateMutation, key: string, entities: ReadonlyMap<string, EntityDTO>): EntityDTO | null {
  const after = aggregate.after.get(key), before = aggregate.before.get(key);
  if (!after || !before || aggregate.retainResultBindings === false || !isJsonObject(after.value) || !isJsonObject(before.value)) return after ?? null;
  const preserved = Object.fromEntries(Object.entries(before.value).filter(([name]) => ADJUNCTS.has(name)));
  const bindings = before.value.$resultBindings;
  const dependencies = isJsonObject(bindings) ? Object.values(bindings).flatMap(binding => {
    const dependency = isJsonObject(binding) ? binding.$repositoryEntity : null;
    const entity = typeof dependency === 'string' ? entities.get(dependency) : null;
    return entity ? [entity] : [];
  }) : [];
  return { ...after, value: { ...after.value, ...preserved },
    references: [...after.references, ...dependencies.flatMap(entity => entity.references).filter(ref => !after.references.some(next => next.hash === ref.hash))],
    blobs: [...after.blobs, ...dependencies.flatMap(entity => entity.blobs).filter(ref => !after.blobs.some(next => next.hash === ref.hash))] };
}
/** Whether the aggregate's write changes the saved entity under `key` (runtime-only store fields change nothing). */
export function changesStoredEntity(aggregate: AggregateMutation, key: string, entities: ReadonlyMap<string, EntityDTO>): boolean {
  return canonicalJson(aggregate.before.get(key) ?? null) !== canonicalJson(storedEntityOf(aggregate, key, entities));
}
export function finishDomainMutation(coordinator: ProjectTransactionCoordinator, prepared: PreparedDomainMutation): void {
  for (const aggregate of prepared.plan.aggregates) {
    for (const key of new Set([...aggregate.before.keys(), ...aggregate.after.keys()])) {
      if (!prepared.keys.has(key)) continue;
      coordinator.write(prepared.token, key, storedEntityOf(aggregate, key, coordinator.getEntities()));
    }
  }
}

/** The same result as a write, without writing. */
export function changesOf(aggregate: AggregateMutation, entities: ReadonlyMap<string, EntityDTO>): LogicalEntityChange[] {
  return [...new Set([...aggregate.before.keys(), ...aggregate.after.keys()])].flatMap(entityKey => {
    const before = aggregate.before.get(entityKey) ?? null, after = aggregate.after.get(entityKey) ?? null, saved = entities.get(entityKey) ?? null;
    if (canonicalJson(before) === canonicalJson(after)) return [];
    const extra = saved?.value && typeof saved.value === 'object' && !Array.isArray(saved.value) ? Object.fromEntries(Object.entries(saved.value).filter(([name]) => name === '$sourceIdentity' || name === '$resultBindings')) : {};
    const value = after?.value && typeof after.value === 'object' && !Array.isArray(after.value) ? { ...after.value, ...extra } : after?.value;
    return [{ entityKey, before: saved, after: after ? { ...after, value: value!, references: saved?.references ?? after.references, blobs: saved?.blobs ?? after.blobs } : null }];
  });
}

/** Structural identity scans do not clone/hash untouched payloads. */
export function changedItems<T extends { id: string }>(before: readonly T[], after: readonly T[]): { id: string; before: T | null; after: T | null }[] {
  if (before === after) return [];
  const previous = new Map(before.map(item => [item.id, item]));
  const changes: { id: string; before: T | null; after: T | null }[] = [];
  for (const item of after) {
    const prior = previous.get(item.id) ?? null;
    if (prior !== item) changes.push({ id: item.id, before: prior, after: item });
    previous.delete(item.id);
  }
  for (const item of previous.values()) changes.push({ id: item.id, before: item, after: null });
  return changes;
}
