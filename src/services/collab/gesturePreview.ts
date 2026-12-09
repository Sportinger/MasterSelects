import { applyOperation } from '../../collab/operations/applyOperation';
import { rootKey, sameContent, type EntityReader } from '../../collab/operations/aggregate';
import type { OperationBody, OperationStep } from '../../collab/protocol';
import type { EntityDTO, EntityKey } from '../project/repository/contracts';
import type {
  LogicalEntityChange,
  ProjectTransactionCoordinator,
} from '../project/repository/transaction/ProjectTransactionCoordinator';

const stepKey = (step: OperationStep): string =>
  JSON.stringify([
    step.entity,
    step.kind,
    'path' in step ? step.path : null,
    'value' in step ? (step.value ?? null) : null,
  ]);

/**
 * Shows what others are doing before they let go. Only the editor shows it: the project, its history and own
 * edits never contain it.
 */
export class GesturePreview {
  private readonly coordinator: ProjectTransactionCoordinator;
  private readonly project: (changes: readonly LogicalEntityChange[], entities: EntityReader) => void;
  private readonly bodies = new Map<string, OperationBody>();
  /** Every previewed value since the last own edit ended: an own edit may have started from an older one. */
  private previewed = new Set<string>();
  private shown = new Map<EntityKey, EntityDTO | null>();
  constructor(
    coordinator: ProjectTransactionCoordinator,
    project: (changes: readonly LogicalEntityChange[], entities: EntityReader) => void,
  ) {
    this.coordinator = coordinator;
    this.project = project;
  }
  get active(): boolean {
    return this.bodies.size > 0;
  }
  set(person: string, body: OperationBody | null): void {
    this.settle();
    if (body) {
      this.bodies.set(person, body);
      for (const step of body.steps) this.previewed.add(stepKey(step));
    } else if (!this.bodies.delete(person)) return;
    const base = this.coordinator.getEntities(),
      next = new Map<EntityKey, EntityDTO | null>();
    const over = (layer: ReadonlyMap<EntityKey, EntityDTO | null>): EntityReader => ({
      get: key => (layer.has(key) ? (layer.get(key) ?? undefined) : base.get(key)),
    });
    for (const operation of this.bodies.values()) {
      // Not what this person holds right now, and nothing that appears or disappears before it is certain.
      const steps = operation.steps.filter(
        step => step.kind !== 'create' && step.kind !== 'delete' && !this.coordinator.isEntityOpen(step.entity),
      );
      if (!steps.length) continue;
      const outcome = applyOperation(over(next), { ...operation, steps });
      if (outcome.status === 'applied')
        for (const { entityKey, after } of outcome.writes)
          if (!this.coordinator.isEntityOpen(rootKey(entityKey))) next.set(entityKey, after);
    }
    const changes: LogicalEntityChange[] = [],
      before = this.shown;
    for (const entityKey of new Set([...before.keys(), ...next.keys()])) {
      const was = before.has(entityKey) ? before.get(entityKey)! : (base.get(entityKey) ?? null),
        is = next.has(entityKey) ? next.get(entityKey)! : (base.get(entityKey) ?? null);
      if (!sameContent(was, is)) changes.push({ entityKey, before: was, after: is });
    }
    this.shown = next;
    if (changes.length) this.project(changes, over(next));
    this.settle();
  }
  /** Nobody previews and no own edit is open: from now on every value is this person's own again. */
  settle(): void {
    if (!this.bodies.size && !this.coordinator.hasOpenEdits()) this.previewed.clear();
  }
  clear(): void {
    for (const person of [...this.bodies.keys()]) this.set(person, null);
  }
  /** An own edit of an object that shows a preview reads the previewed values too. They are not this person's. */
  withoutPreviewed(body: OperationBody): OperationBody {
    return this.previewed.size
      ? { ...body, steps: body.steps.filter(step => !this.previewed.has(stepKey(step))) }
      : body;
  }
}
