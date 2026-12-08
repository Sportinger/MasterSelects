import type { RepositoryProjection } from '../contracts';

export interface EditorContentPublication { generation: number; revisionId: string | null; blocked: boolean; }
interface PublicationRuntime { value: EditorContentPublication; listeners: Set<() => void>; holds?: Set<symbol>; }
const runtime: PublicationRuntime = import.meta.hot?.data?.editorContentPublication ?? {
  value: Object.freeze({ generation: 0, revisionId: null, blocked: false }), listeners: new Set(),
};
/** Non-React render/audio consumers must read this before obtaining store projections. */
export function readEditorContentPublication(): EditorContentPublication { return runtime.value; }
export function subscribeEditorContentPublication(listener: () => void): () => void {
  runtime.listeners.add(listener); return () => runtime.listeners.delete(listener);
}
/**
 * Nothing may write or take changes until the returned function is called, optionally with the projection now shown.
 * Holds nest, and an edit that ends meanwhile cannot lift them: what it let through would go into stores that a
 * composition switch or project activation is about to replace.
 */
export function holdEditorContentPublication(): (projection?: Pick<RepositoryProjection, 'generation' | 'revisionId'>) => void {
  const token = Symbol('publication hold');
  (runtime.holds ??= new Set()).add(token);
  update({ ...runtime.value, blocked: true });
  return projection => {
    if (!runtime.holds?.delete(token)) return;
    if (projection) publishEditorContentProjection(projection);
    else if (!runtime.holds.size) update({ ...runtime.value, blocked: false });
  };
}
export function publishEditorContentProjection(projection: Pick<RepositoryProjection, 'generation' | 'revisionId'>): void {
  update({ generation: projection.generation, revisionId: projection.revisionId, blocked: Boolean(runtime.holds?.size) });
}
function update(value: EditorContentPublication): void {
  runtime.value = Object.freeze(value);
  for (const listener of runtime.listeners) listener();
}
if (import.meta.hot) {
  import.meta.hot.dispose(data => { data.editorContentPublication = runtime; });
  import.meta.hot.accept();
}
