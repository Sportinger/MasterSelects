/** Runs in the task that drew the preview: only there do the canvas and the state it was drawn from belong together. */
const listeners = new Set<() => void>();
export function onFrameRendered(listener: () => void): () => void { listeners.add(listener); return () => { listeners.delete(listener); }; }
export function notifyFrameRendered(): void { for (const listener of listeners) listener(); }
