import type { EntityDTO, EntityKey } from '../../services/project/repository/contracts';
import { canonicalJson } from '../../services/project/repository/segments/canonical';
import type { OperationAuthor, OperationBody } from '../protocol';
import { contentPrint, sameContent, type EntityWrite } from '../operations/aggregate';
import { applyOperation, type OperationOutcome } from '../operations/applyOperation';
import { digestValue } from '../text/sharedText';

export interface PendingOperation {
  operationId: string;
  body: OperationBody;
}
export interface ConfirmedInput {
  operationId: string;
  sequence: number;
  acceptedAt: number;
  author: OperationAuthor;
  /** null: unreadable payload, rejected everywhere. */ body: OperationBody | null;
}
export interface ConfirmedOperation extends ConfirmedInput {
  outcome: OperationOutcome;
  own: boolean;
}
interface AppliedPending extends PendingOperation {
  outcome: OperationOutcome;
}

const INVALID: OperationOutcome = { status: 'rejected', code: 'invalid', entities: [] };
const writesOf = (outcome: OperationOutcome): readonly EntityWrite[] =>
  outcome.status === 'applied' ? outcome.writes : [];

/** Order-independent print of a whole state, updated per changed object. Physical record references are not content. */
export class StateDigest {
  private readonly lanes = new Uint32Array(4);
  constructor(entities: ReadonlyMap<EntityKey, EntityDTO>) {
    for (const [key, entity] of entities) this.toggle(key, entity);
  }
  toggle(key: EntityKey, entity: EntityDTO | null): void {
    if (!entity) return;
    const print = contentPrint(`${key}\n${canonicalJson({ ...entity, value: digestValue(entity.value), references: [] })}`);
    for (let lane = 0; lane < 4; lane++) this.lanes[lane]! ^= Number.parseInt(print.slice(lane * 7, lane * 7 + 7), 16);
  }
  change(writes: readonly EntityWrite[]): void {
    for (const write of writes) {
      this.toggle(write.entityKey, write.before);
      this.toggle(write.entityKey, write.after);
    }
  }
  value(): string {
    return [...this.lanes].map(lane => lane.toString(16).padStart(8, '0')).join('');
  }
}

/**
 * One device's copy of a shared project: the confirmed operations in their shared order, with this device's own
 * unconfirmed operations on top. `entities` is what the person sees.
 */
export class Replica {
  readonly entities: Map<EntityKey, EntityDTO>;
  private pending: AppliedPending[] = [];
  private confirmedSequence: number;
  private readonly confirmedDigest: StateDigest;
  constructor(
    confirmed: ReadonlyMap<EntityKey, EntityDTO>,
    sequence: number,
    pending: readonly PendingOperation[] = [],
  ) {
    this.entities = new Map(confirmed);
    this.confirmedSequence = sequence;
    this.confirmedDigest = new StateDigest(confirmed);
    for (const operation of pending) this.submit(operation);
  }
  get sequence(): number {
    return this.confirmedSequence;
  }
  get pendingCount(): number {
    return this.pending.length;
  }
  digest(): string {
    return this.confirmedDigest.value();
  }

  /** Applies an own edit at once. It stays on top until the sequencer has placed it. */
  submit(operation: PendingOperation): OperationOutcome {
    const outcome = applyOperation(this.entities, operation.body);
    this.write(writesOf(outcome));
    this.pending.push({ ...operation, outcome });
    return outcome;
  }

  /** The state all members agree on, without the own unconfirmed operations. */
  confirmedEntities(): Map<EntityKey, EntityDTO> {
    const state = new Map(this.entities);
    for (const { outcome } of this.pending.toReversed())
      for (const { entityKey, before } of writesOf(outcome))
        if (before) state.set(entityKey, before);
        else state.delete(entityKey);
    return state;
  }
  /** What an own unconfirmed operation currently changes. */
  pendingWrites(operationId: string): readonly EntityWrite[] | null {
    const operation = this.pending.find(candidate => candidate.operationId === operationId);
    return operation ? writesOf(operation.outcome) : null;
  }

  /** Takes the next confirmed operations. `visible` is the net change of what this device shows. */
  confirm(inputs: readonly ConfirmedInput[]): { confirmed: ConfirmedOperation[]; visible: EntityWrite[] } {
    const confirmed: ConfirmedOperation[] = [];
    let index = 0;
    // Own operations in order with nothing in between: what is shown already is the confirmed state.
    while (
      index < inputs.length &&
      inputs[index]!.body &&
      this.pending[0]?.operationId === inputs[index]!.operationId
    ) {
      const { outcome } = this.pending.shift()!;
      this.advance(inputs[index]!, outcome, true, confirmed);
      index++;
    }
    if (index === inputs.length) return { confirmed, visible: [] };
    const original = new Map<EntityKey, EntityDTO | null>();
    this.rewind(original);
    const own = new Set(this.pending.map(operation => operation.operationId));
    for (const input of inputs.slice(index)) {
      const outcome = input.body ? applyOperation(this.entities, input.body) : INVALID;
      this.write(writesOf(outcome), original);
      this.advance(input, outcome, own.has(input.operationId), confirmed);
    }
    const done = new Set(inputs.map(input => input.operationId));
    this.replay(
      this.pending.filter(operation => !done.has(operation.operationId)),
      original,
    );
    return { confirmed, visible: this.netChange(original) };
  }

  /** Brings the unconfirmed operations into this order; new ones are applied. Returns the net change. */
  arrange(operations: readonly PendingOperation[]): EntityWrite[] {
    const original = new Map<EntityKey, EntityDTO | null>();
    if (this.pending.every((operation, index) => operations[index]?.operationId === operation.operationId)) {
      for (const operation of operations.slice(this.pending.length)) {
        const outcome = applyOperation(this.entities, operation.body);
        this.write(writesOf(outcome), original);
        this.pending.push({ operationId: operation.operationId, body: operation.body, outcome });
      }
    } else {
      this.rewind(original);
      this.replay(operations, original);
    }
    return this.netChange(original);
  }
  /** Removes an own operation the sequencer refused. */
  drop(operationId: string): EntityWrite[] {
    const original = new Map<EntityKey, EntityDTO | null>();
    this.rewind(original);
    this.replay(
      this.pending.filter(operation => operation.operationId !== operationId),
      original,
    );
    return this.netChange(original);
  }
  /** Replaces the confirmed state by a snapshot and puts the own unconfirmed operations back on top. */
  reset(
    confirmed: ReadonlyMap<EntityKey, EntityDTO>,
    sequence: number,
    pending: readonly PendingOperation[] = this.pending,
  ): { confirmed: EntityWrite[]; visible: EntityWrite[] } {
    const original = new Map<EntityKey, EntityDTO | null>();
    this.rewind(original);
    const writes: EntityWrite[] = [];
    for (const key of new Set([...this.entities.keys(), ...confirmed.keys()])) {
      const before = this.entities.get(key) ?? null,
        after = confirmed.get(key) ?? null;
      if (!sameContent(before, after)) writes.push({ entityKey: key, before, after });
    }
    this.confirmedDigest.change(writes);
    this.write(writes, original);
    this.confirmedSequence = sequence;
    this.replay(pending, original);
    return { confirmed: writes, visible: this.netChange(original) };
  }

  private advance(
    input: ConfirmedInput,
    outcome: OperationOutcome,
    own: boolean,
    confirmed: ConfirmedOperation[],
  ): void {
    if (input.sequence !== this.confirmedSequence + 1)
      throw new Error(`Operation ${input.sequence} does not follow ${this.confirmedSequence}`);
    this.confirmedSequence = input.sequence;
    this.confirmedDigest.change(writesOf(outcome));
    confirmed.push({ ...input, outcome, own });
  }
  private rewind(original: Map<EntityKey, EntityDTO | null>): void {
    for (const operation of this.pending.toReversed()) {
      this.write(
        writesOf(operation.outcome).map(write => ({
          entityKey: write.entityKey,
          before: write.after,
          after: write.before,
        })),
        original,
      );
    }
  }
  private replay(operations: readonly PendingOperation[], original: Map<EntityKey, EntityDTO | null>): void {
    this.pending = operations.map(operation => {
      const outcome = applyOperation(this.entities, operation.body);
      this.write(writesOf(outcome), original);
      return { ...operation, outcome };
    });
  }
  private write(writes: readonly EntityWrite[], original?: Map<EntityKey, EntityDTO | null>): void {
    for (const { entityKey, after } of writes) {
      if (original && !original.has(entityKey)) original.set(entityKey, this.entities.get(entityKey) ?? null);
      if (after) this.entities.set(entityKey, after);
      else this.entities.delete(entityKey);
    }
  }
  private netChange(original: ReadonlyMap<EntityKey, EntityDTO | null>): EntityWrite[] {
    return [...original].flatMap(([entityKey, before]) => {
      const after = this.entities.get(entityKey) ?? null;
      return sameContent(before, after) ? [] : [{ entityKey, before, after }];
    });
  }
}
