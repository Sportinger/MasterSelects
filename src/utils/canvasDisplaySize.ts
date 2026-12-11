/**
 * A generated canvas may be drawn at a lower resolution than it is shown at:
 * transition overlays are soft gradients, so they render at most 960 px wide
 * but still cover the whole composition. The canvas carries the size it is
 * placed with, and the compositor places it with that size instead of its
 * pixel size (which would show a 1080p frame's overlay at half size).
 */
const DISPLAY_SIZE_DATA_KEY = 'masterselectsDisplaySize';

export interface CanvasDisplaySize {
  width: number;
  height: number;
}

function positive(value: number): boolean {
  return Number.isFinite(value) && value > 0;
}

export function markCanvasDisplaySize(canvas: HTMLCanvasElement, size: CanvasDisplaySize | undefined): void {
  if (!canvas.dataset) return;
  if (size && positive(size.width) && positive(size.height)) {
    canvas.dataset[DISPLAY_SIZE_DATA_KEY] = `${Math.round(size.width)}x${Math.round(size.height)}`;
  } else {
    delete canvas.dataset[DISPLAY_SIZE_DATA_KEY];
  }
}

export function getCanvasDisplaySize(canvas: unknown): CanvasDisplaySize | null {
  const value = (canvas as { dataset?: DOMStringMap } | null | undefined)?.dataset?.[DISPLAY_SIZE_DATA_KEY];
  const match = typeof value === 'string' ? /^(\d+)x(\d+)$/.exec(value) : null;
  if (!match) return null;
  const width = Number(match[1]);
  const height = Number(match[2]);
  return positive(width) && positive(height) ? { width, height } : null;
}
