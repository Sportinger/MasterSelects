import { Logger } from '../../../services/logger';
import { registerOpenEditSettler } from '../../../services/project/repository/transaction/openEditSettlement';
import {
  beginEditorTransaction,
  cancelEditorTransaction,
  captureEditorTransactionAcrossAwaits,
  getEditorRepositorySession,
  ownsEditorTransaction,
  runEditorTransaction,
} from '../../../services/project/repository/transaction/editorMutationRuntime';
import { startBatch, useHistoryStore } from '../../../stores/historyStore';

const log = Logger.create('TutorialEditScope');

export interface TutorialEditScope {
  /** Removes everything written in the scope. False when the project it was opened in is no longer the open one. */
  discard: () => boolean;
  /** False once the scope was discarded, also by a project switch: demo writes would then reach the project. */
  isOpen: () => boolean;
  /** Runs a synchronous demo write in the scope, whatever input gesture is being handled around it. */
  run: <T>(action: () => T) => T;
  /** True when the scope's transaction restores the project content itself on discard. */
  restoresContent: boolean;
}

let activeScope: (TutorialEditScope & { label: string }) | null = null;

// Demo content must never reach the next project, and an open tutorial must never block opening one.
registerOpenEditSettler(() => {
  const scope = activeScope;
  if (!scope) return null;
  scope.discard();
  return `the demo content of "${scope.label}" was removed`;
});

/**
 * Keeps everything a tutorial writes out of the saved project and its undo history.
 *
 * One transaction belongs to the whole scope, not to the click that started the tutorial: every later demo
 * write, in whatever event or frame it runs, joins it. A scope opened inside another one joins that one.
 * Returns null when the project takes no edits now (read-only, being switched).
 */
export function openTutorialEditScope(label: string): TutorialEditScope | null {
  const session = getEditorRepositorySession();
  if (!session) return openHistoryScope(label);
  if (activeScope) return { ...activeScope, discard: () => getEditorRepositorySession() === session };

  let token: ReturnType<typeof beginEditorTransaction>;
  try {
    token = beginEditorTransaction(label, 'tutorial');
  } catch (error) {
    log.warn(`${label}: the project takes no edits now, the demo runs without them`, error);
    return null;
  }
  let release: () => void = () => undefined;
  void captureEditorTransactionAcrossAwaits(token, () => new Promise<void>((resolve) => { release = resolve; }));

  let open = true;
  const scope: TutorialEditScope & { label: string } = {
    label,
    isOpen: () => open && ownsEditorTransaction(token),
    run: (action) => runEditorTransaction(token, action),
    discard: () => {
      const sameProject = getEditorRepositorySession() === session;
      if (!open) return sameProject;
      open = false;
      if (activeScope === scope) activeScope = null;
      try {
        if (sameProject && ownsEditorTransaction(token)) cancelEditorTransaction(token);
      } finally {
        release();
      }
      return sameProject;
    },
    restoresContent: true,
  };
  activeScope = scope;
  return scope;
}

/** Before project storage is open the undo history itself holds the batch. */
function openHistoryScope(label: string): TutorialEditScope {
  const batch = startBatch(label);
  let open = true;
  return {
    isOpen: () => open && !getEditorRepositorySession(),
    run: (action) => action(),
    discard: () => {
      open = false;
      if (getEditorRepositorySession()) return false;
      if (batch.opened && useHistoryStore.getState().batchId === batch.batchId) {
        useHistoryStore.getState().cancelBatch();
      }
      return true;
    },
    restoresContent: false,
  };
}
