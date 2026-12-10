import { useSyncExternalStore } from 'react';

/** What opened the "Where this project is saved" window: the Saved chip or the project path in the middle. */
export type SaveLocationsAnchor = 'status' | 'path';

export interface SaveLocationsPopoverState {
  anchor: SaveLocationsAnchor | null;
  /** Opened by a click or the keyboard: stays until Esc, Close or a click elsewhere. Hover opens it unpinned. */
  pinned: boolean;
}

// Short-lived UI state of one toolbar window, shared by its two openers; nothing here is saved.
const CLOSED: SaveLocationsPopoverState = { anchor: null, pinned: false };
let current: SaveLocationsPopoverState = CLOSED;
const listeners = new Set<() => void>();

function publish(next: SaveLocationsPopoverState): void {
  if (next.anchor === current.anchor && next.pinned === current.pinned) return;
  current = next;
  for (const listener of listeners) listener();
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function readSaveLocationsPopover(): SaveLocationsPopoverState {
  return current;
}

export function useSaveLocationsPopover(): SaveLocationsPopoverState {
  return useSyncExternalStore(subscribe, readSaveLocationsPopover, readSaveLocationsPopover);
}

const HOVER_OPEN_DELAY = 280;
const HOVER_CLOSE_DELAY = 220;
let openTimer: ReturnType<typeof setTimeout> | null = null;
let closeTimer: ReturnType<typeof setTimeout> | null = null;

function clearTimers(): void {
  if (openTimer) clearTimeout(openTimer);
  if (closeTimer) clearTimeout(closeTimer);
  openTimer = null;
  closeTimer = null;
}

export function closeSaveLocations(): void {
  clearTimers();
  publish(CLOSED);
}

/** Mouse hover only: touch and pen open the window with a tap instead. Hovering never unpins it. */
export function hoverEnter(anchor: SaveLocationsAnchor, pointerType: string): void {
  if (pointerType !== 'mouse') return;
  clearTimers();
  if (current.anchor) {
    if (!current.pinned) publish({ anchor, pinned: false });
    return;
  }
  openTimer = setTimeout(() => publish({ anchor, pinned: false }), HOVER_OPEN_DELAY);
}

export function hoverLeave(pointerType: string): void {
  if (pointerType !== 'mouse') return;
  if (openTimer) clearTimeout(openTimer);
  openTimer = null;
  if (current.pinned) return;
  if (closeTimer) clearTimeout(closeTimer);
  closeTimer = setTimeout(() => {
    if (!current.pinned) publish(CLOSED);
  }, HOVER_CLOSE_DELAY);
}

/** The pointer moved from the opener onto the window: keep it open. */
export function hoverKeep(): void {
  if (closeTimer) clearTimeout(closeTimer);
  closeTimer = null;
}

/** Opens pinned under this opener (stays open until Esc, Close or a click elsewhere). */
export function openPinned(anchor: SaveLocationsAnchor): void {
  clearTimers();
  publish({ anchor, pinned: true });
}

/** Opens pinned, or closes when the same opener has it pinned already. */
export function togglePinned(anchor: SaveLocationsAnchor): void {
  clearTimers();
  publish(current.anchor === anchor && current.pinned ? CLOSED : { anchor, pinned: true });
}

export function resetSaveLocationsPopoverForTests(): void {
  closeSaveLocations();
}
