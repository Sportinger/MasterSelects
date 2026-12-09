import type { TransactionToken } from './ProjectTransactionCoordinator';
import { beginEditorTransaction, cancelEditorTransaction, commitEditorTransaction, getEditorRepositorySession,
  getEditorTransactionToken, ownsEditorTransaction, runEditorOwnRevision, runEditorTransaction } from './editorMutationRuntime';
import { Logger } from '../../../logger';

const log = Logger.create('EditorTransactionBinding');

/**
 * Explicit transaction binding for work that continues after an await.
 *
 * A repository transaction authorizes only synchronous work (runEditorTransaction). Work that awaits and then
 * writes must carry its transaction explicitly: capture the binding before the first await, then run each later
 * synchronous write phase through `run`. Nothing else joins that transaction: a timer, a background job or a
 * user edit that runs during the await keeps its own transaction.
 */
export interface EditorTransactionBinding {
  /** The captured transaction, or null when the capturing work ran without one. */
  readonly token: TransactionToken | null;
  /** True while the captured transaction is still open. */
  isOpen(): boolean;
  /**
   * Runs a synchronous write phase in the captured transaction. When it has closed meanwhile (or there was none),
   * the phase runs as its own revision with `fallbackSource` (or, without one, as the usual untokened edit).
   * Throws an AbortError when another project was opened since the capture.
   */
  run<T>(action: () => T): T;
  /**
   * For late results of work the captured transaction started (media loads, waveforms): they join it while it
   * is open (it may hold the same entities), and afterwards land as their own background revision. A late
   * result for a project that is no longer open is dropped.
   */
  runLate<T>(action: () => T): T;
}

/** Capture before the first await: the transaction that owns the synchronous work running now. */
export function captureEditorTransactionBinding(label: string, options: { fallbackSource?: string } = {}): EditorTransactionBinding {
  const token = getEditorTransactionToken();
  const session = getEditorRepositorySession();
  const isOpen = () => token !== null && getEditorRepositorySession() === session && ownsEditorTransaction(token);
  // A later write belongs to the project that was open at capture time, never to one opened during the await.
  const isSameProject = () => getEditorRepositorySession() === session;
  return {
    token,
    isOpen,
    run(action) {
      if (token && isOpen()) return runEditorTransaction(token, action);
      if (!isSameProject()) throw new DOMException(`${label} belongs to a project that is no longer open`, 'AbortError');
      return options.fallbackSource ? runEditorOwnRevision(label, options.fallbackSource, action) : action();
    },
    runLate<T>(action: () => T): T {
      if (token && isOpen()) return runEditorTransaction(token, action);
      if (!isSameProject()) {
        log.debug(`${label}: a late result for a project that is no longer open was dropped`);
        return undefined as T;
      }
      return runEditorOwnRevision(label, 'background', action, { tolerateUnavailable: true });
    },
  };
}

/**
 * Runs late results of background work (proxy completion, analysis results, scene descriptions) as their own
 * revision with source 'background': durable, never an Undo/Redo step, and never part of a user's or an
 * assistant's open transaction, whatever is running when the result arrives. A write of runtime state only
 * (progress, job flags) opens no transaction at all, and a content change while the project cannot take writes
 * (read-only, Undo/Redo activation, handoff) updates the editor without saving instead of throwing into the job.
 */
export function runEditorBackgroundWrite<T>(label: string, action: () => T): T {
  return runEditorOwnRevision(label, 'background', action, { tolerateUnavailable: true });
}

/** Runs one synchronous write phase of an async user action in that action's revision. */
export type EditorActionPhase = <T>(phase: () => T) => T;

/**
 * An async user action whose result arrives in several write phases after awaits (render, then import the rendered
 * media, then put it on the clip): all phases run through `phase` form one revision named `label`, so one Ctrl+Z takes
 * the whole action back, imported media included. The revision opens with the first phase, after the long work, and
 * commits when the action ends; it is cancelled when the action throws. Edits made meanwhile keep their own revisions.
 * Started inside an open transaction (an assistant tool), the phases join that one instead.
 * Progress and other late runtime results stay outside: they go through runEditorBackgroundWrite.
 */
export async function runEditorAsyncAction<T>(label: string, source: string, action: (phase: EditorActionPhase) => Promise<T>): Promise<T> {
  const session = getEditorRepositorySession();
  if (!session) return action(phase => phase());
  const outer = getEditorTransactionToken();
  if (outer) {
    const binding = captureEditorTransactionBinding(label, { fallbackSource: source });
    return action(phase => binding.run(phase));
  }
  let token: TransactionToken | null = null;
  const phase: EditorActionPhase = write => {
    if (getEditorRepositorySession() !== session) throw new DOMException(`${label} belongs to a project that is no longer open`, 'AbortError');
    token ??= beginEditorTransaction(label, source);
    return runEditorTransaction(token, write);
  };
  try {
    const value = await action(phase);
    if (token && ownsEditorTransaction(token)) commitEditorTransaction(token);
    return value;
  } catch (error) {
    if (token && ownsEditorTransaction(token)) cancelEditorTransaction(token);
    throw error;
  }
}
