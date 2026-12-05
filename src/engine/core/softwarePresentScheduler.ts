/**
 * Paints the software-presented canvases of the page (Linux/Mesa, see SoftwareOutputCanvas)
 * together, once per display frame, the main preview first.
 *
 * Each canvas used to paint the moment its GPU readback finished. A large readback of a second
 * preview panel then landed between two frames of the main preview and held the main thread
 * there (Roman's stage scene: a 4K panel presenting once a second left 50-150 ms holes in the
 * main preview's camera drive). Readbacks now only mark their canvas ready; one animation
 * frame callback paints the newest ready frame of every canvas: primary canvases (the main
 * preview, output windows) always, secondary ones (independent preview panels, scopes) only
 * while the frame's painting stays within a small budget, and never later than
 * SECONDARY_MAX_DEFER_MS. Two readbacks finishing in one frame cost one paint.
 */
export type SoftwarePresentPriority = 'primary' | 'secondary';

export interface SoftwarePresentClient {
  readonly presentPriority: SoftwarePresentPriority;
  /** Paints the newest finished readback, if it is still current. */
  paintReadyFrame(): void;
}

/** Secondary canvases paint in a frame only while that frame's painting took less than this. */
export const SECONDARY_PAINT_BUDGET_MS = 4;
/** A ready secondary frame is painted at the latest after this long, budget or not. */
export const SECONDARY_MAX_DEFER_MS = 100;

const ready = new Map<SoftwarePresentClient, number>();
let frameRequested = false;

function now(): number {
  return typeof performance !== 'undefined' ? performance.now() : Date.now();
}

function scheduleFrame(): void {
  if (frameRequested || ready.size === 0) return;
  frameRequested = true;
  if (typeof requestAnimationFrame === 'function') requestAnimationFrame(paintSoftwarePresentFrame);
  else setTimeout(paintSoftwarePresentFrame, 16);
}

/** A readback of this canvas finished: paint it with the next display frame. */
export function requestSoftwarePaint(client: SoftwarePresentClient): void {
  if (!ready.has(client)) ready.set(client, now());
  scheduleFrame();
}

export function cancelSoftwarePaint(client: SoftwarePresentClient): void {
  ready.delete(client);
}

/** The animation-frame callback; exported for tests. */
export function paintSoftwarePresentFrame(): void {
  frameRequested = false;
  const start = now();
  const clients = [...ready.entries()];
  ready.clear();
  for (const [client] of clients) {
    if (client.presentPriority === 'primary') client.paintReadyFrame();
  }
  for (const [client, readySince] of clients) {
    if (client.presentPriority === 'primary') continue;
    const current = now();
    if (current - start > SECONDARY_PAINT_BUDGET_MS && current - readySince < SECONDARY_MAX_DEFER_MS) {
      ready.set(client, readySince);
      continue;
    }
    client.paintReadyFrame();
  }
  scheduleFrame();
}

export function resetSoftwarePresentSchedulerForTests(): void {
  ready.clear();
  frameRequested = false;
}
