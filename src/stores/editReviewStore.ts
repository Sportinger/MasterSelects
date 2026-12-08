import { create } from 'zustand';
import { subscribeWithSelector } from 'zustand/middleware';
import type { OverwrittenValue } from '../collab/operations/applyOperation';
import type { OperationBody } from '../collab/protocol';

/** An own edit that did not end up as made, kept until the person has dealt with it. */
export interface EditReviewItem {
  id: string; at: number; text: string; detail?: string;
  /** Objects it was about. */ entities: string[];
  /** Own values someone replaced. */ restore?: OverwrittenValue[];
  /** The whole edit, when making it again can work. */ again?: OperationBody;
}
export type HistoryView = 'history' | 'story' | 'variants' | 'review';
interface EditReviewStore {
  roomId: string | null; items: EditReviewItem[];
  view: HistoryView;
  open: (roomId: string | null) => void;
  add: (item: EditReviewItem) => void;
  remove: (id: string) => void;
  clear: () => void;
}
const LIMIT = 300, LIMIT_CHARS = 1_000_000, storageKey = (roomId: string): string => `ms.collab.review:${roomId}`;
function read(roomId: string | null): EditReviewItem[] {
  if (!roomId) return [];
  try { const stored = JSON.parse(localStorage.getItem(storageKey(roomId)) ?? '[]') as unknown; return Array.isArray(stored) ? stored as EditReviewItem[] : []; } catch { return []; }
}
function write(roomId: string | null, items: EditReviewItem[]): EditReviewItem[] {
  if (!roomId) return items;
  try {
    if (!items.length) { localStorage.removeItem(storageKey(roomId)); return items; }
    // The text of an entry always stays; only its stored values give way when there is no room.
    let text = JSON.stringify(items);
    if (text.length > LIMIT_CHARS) text = JSON.stringify(items.map(({ restore: _restore, again: _again, ...item }) => item));
    localStorage.setItem(storageKey(roomId), text);
  } catch { /* The list stays for this session. */ }
  return items;
}
/** Another tab may have written since. */
const current = (state: Pick<EditReviewStore, 'roomId' | 'items'>): EditReviewItem[] => state.roomId ? read(state.roomId) : state.items;
/** The personal list of a shared project, on this device. It is a to-do list, not project content. */
export const useEditReviewStore = create<EditReviewStore>()(subscribeWithSelector(set => ({
  roomId: null, items: [], view: 'history',
  open: roomId => set(state => state.roomId === roomId ? state : { roomId, items: read(roomId) }),
  add: item => set(state => ({ items: write(state.roomId, [...current(state), item].slice(-LIMIT)) })),
  remove: id => set(state => ({ items: write(state.roomId, current(state).filter(item => item.id !== id)) })),
  clear: () => set(state => ({ items: write(state.roomId, []) })),
})));
