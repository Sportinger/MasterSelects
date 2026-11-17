import { useSyncExternalStore } from 'react';
import { useTimelineStore } from '../../../stores/timeline';

/** How long after the last zoom step the timeline counts as settled again. */
export const TIMELINE_ZOOM_SETTLE_MS = 160;

let zooming = false;
let settleTimer: ReturnType<typeof setTimeout> | null = null;
let unsubscribeStore: (() => void) | null = null;
const listeners = new Set<() => void>();

function publish(next: boolean): void {
  if (zooming === next) return;
  zooming = next;
  for (const listener of listeners) listener();
}

function ensureWatching(): void {
  if (unsubscribeStore) return;
  unsubscribeStore = useTimelineStore.subscribe(state => state.zoom, () => {
    publish(true);
    if (settleTimer) clearTimeout(settleTimer);
    settleTimer = setTimeout(() => { settleTimer = null; publish(false); }, TIMELINE_ZOOM_SETTLE_MS);
  });
}

function subscribe(listener: () => void): () => void {
  ensureWatching();
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}

/**
 * True while the timeline zoom is changing (and for a moment after). Per-clip DOM chrome hides
 * meanwhile, so a zoom gesture only redraws the clip canvases instead of re-laying out hundreds of
 * icon elements every step (2026-11-16: ~15 ms of each 150 ms zoom step in a 950-clip project).
 */
export function useTimelineZoomActivity(): boolean {
  return useSyncExternalStore(subscribe, () => zooming, () => false);
}
