/**
 * Geometry of the vector masks a transition composition animates (Wipe, Iris,
 * Barn Door). Mask points are normalized to the frame: 0..1 on both axes.
 *
 * A reveal must run over the whole transition: hidden at the start, the frame
 * just covered at the end. A shape larger than the frame would cover it long
 * before the end, so each end shape is the smallest scaled copy of its outline
 * that covers the frame plus the reach of the mask's feather.
 */

/** Frame the feather reach is measured against when the composition size is unknown. */
const NOMINAL_FRAME: FrameSize = { width: 1920, height: 1080 };

/** Pixel size of the composition the masks render in: the feather counts its pixels. */
export interface FrameSize {
  width: number;
  height: number;
}
/** The feather is a Gaussian blur: 2.5 standard deviations leave under 1 % of the edge. */
const FEATHER_REACH = 2.5;

export interface MaskMargin {
  x: number;
  y: number;
}

/** How far past the frame edge a mask edge must lie so its feather no longer shows inside. */
export function getFeatherMargin(featherPixels: number, frame: FrameSize = NOMINAL_FRAME): MaskMargin {
  const reach = Math.max(0, featherPixels) * FEATHER_REACH;
  const valid = (value: number, fallback: number) => (Number.isFinite(value) && value > 0 ? value : fallback);
  return { x: reach / valid(frame.width, NOMINAL_FRAME.width), y: reach / valid(frame.height, NOMINAL_FRAME.height) };
}

type Point = readonly [number, number];

function isInsidePolygon(polygon: readonly Point[], x: number, y: number): boolean {
  let inside = false;
  for (let index = 0, previous = polygon.length - 1; index < polygon.length; previous = index, index += 1) {
    const [xi, yi] = polygon[index];
    const [xj, yj] = polygon[previous];
    if ((yi > y) !== (yj > y) && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}

const BORDER_SAMPLES = 32;

/** The frame (plus margin) is covered when its whole border lies inside the outline. */
function coversFrame(polygon: readonly Point[], margin: MaskMargin): boolean {
  const left = -margin.x, right = 1 + margin.x, top = -margin.y, bottom = 1 + margin.y;
  for (let step = 0; step <= BORDER_SAMPLES; step += 1) {
    const t = step / BORDER_SAMPLES;
    const x = left + (right - left) * t;
    const y = top + (bottom - top) * t;
    if (!isInsidePolygon(polygon, x, top) || !isInsidePolygon(polygon, x, bottom) ||
      !isInsidePolygon(polygon, left, y) || !isInsidePolygon(polygon, right, y)) {
      return false;
    }
  }
  return true;
}

function scaleAboutCenter(outline: readonly Point[], scale: number): Point[] {
  return outline.map(([x, y]) => [0.5 + (x - 0.5) * scale, 0.5 + (y - 0.5) * scale]);
}

/**
 * Smallest copy of `outline`, scaled about the frame center, that covers the
 * frame plus `margin`. The outline must be star-shaped around the center (all
 * transition shapes are), so covering the border covers the inside too.
 */
export function fitOutlineToCoverFrame(outline: readonly Point[], margin: MaskMargin): Point[] {
  let low = 0;
  let high = 1;
  while (!coversFrame(scaleAboutCenter(outline, high), margin)) high *= 2;
  for (let iteration = 0; iteration < 40; iteration += 1) {
    const middle = (low + high) / 2;
    if (coversFrame(scaleAboutCenter(outline, middle), margin)) high = middle;
    else low = middle;
  }
  return scaleAboutCenter(outline, high);
}

export interface WipeTravel {
  axis: 'x' | 'y';
  start: number;
  end: number;
}

/**
 * Mask position travel of a wipe whose edge sits at position 0 (see
 * buildWipeMask): from just outside the frame on the side the reveal starts,
 * to just outside the opposite side, so the edge crosses the frame over the
 * whole transition.
 */
export function getWipeTravel(direction: 'left' | 'right' | 'up' | 'down', margin: MaskMargin): WipeTravel {
  if (direction === 'left') return { axis: 'x', start: 1 + margin.x, end: -margin.x };
  if (direction === 'right') return { axis: 'x', start: -margin.x, end: 1 + margin.x };
  if (direction === 'up') return { axis: 'y', start: 1 + margin.y, end: -margin.y };
  return { axis: 'y', start: -margin.y, end: 1 + margin.y };
}
