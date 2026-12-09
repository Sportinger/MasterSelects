/** Shared text on Yjs. Loaded on demand through textEngine.ts; nothing else in collab/ imports Yjs directly. */
import * as Y from 'yjs';
import { textPrint, type SharedTextState } from './sharedText';
import type { TextEngine } from './textEngine';

/** Name of the one text type in every shared text document. */
export const TEXT_TYPE = 't';
const CHUNK = 0x8000;

export function toBase64(bytes: Uint8Array): string {
  let binary = '';
  for (let start = 0; start < bytes.length; start += CHUNK)
    binary += String.fromCharCode(...bytes.subarray(start, start + CHUNK));
  return btoa(binary);
}
export function fromBase64(text: string): Uint8Array {
  let binary: string;
  try {
    binary = atob(text);
  } catch {
    throw new TypeError('A shared text update is not base64');
  }
  const bytes = new Uint8Array(binary.length);
  for (let index = 0; index < binary.length; index++) bytes[index] = binary.charCodeAt(index);
  return bytes;
}

export const textOf = (doc: Y.Doc): string => doc.getText(TEXT_TYPE).toString();
/** Whether the document waits for parts it was never given: its text would differ from what its author saw. */
export const isIncomplete = (doc: Y.Doc): boolean => doc.store.pendingStructs !== null || doc.store.pendingDs !== null;

/** Stored form of a document. */
export function encodeState(doc: Y.Doc, epoch: string, from?: Pick<SharedTextState, 'compacted' | 'previous'>): SharedTextState {
  const vector = [...Y.decodeStateVector(Y.encodeStateVector(doc))].toSorted(([a], [b]) => a - b);
  return {
    epoch,
    print: textPrint(textOf(doc)),
    vector,
    state: toBase64(Y.encodeStateAsUpdate(doc)),
    ...(from?.compacted && from.previous ? { compacted: from.compacted, previous: from.previous } : {}),
  };
}

/** A document holding a stored state, or null when the bytes are damaged, incomplete or hold another text. */
export function loadDoc(state: SharedTextState): Y.Doc | null {
  const doc = new Y.Doc();
  try {
    Y.applyUpdate(doc, fromBase64(state.state));
  } catch {
    doc.destroy();
    return null;
  }
  if (isIncomplete(doc) || textPrint(textOf(doc)) !== state.print) {
    doc.destroy();
    return null;
  }
  return doc;
}

export function seedDoc(text: string): Y.Doc {
  const doc = new Y.Doc();
  // Every device seeds the same epoch with the same items: equal client and clocks, so they merge instead of doubling.
  doc.clientID = 0;
  if (text) doc.getText(TEXT_TYPE).insert(0, text);
  return doc;
}

export const yjsTextEngine: TextEngine = {
  seed(text, epoch, compacted) {
    const doc = seedDoc(text);
    try {
      return encodeState(doc, epoch, compacted && { compacted: compacted.epoch, previous: compacted.state });
    } finally {
      doc.destroy();
    }
  },
  read(state) {
    const doc = loadDoc(state);
    if (!doc) return null;
    try {
      return textOf(doc);
    } finally {
      doc.destroy();
    }
  },
  apply(state, update) {
    const doc = loadDoc(state);
    if (!doc) throw new TypeError('A shared text state is damaged');
    try {
      try {
        Y.applyUpdate(doc, fromBase64(update));
      } catch (error) {
        throw new TypeError(`A shared text update is damaged: ${(error as Error)?.message ?? error}`);
      }
      if (isIncomplete(doc)) throw new TypeError('A shared text update builds on text this state does not hold');
      return { state: encodeState(doc, state.epoch, state), text: textOf(doc) };
    } finally {
      doc.destroy();
    }
  },
};
