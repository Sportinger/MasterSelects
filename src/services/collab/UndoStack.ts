import { rootKey, type EntityWrite } from '../../collab/operations/aggregate';
import { canonicalJson } from '../project/repository/segments/canonical';
import type { UndoableOperation } from '../../collab/operations/undoOperation';
import { isAgentRequestRevisionSource, isSystemRevisionSource } from '../project/repository/transaction/historyNavigationPlan';

/** One step of the own history: an edit, or all edits of one assistant request. */
export interface UndoStep { source: string; operations: (UndoableOperation & { operationId: string })[]; /** Could not be taken back; the next try passes over it. */ refused?: boolean }
const MAX_STEPS = 200;

/** Own edits of one device in a shared project. Holds only what this person did; others' work never enters. */
export class UndoStack {
  private undo: UndoStep[] = [];
  private redo: UndoStep[] = [];
  get canUndo(): boolean { return this.undo.length > 0; }
  get canRedo(): boolean { return this.redo.length > 0; }
  edited(operationId: string, source: string, writes: readonly EntityWrite[], overlaps: readonly string[]): void {
    if (isSystemRevisionSource(source)) { this.absorb(writes); return; }
    const last = this.undo.at(-1);
    if (last && isAgentRequestRevisionSource(source) && last.source === source) last.operations.push({ operationId, writes, overlaps });
    else this.undo.push({ source, operations: [{ operationId, writes, overlaps }] });
    if (this.undo.length > MAX_STEPS) this.undo.shift();
    this.redo = [];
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
        const operation = step.operations.toReversed().find(candidate => candidate.writes.some(own => rootKey(own.entityKey) === root));
        if (!operation) continue;
        const index = operation.writes.findIndex(own => own.entityKey === write.entityKey);
        const own = index >= 0 ? operation.writes[index]! : null;
        // Only a result that continues from the own value: a value someone else set in between stays theirs.
        if (own && canonicalJson(own.after) !== canonicalJson(write.before)) break;
        const next = own ? { ...own, after: write.after } : { entityKey: write.entityKey, before: write.before, after: write.after };
        operation.writes = index >= 0 ? operation.writes.with(index, next) : [...operation.writes, next];
        break;
      }
    }
  }
  /** The shared order gave an operation its final effect, which can differ from the first local one. */
  confirmed(operationId: string, writes: readonly EntityWrite[]): void {
    for (const step of [...this.undo, ...this.redo]) for (const operation of step.operations) if (operation.operationId === operationId) operation.writes = writes;
  }
  removed(operationId: string): void {
    for (const list of [this.undo, this.redo]) for (const step of list) step.operations = step.operations.filter(operation => operation.operationId !== operationId);
    this.undo = this.undo.filter(step => step.operations.length); this.redo = this.redo.filter(step => step.operations.length);
  }
  take(direction: 'undo' | 'redo'): UndoStep | null { return this[direction].pop() ?? null; }
  /** Puts a step that could not be taken back where it was, for one more try. */
  restore(direction: 'undo' | 'redo', step: UndoStep): void { this[direction].push({ ...step, refused: true }); }
  /** The operation that took `direction`'s step back is what the opposite direction reverts. */
  reversed(direction: 'undo' | 'redo', source: string, operationId: string, writes: readonly EntityWrite[], overlaps: readonly string[]): void {
    this[direction === 'undo' ? 'redo' : 'undo'].push({ source, operations: [{ operationId, writes, overlaps }] });
  }
}
