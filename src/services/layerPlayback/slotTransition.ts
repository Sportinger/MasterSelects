// Crossfade timing of live slot layers (docs/Features/Slot-Grid.md, "Transitions").
//
// The incoming slot fades in above the outgoing one. The outgoing slot stays nearly
// opaque until late in the fade, so two opaque full-frame slots mix without a dip
// toward the layers below, and transparent parts of the outgoing slot still leave.

export interface SlotFade {
  /** performance.now() when the fade started; null while the incoming slot is loading. */
  startedAt: number | null;
  durationMs: number;
  /** Opacity the fading slot started from (an interrupted fade continues from there). */
  from: number;
}

function clamp01(value: number): number {
  return Math.max(0, Math.min(1, value));
}

/** 0..1 progress of a fade; a fade that has not started is at 0, a cut is done at once. */
export function resolveSlotFadeProgress(fade: SlotFade | null | undefined, nowMs: number): number {
  if (!fade) return 1;
  if (fade.startedAt === null) return 0;
  if (!(fade.durationMs > 0)) return 1;
  return clamp01((nowMs - fade.startedAt) / fade.durationMs);
}

function smoothstep(progress: number): number {
  const p = clamp01(progress);
  return p * p * (3 - 2 * p);
}

/** Opacity factor of a slot fading in. */
export function getIncomingSlotOpacity(fade: SlotFade | null | undefined, nowMs: number): number {
  if (!fade) return 1;
  const progress = resolveSlotFadeProgress(fade, nowMs);
  return fade.from + (1 - fade.from) * smoothstep(progress);
}

/**
 * Opacity factor of a slot fading out. Under an incoming slot it holds on longer
 * (1 - p^4); fading out alone (layer cleared) it follows the incoming curve backwards.
 */
export function getOutgoingSlotOpacity(
  fade: SlotFade,
  nowMs: number,
  options: { underIncoming: boolean },
): number {
  const progress = resolveSlotFadeProgress(fade, nowMs);
  const remaining = options.underIncoming ? 1 - progress ** 4 : 1 - smoothstep(progress);
  return fade.from * clamp01(remaining);
}

export function isSlotFadeDone(fade: SlotFade | null | undefined, nowMs: number): boolean {
  return !fade || (fade.startedAt !== null && resolveSlotFadeProgress(fade, nowMs) >= 1);
}

export function createSlotFade(transitionSeconds: number, from = 0): SlotFade | null {
  const durationMs = Math.max(0, transitionSeconds) * 1000;
  return durationMs > 0 ? { startedAt: null, durationMs, from: clamp01(from) } : null;
}
