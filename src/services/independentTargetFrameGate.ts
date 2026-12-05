/**
 * Decides when an independent preview target (a second preview panel, an output window) needs
 * a new frame.
 *
 * The render scheduler used to redraw every independent target on every animation frame, about
 * 70 times a second, even when nothing it shows had changed. A second panel on a 4K composition
 * then kept the GPU and, on Linux software presentation, the main thread busy while the user
 * navigated the 3D camera in the main preview. A target now redraws when the inputs of its
 * frame change (its key), during a short settle window after such a change (media seeks and
 * image decodes land a few frames later), and while its layers animate on their own.
 *
 * Content can also change without touching any store (a model, texture or font finishes loading).
 * Such loads ask the engine for a render, which advances the render loop's request epoch. A
 * target redraws for that at most once per heartbeat, and only when the epoch moved since its
 * last frame. The heartbeat used to redraw every target once a second unconditionally: on Linux
 * software presentation a 4K panel then read back and painted 33 MB once a second and the main
 * preview stalled 50-150 ms in those moments while the user drove the 3D camera.
 */
export const INDEPENDENT_TARGET_SETTLE_MS = 600;
export const INDEPENDENT_TARGET_HEARTBEAT_MS = 1000;

interface TargetFrameState {
  key: string;
  changedAt: number;
  renderedAt: number;
  continuous: boolean;
  requestEpoch: number | null;
}

export interface TargetFrameDecision {
  readonly key: string;
  /** Keep redrawing for this long after the key changed; 0 for frames copied from the main loop. */
  readonly settleMs: number;
  /** The engine's render request epoch now; null when the host has none (heartbeat redraws then). */
  readonly requestEpoch?: number | null;
}

const objectIds = new WeakMap<object, number>();
let nextObjectId = 1;

/** A number that changes when the reference changes, for building frame keys from store objects. */
export function referenceKey(value: unknown): number {
  if (value === null || value === undefined) return 0;
  if (typeof value !== 'object' && typeof value !== 'function') return -1;
  let id = objectIds.get(value);
  if (id === undefined) {
    id = nextObjectId++;
    objectIds.set(value, id);
  }
  return id;
}

export class IndependentTargetFrameGate {
  private readonly states = new Map<string, TargetFrameState>();
  private readonly heartbeatMs: number;

  constructor(heartbeatMs = INDEPENDENT_TARGET_HEARTBEAT_MS) {
    this.heartbeatMs = heartbeatMs;
  }

  /** True when the target has to draw the frame described by the decision now. */
  needsFrame(targetId: string, decision: TargetFrameDecision, now: number): boolean {
    const state = this.states.get(targetId);
    if (!state || state.key !== decision.key || state.continuous) return true;
    if (now - state.changedAt < decision.settleMs) return true;
    if (now - state.renderedAt < this.heartbeatMs) return false;
    const epoch = decision.requestEpoch ?? null;
    return epoch === null || state.requestEpoch === null || epoch !== state.requestEpoch;
  }

  markRendered(targetId: string, key: string, now: number, continuous = false, requestEpoch: number | null = null): void {
    const state = this.states.get(targetId);
    this.states.set(targetId, {
      key,
      changedAt: state && state.key === key ? state.changedAt : now,
      renderedAt: now,
      continuous,
      requestEpoch,
    });
  }

  forget(targetId: string): void {
    this.states.delete(targetId);
  }

  clear(): void {
    this.states.clear();
  }
}
