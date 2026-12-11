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
export const NOMINAL_FRAME: FrameSize = { width: 1920, height: 1080 };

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

function validFrame(frame: FrameSize | undefined): FrameSize {
  return frame && Number.isFinite(frame.width) && frame.width > 0 && Number.isFinite(frame.height) && frame.height > 0
    ? frame
    : NOMINAL_FRAME;
}

/** The frame's shorter side in pixels: masks size their shape and edge by it, so 720p, 1080p and portrait match. */
export function getFrameShortSide(frame?: FrameSize): number {
  const { width, height } = validFrame(frame);
  return Math.min(width, height);
}

/**
 * Normalized outline (0..1 on both axes) of a shape given in units of the
 * frame's shorter side around the center: a circle stays round and a star
 * regular whatever the frame's aspect ratio.
 */
export function toAspectCorrectOutline(shape: readonly Point[], frame?: FrameSize): Point[] {
  const { width, height } = validFrame(frame);
  const side = Math.min(width, height);
  return shape.map(([u, v]) => [0.5 + u * side / width, 0.5 + v * side / height]);
}

/** Sutherland–Hodgman clip of a polygon to the frame (0..1 on both axes). */
function clipToFrame(polygon: readonly Point[]): Point[] {
  const edges: Array<(point: Point) => number> = [
    ([x]) => x, ([x]) => 1 - x, ([, y]) => y, ([, y]) => 1 - y,
  ];
  let output: Point[] = [...polygon];
  for (const inside of edges) {
    const input = output;
    output = [];
    for (let index = 0; index < input.length; index += 1) {
      const current = input[index];
      const previous = input[(index + input.length - 1) % input.length];
      const dc = inside(current), dp = inside(previous);
      if ((dc >= 0) !== (dp >= 0)) {
        const t = dp / (dp - dc);
        output.push([previous[0] + (current[0] - previous[0]) * t, previous[1] + (current[1] - previous[1]) * t]);
      }
      if (dc >= 0) output.push(current);
    }
    if (output.length === 0) return output;
  }
  return output;
}

/** Share of the frame (0..1) an outline covers. */
export function getFrameCoverage(outline: readonly Point[]): number {
  const clipped = clipToFrame(outline);
  let twiceArea = 0;
  for (let index = 0; index < clipped.length; index += 1) {
    const [x1, y1] = clipped[index];
    const [x2, y2] = clipped[(index + 1) % clipped.length];
    twiceArea += x1 * y2 - x2 * y1;
  }
  return Math.min(1, Math.abs(twiceArea) / 2);
}

/**
 * Scales (0..1 of the fitted end shape) at which the shape covers 1/steps,
 * 2/steps … of the frame. An iris keyed through them reveals the frame evenly
 * over the transition, so its shape stays in view instead of filling the frame
 * by the middle.
 */
export function getEvenCoverageScales(fitted: readonly Point[], steps: number): number[] {
  return Array.from({ length: steps + 1 }, (_, step) => {
    if (step === 0) return 0;
    if (step === steps) return 1;
    const target = step / steps;
    let low = 0;
    let high = 1;
    for (let iteration = 0; iteration < 32; iteration += 1) {
      const middle = (low + high) / 2;
      if (getFrameCoverage(scaleAboutCenter(fitted, middle)) < target) low = middle;
      else high = middle;
    }
    return (low + high) / 2;
  });
}

export { scaleAboutCenter };

