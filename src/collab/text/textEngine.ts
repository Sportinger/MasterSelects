/**
 * The Yjs engine for shared text, loaded only where shared text is on: a project without it never downloads Yjs.
 * Applying a `text` step needs it synchronously, so collab code calls `loadTextEngine` before it joins a room
 * that runs the text rules. Without it a `text` step fails loudly instead of merging differently on one device.
 */
import type { SharedTextState } from './sharedText';

export interface TextEngine {
  /** A state with `text` as its content, made the same way on every device (fixed Yjs client 0). */
  seed(text: string, epoch: string, compacted?: Pick<SharedTextState, 'epoch' | 'state'>): SharedTextState;
  /** Text of a stored state, or null when its bytes are damaged or incomplete. */
  read(state: SharedTextState): string | null;
  /** `state` with one update merged. Throws a TypeError for a damaged update or one that lacks what it builds on. */
  apply(state: SharedTextState, update: string): { state: SharedTextState; text: string };
}

let engine: TextEngine | null = null;
let loading: Promise<TextEngine> | null = null;

export function loadTextEngine(): Promise<TextEngine> {
  if (engine) return Promise.resolve(engine);
  loading ??= import('./yjsTextEngine').then(module => {
    engine = module.yjsTextEngine;
    return engine;
  });
  return loading;
}
export const textEngine = (): TextEngine | null => engine;
