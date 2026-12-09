import { getEditorRepositorySession, ownsEditorTransaction } from '../../services/project/repository/transaction/editorMutationRuntime';
import { beginEditorGesture, finishEditorGesture, runEditorGesture } from '../../services/project/repository/transaction/editorGestureOwnership';
import { Logger } from '../../services/logger';
import { cancelHistoryBatch, endBatch, startBatch } from './index';

const log = Logger.create('HistoryDragStep');

/**
 * One pointer drag as one undo step, opened at the press, before the first change. Every change of the drag
 * runs inside `run`; `finish` commits at the release, `cancel` rolls the drag back. In a repository session this
 * is an explicit gesture: a store action called from a mousemove opens its own transaction, so a history batch
 * opened inside the first update only joined that action and the first step of the drag (a 0.08 s fade) became
 * its own revision, left behind by Undo (2026-12-09). Without a repository it is a history batch.
 */
export interface HistoryDragStep {
  run<T>(action: () => T): T;
  finish(): void;
  cancel(): void;
}

export function beginHistoryDragStep(label: string): HistoryDragStep {
  let closed = false;
  if (getEditorRepositorySession()) {
    const gesture = beginEditorGesture(label, { explicit: true });
    const id = gesture.batchId;
    const alive = () => id !== null && gesture.token !== undefined && ownsEditorTransaction(gesture.token);
    return {
      run: action => {
        if (closed || !alive()) {
          // Only a project switch or a failed transaction ends an explicit gesture; say so instead of splitting.
          if (!closed) log.warn(`${label}: the drag lost its undo step; this change is saved on its own`);
          return action();
        }
        return runEditorGesture(id!, action);
      },
      finish: () => { if (!closed && id !== null) finishEditorGesture(id); closed = true; },
      cancel: () => { if (!closed && id !== null) finishEditorGesture(id, true); closed = true; },
    };
  }
  const batch = startBatch(label);
  return {
    run: action => action(),
    finish: () => { if (!closed && batch.opened) endBatch(); closed = true; },
    cancel: () => { if (!closed && batch.opened) cancelHistoryBatch(); closed = true; },
  };
}
