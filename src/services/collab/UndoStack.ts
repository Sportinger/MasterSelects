import { rootKey, type EntityWrite } from '../../collab/operations/aggregate';
import { canonicalJson } from '../project/repository/segments/canonical';
import type { EntityKey } from '../project/repository/contracts';
import type { OperationPath } from '../../collab/protocol';
import type { UndoableOperation } from '../../collab/operations/undoOperation';
import {
  isAgentRequestRevisionSource,
  isSystemRevisionSource,
} from '../project/repository/transaction/historyNavigationPlan';

/** One step of the own history: an edit, or all edits of one assistant request. */
/** `late`: background results absorbed into the operation, by object, so its confirmation keeps them (see `absorb`). */
type OwnOperation = UndoableOperation & { operationId: string; late?: Map<string, EntityWrite> };
export interface UndoStep {
  source: string;
  operations: OwnOperation[];
  /** Could not be taken back; the next try passes over it. */ refused?: boolean;
  /** Typing in a shared text field, without operations: its text session takes it back (Y.UndoManager). */
  typing?: TypingPlace;
}
export interface TypingPlace {
  entity: EntityKey;
  path: OperationPath;
}
const MAX_STEPS = 200;

/** Own edits of one device in a shared project. Holds only what this person did; others' work never enters. */
export class UndoStack {
  private undo: UndoStep[] = [];
  private redo: UndoStep[] = [];
  get canUndo(): boolean {
    return this.undo.length > 0;
  }
  get canRedo(): boolean {
    return this.redo.length > 0;
  }
  edited(operationId: string, source: string, writes: readonly EntityWrite[], overlaps: readonly string[]): void {
    if (isSystemRevisionSource(source)) {
      this.absorb(writes);
      return;
    }
    const last = this.undo.at(-1);
    if (last && isAgentRequestRevisionSource(source) && last.source === source)
      last.operations.push({ operationId, writes, overlaps });
    else this.undo.push({ source, operations: [{ operationId, writes, overlaps }] });
    if (this.undo.length > MAX_STEPS) this.undo.shift();
    this.redo = [];
  }
  /**
   * Typing in a shared text field. Consecutive typing in one field is one step, as its text session groups it.
   * True when a new step began: the session then starts a new group too.
   */
  typed(place: TypingPlace): boolean {
    const last = this.undo.at(-1)?.typing;
    this.redo = [];
    if (last && last.entity === place.entity && JSON.stringify(last.path) === JSON.stringify(place.path)) return false;
    this.undo.push({ source: 'user', operations: [], typing: place });
    if (this.undo.length > MAX_STEPS) this.undo.shift();
    return true;
  }
  /** Typing taken back or restored: the opposite direction holds it now. */
  reversedTyping(direction: 'undo' | 'redo', place: TypingPlace): void {
    this[direction === 'undo' ? 'redo' : 'undo'].push({ source: 'user', operations: [], typing: place });
  }
  /**
   * Typing taken back or restored from inside its field (Ctrl+Z there): the latest step of that field moves to the
   * other list, wherever it is, so the project's Undo does not take the same typing back a second time.
   */
  movedTyping(direction: 'undo' | 'redo', place: TypingPlace): void {
    const from = this[direction],
      index = from.findLastIndex(
        step => step.typing?.entity === place.entity && JSON.stringify(step.typing.path) === JSON.stringify(place.path),
      );
    if (index >= 0) from.splice(index, 1);
    this.reversedTyping(direction, place);
  }
  /**
   * A background result of this device (media load, waveform, proxy) that writes to what an own step wrote finishes that
   * step: it becomes the step's latest value, so undo still recognizes the value as its own and takes the step back
   * whole, the late result with it. Without this, the guard sees a changed clip and keeps the whole paste.
   */
  private absorb(writes: readonly EntityWrite[]): void {
    for (const write of writes) {
      const root = rootKey(write.entityKey);
      for (const step of this.undo.toReversed()) {
        const operation = step.operations
          .toReversed()
          .find(candidate => candidate.writes.some(own => rootKey(own.entityKey) === root));
        if (!operation) continue;
        const index = operation.writes.findIndex(own => own.entityKey === write.entityKey);
        const own = index >= 0 ? operation.writes[index]! : null;
        // Only a result that continues from the own value: a value someone else set in between stays theirs.
        if (own && canonicalJson(own.after) !== canonicalJson(write.before)) break;
        const next = own
          ? { ...own, after: write.after }
          : { entityKey: write.entityKey, before: write.before, after: write.after };
        operation.writes = index >= 0 ? operation.writes.with(index, next) : [...operation.writes, next];
        (operation.late ??= new Map()).set(write.entityKey, next);
        break;
      }
    }
  }
  /** The shared order gave an operation its final effect, which can differ from the first local one. */
  confirmed(operationId: string, writes: readonly EntityWrite[]): void {
    for (const step of [...this.undo, ...this.redo])
      for (const operation of step.operations)
        if (operation.operationId === operationId) operation.writes = withLate(writes, operation.late);
  }
  removed(operationId: string): void {
    for (const list of [this.undo, this.redo])
      for (const step of list)
        step.operations = step.operations.filter(operation => operation.operationId !== operationId);
    this.undo = this.undo.filter(step => step.typing || step.operations.length);
    this.redo = this.redo.filter(step => step.typing || step.operations.length);
  }
  take(direction: 'undo' | 'redo'): UndoStep | null {
    return this[direction].pop() ?? null;
  }
  /** Puts a step that could not be taken back where it was, for one more try. */
  restore(direction: 'undo' | 'redo', step: UndoStep): void {
    this[direction].push({ ...step, refused: true });
  }
  /** The operation that took `direction`'s step back is what the opposite direction reverts. */
  reversed(
    direction: 'undo' | 'redo',
    source: string,
    operationId: string,
    writes: readonly EntityWrite[],
    overlaps: readonly string[],
  ): void {
    this[direction === 'undo' ? 'redo' : 'undo'].push({ source, operations: [{ operationId, writes, overlaps }] });
  }
}

/**
 * Background results that came before the shared order confirmed their operation stay its latest values. Without
 * this the confirmation put back the first value, and undo of a paste whose media had loaded meanwhile kept the clip.
 */
function withLate(
  writes: readonly EntityWrite[],
  late: ReadonlyMap<string, EntityWrite> | undefined,
): readonly EntityWrite[] {
  if (!late?.size) return writes;
  const merged = writes.map(write => {
    const result = late.get(write.entityKey);
    return result ? { ...write, after: result.after } : write;
  });
  const known = new Set(writes.map(write => write.entityKey));
  return [...merged, ...[...late.values()].filter(write => !known.has(write.entityKey))];
}
