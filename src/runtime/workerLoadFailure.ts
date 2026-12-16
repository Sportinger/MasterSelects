// A worker script that fails before it ever answers is usually a deploy: the tab still runs the old
// build and its hashed worker file is gone. Code that owns a worker reports it here; the chunk
// recovery (installed at boot) reloads the tab when the server really serves a newer build.
// Kept free of editor imports so any worker owner can report without pulling in the boot graph.
export const WORKER_LOAD_FAILURE_EVENT = 'masterselects:worker-load-failure';

const loadFailures = new WeakSet<object>();

/**
 * `error` is the failure the worker's owner hands to its callers: they log it as a warning (see
 * isWorkerLoadFailure), because the recovery decides. It reloads a stale build, and reports a worker that
 * failed while this build is still the deployed one as the error it is.
 */
export function reportWorkerLoadFailure(reason: string, error?: object): void {
  if (error) loadFailures.add(error);
  if (typeof window === 'undefined' || typeof window.dispatchEvent !== 'function') return;
  window.dispatchEvent(new CustomEvent(WORKER_LOAD_FAILURE_EVENT, { detail: reason }));
}

/** True for a failure already handed to the recovery above, which reports it if it is real. */
export function isWorkerLoadFailure(error: unknown): boolean {
  return typeof error === 'object' && error !== null && loadFailures.has(error);
}
