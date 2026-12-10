import type { StateCreator, StoreApi, StoreMutatorIdentifier } from 'zustand';

export interface StoreMutationBoundary {
  assertAllowed(domain: string): void;
  beginAction(domain: string, label: string): unknown;
  /**
   * Called before the actual set: freeze previous versions of touched entities. `entries`: the setters a caller can
   * have called for this write, outermost first; the stack above the first one on it is the writer (StackCut).
   */
  prepare(domain: string, before: unknown, patch: unknown, replacing: boolean, entries: readonly StackCut[]): unknown;
  finish(domain: string, preparation: unknown, after: unknown): void;
  endAction(action: unknown, error?: unknown): void;
  failed?(domain: string, preparation: unknown, error: unknown): void;
}

/** A function the store plumbing is entered through, as a cut point for the writer's stack. */
export type StackCut = (...args: never[]) => unknown;
export interface RepositoryStoreHandle { getState(): unknown; setState(value: unknown, replace?: boolean): void; }
const stores: Map<string, RepositoryStoreHandle> = import.meta.hot?.data?.repositoryStores ?? new Map();
export function getRepositoryStore(domain: string): RepositoryStoreHandle | undefined { return stores.get(domain); }
interface BoundaryRuntime { boundary: StoreMutationBoundary | null; suspension: number; }
const runtime: BoundaryRuntime = import.meta.hot?.data?.repositoryMutationBoundary ?? { boundary: null, suspension: 0 };

export function installStoreMutationBoundary(boundary: StoreMutationBoundary | null): void { runtime.boundary = boundary; }
export function withRepositoryHydration<T>(action: () => T): T {
  runtime.suspension++;
  try { return action(); } finally { runtime.suspension--; }
}
export function isRepositoryHydrating(): boolean { return runtime.suspension > 0; }

/** Covers actions, internal setters and public setState, before subscribers run. */
export function withRepositoryStoreMutation<T, Mutators extends [StoreMutatorIdentifier, unknown][] = []>(
  domain: string, initializer: StateCreator<T, [], Mutators>,
): StateCreator<T, [], Mutators> {
  return (set, get, store) => {
    // How a write enters the plumbing: the public setter (possibly installed by an outer or inner middleware), the
    // setter an inner middleware hands to the store's actions, or this one. Function identities, not names: they
    // hold in a minified build too.
    let inner: StackCut | null = null;
    const guardedSet = ((update: T | Partial<T> | ((state: T) => T | Partial<T>), replace?: boolean) => {
      const boundary = runtime.suspension ? null : runtime.boundary;
      const before = get();
      const patch = typeof update === 'function' ? (update as (state: T) => T | Partial<T>)(before) : update;
      let preparation: unknown;
      try {
        const entries = [store.setState as StackCut, ...(inner ? [inner] : []), guardedSet as StackCut];
        preparation = boundary?.prepare(domain, before, patch, replace === true, entries);
        if (replace) set(patch as T, true); else set(patch);
        boundary?.finish(domain, preparation, get());
      } catch (error) { boundary?.failed?.(domain, preparation, error); throw error; }
    }) as typeof set;
    const state = initializer(guardedSet, get, store);
    // An inner revision/lease middleware can install its own direct setter.
    // Retain it, routing its underlying set through this boundary exactly once.
    const innerDirectSet = store.setState;
    if (innerDirectSet === set) store.setState = guardedSet as StoreApi<T>['setState'];
    else inner = innerDirectSet as StackCut;
    const wrapped = { ...state };
    for (const key of Object.keys(wrapped as object) as (keyof T)[]) {
      const action = wrapped[key];
      if (typeof action !== 'function') continue;
      (wrapped as Record<keyof T, unknown>)[key] = (...args: unknown[]) => {
        const boundary = runtime.suspension ? null : runtime.boundary;
        const scope = boundary?.beginAction(domain, String(key));
        let result: unknown;
        try { result = (action as (...values: unknown[]) => unknown)(...args); }
        catch (error) { boundary?.endAction(scope, error); throw error; }
        boundary?.endAction(scope);
        return result;
      };
    }
    // A second store for a domain (Vite re-ran a store module that does not keep its instance) takes over the
    // repository boundary while the editor may still show the first one: edits of the first one are then refused.
    // Say so instead of failing later with an ownership error.
    if (stores.has(domain) && stores.get(domain) !== (store as unknown)) {
      console.warn(`[Repository] The "${domain}" store was created a second time (a code update?); reload the editor if edits are refused.`);
    }
    stores.set(domain, store as unknown as RepositoryStoreHandle);
    return wrapped;
  };
}

if (import.meta.hot) {
  import.meta.hot.dispose(data => { data.repositoryMutationBoundary = runtime; data.repositoryStores = stores; });
  import.meta.hot.accept();
}
