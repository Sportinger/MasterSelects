import { beginEditorTransaction, cancelEditorTransaction, commitEditorTransaction, getEditorRepositorySession,
  getEditorTransactionToken, ownsEditorTransaction, runEditorTransaction, subscribeEditorRepositorySession } from './editorMutationRuntime';
import { collectMediaFileObjectUrls } from '../../mediaObjectUrlManager';
import { newAsyncActionRevisionSource } from './historyNavigationPlan';
import type { MediaFile } from '../../../../stores/mediaStore/types';

const ownership = import.meta.hot?.data?.editorAsyncOwnership ?? { epoch: 0 };
let unsubscribe: (() => void) | null = null;
function ensureOwnershipSubscription(): void {
  unsubscribe ??= subscribeEditorRepositorySession(() => { ownership.epoch++; });
}
export interface EditorAsyncMutation {
  isCurrent(): boolean;
  assertCurrent(): void;
  run<T>(action: () => T): T;
  invoke<T>(action: () => T): T;
}
/**
 * Capture once, before the first await. Only synchronous mutation phases enter the token.
 * Without a caller transaction each run commits its own revision with `source`; by default all runs of one capture
 * share an async action source, so together they are one Undo step (an import of several files is one step).
 * Late results that must never become an Undo step pass a system source such as 'background'.
 */
export function captureEditorAsyncMutation(label: string, targetIsCurrent: () => boolean = () => true,
  options: { joinTransaction?: boolean; source?: string } = {}): EditorAsyncMutation {
  ensureOwnershipSubscription();
  const session = getEditorRepositorySession(), epoch = ownership.epoch;
  const token = options.joinTransaction === false ? null : getEditorTransactionToken();
  let depth = 0;
  const source = options.source ?? newAsyncActionRevisionSource();
  const isCurrent = () => getEditorRepositorySession() === session && ownership.epoch === epoch &&
    (!token || ownsEditorTransaction(token)) && targetIsCurrent();
  const assertCurrent = () => { if (!isCurrent()) throw new DOMException(`${label} belongs to an obsolete project or source`, 'AbortError'); };
  return { isCurrent, assertCurrent, invoke(action) { assertCurrent(); return token ? runEditorTransaction(token, action) : action(); }, run(action) {
    assertCurrent();
    if (depth) return action();
    depth++;
    try {
      if (token) return runEditorTransaction(token, action);
      if (!session) return action();
      const local = beginEditorTransaction(label, source);
      try { const value = runEditorTransaction(local, action); commitEditorTransaction(local); return value; }
      catch (error) { if (ownsEditorTransaction(local)) cancelEditorTransaction(local); throw error; }
    } finally { depth--; }
  } };
}
type StoreSet<T> = (patch: Partial<T> | ((state: T) => Partial<T>)) => void;
/** The store behind a bound getter, for work that outlives the binding (bindEditorAsyncStore, unboundEditorAsyncStore). */
const unbound = new WeakMap<() => unknown, { set: unknown; get: () => unknown }>();
export function bindEditorAsyncStore<T extends object>(set: StoreSet<T>,
  get: () => T, binding: EditorAsyncMutation): { set: typeof set; get: typeof get } {
  let last = get();
  const bound = { set(patch: Parameters<StoreSet<T>>[0]) { if (binding.isCurrent()) binding.run(() => set(patch)); }, get() {
    if (binding.isCurrent()) last = get();
    return new Proxy(last, { get(target, key, receiver) {
      const value = Reflect.get(target, key, receiver);
      return typeof value === 'function' ? (...args: unknown[]) => binding.invoke(() => value.apply(target, args)) : value;
    } });
  } };
  unbound.set(bound.get, { set, get });
  return bound;
}
/**
 * The plain store behind an async action's bound store, for work the action only starts: thumbnails, waveforms,
 * proxies. Their results arrive after the action may have committed, when the bound store refuses actions
 * (AbortError) and drops writes; they write as background revisions of their own instead. Plain stores pass through.
 */
export function unboundEditorAsyncStore<T extends object>(set: StoreSet<T>, get: () => T): { set: StoreSet<T>; get: () => T } {
  const base = unbound.get(get);
  return base ? { set: base.set as StoreSet<T>, get: base.get as () => T } : { set, get };
}
/** Revoke only new URLs from a rejected result; source Files and existing URLs remain untouched. */
export function discardUnpublishedMedia(file: MediaFile, baseline?: MediaFile): void {
  const retained = baseline ? collectMediaFileObjectUrls(baseline) : new Set<string>();
  for (const url of collectMediaFileObjectUrls(file)) if (!retained.has(url)) URL.revokeObjectURL(url);
}
if (import.meta.hot) {
  import.meta.hot.dispose(data => { unsubscribe?.(); data.editorAsyncOwnership = ownership; }); import.meta.hot.accept();
}
