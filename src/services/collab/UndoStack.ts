import type { EntityWrite } from '../../collab/operations/aggregate';
import { isAgentRequestRevisionSource, isSystemRevisionSource } from '../project/repository/transaction/historyNavigationPlan';

/** One step of the own history: an edit, or all edits of one assistant request. */
export interface UndoStep { source: string; operations: { operationId: string; writes: readonly EntityWrite[] }[] }
const MAX_STEPS = 200;

/** Own edits of one device in a shared project. Holds only what this person did; others' work never enters. */
export class UndoStack {
  private undo: UndoStep[] = [];
  private redo: UndoStep[] = [];
  get canUndo(): boolean { return this.undo.length > 0; }
  get canRedo(): boolean { return this.redo.length > 0; }
  edited(operationId: string, source: string, writes: readonly EntityWrite[]): void {
    if (isSystemRevisionSource(source)) return;
    const last = this.undo.at(-1);
    if (last && isAgentRequestRevisionSource(source) && last.source === source) last.operations.push({ operationId, writes });
    else this.undo.push({ source, operations: [{ operationId, writes }] });
    if (this.undo.length > MAX_STEPS) this.undo.shift();
    this.redo = [];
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
  /** Puts a step that could not be taken back where it was. */
  restore(direction: 'undo' | 'redo', step: UndoStep): void { this[direction].push(step); }
  /** The operation that took `direction`'s step back is what the opposite direction reverts. */
  reversed(direction: 'undo' | 'redo', source: string, operationId: string, writes: readonly EntityWrite[]): void {
    this[direction === 'undo' ? 'redo' : 'undo'].push({ source, operations: [{ operationId, writes }] });
  }
}
