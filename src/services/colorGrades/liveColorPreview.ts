import type { ColorCorrectionState } from '../../types/colorCorrection';

/**
 * Grades shown while a gesture runs, not yet written to the project. A color-window drag sets the
 * live state of its clip every frame; the renderer reads it (getInterpolatedColorCorrection) and the
 * layer cache rebuilds when the revision moves. Nothing in the timeline store changes until the
 * gesture ends, so dragging no longer rebuilds the timeline UI, stages repository writes or copies
 * a camera-wide grade to dozens of clips per frame (2026-11-17).
 */
const previews = new Map<string, ColorCorrectionState>();
const listeners = new Set<() => void>();
let revision = 0;

function changed(): void {
  revision += 1;
  for (const listener of listeners) listener();
}

export function setLiveColorPreview(clipId: string, state: ColorCorrectionState): void {
  previews.set(clipId, state);
  changed();
}

export function clearLiveColorPreview(clipId: string): void {
  if (previews.delete(clipId)) changed();
}

export function getLiveColorPreview(clipId: string): ColorCorrectionState | undefined {
  return previews.get(clipId);
}

export function getLiveColorPreviewRevision(): number { return revision; }

export function subscribeLiveColorPreview(listener: () => void): () => void {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}
