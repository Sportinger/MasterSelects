import type { ClipMask } from '../../types/masks';
import type { Keyframe } from '../../types/keyframes';
import type { TransitionRenderState } from '../../types/layers';
import type { TransitionPrimitive } from '../../transitions';
import { makeKeyframe, makeMaskPathKeyframe } from './transitionCompositionKeyframes';
import { TRANSITION_RENDER_PROGRESS_PROPERTY } from '../../utils/transitionRenderInterpolation';
import {
  fitOutlineToCoverFrame,
  getEvenCoverageScales,
  getFeatherMargin,
  getFrameShortSide,
  getWipeTravel,
  scaleAboutCenter,
  toAspectCorrectOutline,
} from './transitionCompositionMaskGeometry';
import type { FrameSize } from './transitionCompositionMaskGeometry';

export function makeMaskVertex(maskId: string, index: number, x: number, y: number): ClipMask['vertices'][number] {
  return {
    id: `${maskId}:v:${index}`,
    x,
    y,
    handleIn: { x: 0, y: 0 },
    handleOut: { x: 0, y: 0 },
    handleMode: 'none',
  };
}

export function buildIncomingRevealMask(maskId: string): ClipMask {
  return {
    id: maskId,
    name: 'Light Leak Reveal',
    mode: 'add',
    inverted: false,
    opacity: 1,
    feather: 120,
    featherQuality: 80,
    enabled: true,
    visible: true,
    outlineColor: '#ffb36a',
    closed: true,
    expanded: true,
    position: { x: -0.62, y: 0 },
    vertices: [
      makeMaskVertex(maskId, 0, -2, -1),
      makeMaskVertex(maskId, 1, 0.22, -1),
      makeMaskVertex(maskId, 2, 0.58, 2),
      makeMaskVertex(maskId, 3, -2, 2),
    ],
  };
}

/** Feather pixels of a value made for a 1080-pixel short side, at the frame's size (unknown frame: as given). */
function scaleFeatherToFrame(pixelsAt1080: number, frame: FrameSize | undefined): number {
  if (!frame) return pixelsAt1080;
  return Math.round(pixelsAt1080 * getFrameShortSide(frame) / 1080 * 10) / 10;
}

export function buildWipeMask(
  maskId: string,
  direction: 'left' | 'right' | 'up' | 'down',
  feather: number | undefined,
  /** Composition size: the edge keeps its 1080p width relative to the frame (rev 5). Omitted: fixed pixels. */
  frame?: FrameSize,
): ClipMask {
  const vertices = direction === 'left'
    ? [[0, -3], [3, -3], [3, 3], [0, 3]]
    : direction === 'up'
      ? [[-3, 0], [3, 0], [3, 3], [-3, 3]]
      : direction === 'down'
        ? [[-3, -3], [3, -3], [3, 0], [-3, 0]]
        : [[-3, -3], [0, -3], [0, 3], [-3, 3]];

  return {
    id: maskId,
    name: 'Transition Wipe',
    mode: 'add',
    inverted: false,
    opacity: 1,
    feather: scaleFeatherToFrame(Math.max(0, Math.round((feather ?? 0.02) * 1200)), frame),
    featherQuality: 80,
    enabled: true,
    visible: true,
    outlineColor: '#4a9eff',
    closed: true,
    expanded: false,
    position: { x: 0, y: 0 },
    vertices: vertices.map(([x, y], index) => makeMaskVertex(maskId, index, x, y)),
  };
}

export function buildRectMaskVertices(maskId: string, left: number, top: number, right: number, bottom: number): ClipMask['vertices'] {
  return [
    makeMaskVertex(maskId, 0, left, top),
    makeMaskVertex(maskId, 1, right, top),
    makeMaskVertex(maskId, 2, right, bottom),
    makeMaskVertex(maskId, 3, left, bottom),
  ];
}

export function buildPolygonMaskVertices(maskId: string, points: readonly [number, number][]): ClipMask['vertices'] {
  return points.map(([x, y], index) => makeMaskVertex(maskId, index, x, y));
}

export function collapseMaskVertices(vertices: ClipMask['vertices'], x = 0.5, y = 0.5): ClipMask['vertices'] {
  return vertices.map((vertex) => ({
    ...vertex,
    x,
    y,
    handleIn: { x: 0, y: 0 },
    handleOut: { x: 0, y: 0 },
  }));
}

type RevealMaskPrimitive = Extract<TransitionPrimitive, { kind: 'mask' }>;

/**
 * Outline of each reveal shape at the size materializer revisions before 3
 * used as the end shape: two to five times the frame, so the reveal was done
 * after a quarter of the transition. Current templates fit it to the frame
 * (fitOutlineToCoverFrame); the old size stays to recognize stored masks.
 */
function getLegacyRevealOutline(primitive: RevealMaskPrimitive): [number, number][] {
  const shape = primitive.mask === 'shape' ? primitive.shape : undefined;
  if (shape === 'circle' || shape === 'oval') {
    return Array.from({ length: 24 }, (_, index) => {
      const angle = (index / 24) * Math.PI * 2;
      const radiusX = shape === 'oval' ? 2.3 : 2.1;
      const radiusY = shape === 'oval' ? 1.45 : 2.1;
      return [0.5 + Math.cos(angle) * radiusX, 0.5 + Math.sin(angle) * radiusY];
    });
  }
  if (shape === 'triangle') return [[0.5, -1.8], [2.5, 2.2], [-1.5, 2.2]];
  if (shape === 'diamond') return [[0.5, -1.8], [2.8, 0.5], [0.5, 2.8], [-1.8, 0.5]];
  if (shape === 'cross') {
    return [[-0.35, -2], [1.35, -2], [1.35, -0.35], [3, -0.35], [3, 1.35], [1.35, 1.35], [1.35, 3], [-0.35, 3], [-0.35, 1.35], [-2, 1.35], [-2, -0.35], [-0.35, -0.35]];
  }
  if (shape === 'star') {
    return Array.from({ length: 10 }, (_, index) => {
      const angle = -Math.PI / 2 + index * Math.PI / 5;
      const radius = index % 2 === 0 ? 2.5 : 1.05;
      return [0.5 + Math.cos(angle) * radius, 0.5 + Math.sin(angle) * radius];
    });
  }
  return [[-2, -2], [3, -2], [3, 3], [-2, 3]];
}

/**
 * Which masks to build:
 * - 'fitted' (revision 5): iris shapes keep their proportions in any frame, have a
 *   narrow edge relative to the frame, and reveal the frame evenly over the transition;
 * - 'stretched' (revisions 3–4): end shapes fitted to the frame but stretched to its
 *   aspect ratio, 80/60 px edges, one ease-in-out growth;
 * - 'legacy' (before revision 3): end shapes two to five frames large.
 * The older two are built only to recognize stored, untouched masks on upgrade.
 */
export type RevealMaskGeometry = 'fitted' | 'stretched' | 'legacy';

/** Iris edge: a Gaussian blur of 1.2 % of the frame's short side (13 px at 1080p), soft but narrow. */
const SHAPE_FEATHER_SHORT_SIDE = 0.012;
/** Keyframes of the even reveal: the frame coverage grows by 1/8 per step. */
const EVEN_REVEAL_STEPS = 8;

/**
 * Transient transition compositions (no stored composition) are rebuilt for every
 * preview and export frame: keep the coverage search out of that loop. The fitted
 * outline depends only on shape and frame size, so its points are the key.
 */
const evenCoverageScalesCache = new Map<string, number[]>();
/** Fitted iris end shapes by shape and frame size (their feather follows from the frame). */
const fittedOutlineCache = new Map<string, [number, number][]>();

function getCachedEvenCoverageScales(fitted: readonly [number, number][]): number[] {
  const key = fitted.map(([x, y]) => `${x.toFixed(6)},${y.toFixed(6)}`).join(';');
  let scales = evenCoverageScalesCache.get(key);
  if (!scales) {
    if (evenCoverageScalesCache.size > 64) evenCoverageScalesCache.clear();
    scales = getEvenCoverageScales(fitted, EVEN_REVEAL_STEPS);
    evenCoverageScalesCache.set(key, scales);
  }
  return scales;
}

function getRevealFeather(primitive: RevealMaskPrimitive, geometry: RevealMaskGeometry, frame?: FrameSize): number {
  if (geometry !== 'fitted') return primitive.mask === 'shape' ? 80 : 60;
  if (primitive.mask === 'shape') return Math.round(getFrameShortSide(frame) * SHAPE_FEATHER_SHORT_SIDE * 10) / 10;
  return scaleFeatherToFrame(60, frame ?? { width: 1920, height: 1080 });
}

/** Iris shapes in units of the frame's short side around the center (current geometry). */
function getUnitRevealShape(primitive: RevealMaskPrimitive): [number, number][] {
  const shape = primitive.mask === 'shape' ? primitive.shape : undefined;
  if (shape === 'circle' || shape === 'oval') {
    return Array.from({ length: 64 }, (_, index) => {
      const angle = (index / 64) * Math.PI * 2;
      return [Math.cos(angle) * (shape === 'oval' ? 1.6 : 1), Math.sin(angle)];
    });
  }
  if (shape === 'rect') return [[-1, -1], [1, -1], [1, 1], [-1, 1]];
  // The other shapes keep their legacy proportions, centered.
  return getLegacyRevealOutline(primitive).map(([x, y]) => [x - 0.5, y - 0.5]);
}

function getRevealOutline(primitive: RevealMaskPrimitive, geometry: RevealMaskGeometry, frame?: FrameSize): [number, number][] {
  const legacy = getLegacyRevealOutline(primitive);
  if (geometry === 'legacy') return legacy;
  const margin = getFeatherMargin(getRevealFeather(primitive, geometry, frame), frame);
  if (primitive.mask !== 'shape' || (geometry === 'stretched' && primitive.shape === 'rect')) {
    return [[-margin.x, -margin.y], [1 + margin.x, -margin.y], [1 + margin.x, 1 + margin.y], [-margin.x, 1 + margin.y]];
  }
  if (geometry === 'stretched') return fitOutlineToCoverFrame(legacy, margin).map(([x, y]) => [x, y]);
  const key = `${primitive.mask === 'shape' ? primitive.shape : ''}|${frame?.width ?? ''}x${frame?.height ?? ''}`;
  let fitted = fittedOutlineCache.get(key);
  if (!fitted) {
    if (fittedOutlineCache.size > 64) fittedOutlineCache.clear();
    fitted = fitOutlineToCoverFrame(toAspectCorrectOutline(getUnitRevealShape(primitive), frame), margin).map(([x, y]) => [x, y]);
    fittedOutlineCache.set(key, fitted);
  }
  return fitted.map(([x, y]) => [x, y]);
}

export function buildGenericRevealMask(
  maskId: string,
  primitive: RevealMaskPrimitive,
  geometry: RevealMaskGeometry = 'fitted',
  /** Composition size; the fitted end shape covers the feather's reach in its pixels. */
  frame?: FrameSize,
): ClipMask {
  return {
    id: maskId,
    name: 'Transition Reveal',
    mode: 'add',
    inverted: false,
    opacity: 1,
    feather: getRevealFeather(primitive, geometry, frame),
    featherQuality: 80,
    enabled: true,
    visible: true,
    outlineColor: '#4a9eff',
    closed: true,
    expanded: false,
    position: { x: 0, y: 0 },
    vertices: buildPolygonMaskVertices(maskId, getRevealOutline(primitive, geometry, frame)),
  };
}

/** Start shape of a reveal: a point in the center, or a line for the Barn Door center masks. */
function getCollapsedRevealVertices(
  maskId: string,
  primitive: RevealMaskPrimitive,
  mask: ClipMask,
  geometry: RevealMaskGeometry,
  frame: FrameSize | undefined,
): ClipMask['vertices'] {
  if (primitive.mask !== 'center') return collapseMaskVertices(mask.vertices);
  const [top, bottom, left, right] = geometry === 'legacy'
    ? [-2, 3, -2, 3]
    : (() => {
        const margin = getFeatherMargin(mask.feather, frame);
        return [-margin.y, 1 + margin.y, -margin.x, 1 + margin.x];
      })();
  return primitive.axis === 'x'
    ? buildRectMaskVertices(maskId, 0.5, top, 0.5, bottom)
    : buildRectMaskVertices(maskId, left, 0.5, right, 0.5);
}

export function buildMaskMaterializationFromRecipe(
  recipe: readonly TransitionPrimitive[],
  target: 'outgoing' | 'incoming',
  clipId: string,
  duration: number,
  seed?: number,
  geometry: RevealMaskGeometry = 'fitted',
  frame?: FrameSize,
): { masks: ClipMask[]; keyframes: Keyframe[]; transitionRender?: TransitionRenderState } {
  const masks: ClipMask[] = [];
  const keyframes: Keyframe[] = [];
  let transitionRender: TransitionRenderState | undefined;
  recipe.forEach((primitive, index) => {
    if (primitive.kind !== 'mask' || primitive.target !== target) return;

    if (primitive.mask === 'clock' || primitive.mask === 'procedural' || primitive.mask === 'pattern') {
      transitionRender = primitive.mask === 'clock'
        ? {
            kind: 'clock-mask',
            progress: 0,
            clockwise: primitive.clockwise ?? true,
            angleOffset: primitive.angleOffset ?? 0,
          }
        : primitive.mask === 'procedural'
          ? { kind: 'procedural-mask', procedural: primitive.procedural, progress: 0, seed }
          : { kind: 'pattern-mask', pattern: primitive.pattern, progress: 0 };
      keyframes.push(
        makeKeyframe(clipId, TRANSITION_RENDER_PROGRESS_PROPERTY, 0, 0),
        makeKeyframe(clipId, TRANSITION_RENDER_PROGRESS_PROPERTY, duration, 1, 'ease-in-out'),
      );
      return;
    }

    const maskId = `transition-comp:${clipId}:mask:${index}`;
    if (primitive.mask === 'wipe') {
      const mask = buildWipeMask(maskId, primitive.direction, primitive.feather, geometry === 'fitted' ? frame : undefined);
      masks.push(mask);
      const legacyTravel = primitive.direction === 'left' || primitive.direction === 'up' ? 1.2 : -1.2;
      const travel = geometry === 'legacy'
        ? { axis: primitive.direction === 'up' || primitive.direction === 'down' ? 'y' : 'x', start: legacyTravel, end: -legacyTravel }
        : getWipeTravel(primitive.direction, getFeatherMargin(mask.feather, frame));
      keyframes.push(makeKeyframe(clipId, `mask.${maskId}.position.${travel.axis}` as Keyframe['property'], 0, travel.start));
      keyframes.push(makeKeyframe(clipId, `mask.${maskId}.position.${travel.axis}` as Keyframe['property'], duration, travel.end, 'ease-in-out'));
      return;
    }

    const mask = buildGenericRevealMask(maskId, primitive, geometry, frame);
    masks.push(mask);
    keyframes.push(makeMaskPathKeyframe(clipId, maskId, 0, getCollapsedRevealVertices(maskId, primitive, mask, geometry, frame)));
    if (geometry === 'fitted' && primitive.mask === 'shape') {
      // The iris reveals the frame evenly: its shape stays in view over the whole transition.
      const fitted = mask.vertices.map((vertex): [number, number] => [vertex.x, vertex.y]);
      const scales = getCachedEvenCoverageScales(fitted);
      for (let step = 1; step < EVEN_REVEAL_STEPS; step += 1) {
        const points = scaleAboutCenter(fitted, scales[step]).map(([x, y]): [number, number] => [x, y]);
        keyframes.push(makeMaskPathKeyframe(clipId, maskId, duration * step / EVEN_REVEAL_STEPS, buildPolygonMaskVertices(maskId, points)));
      }
      keyframes.push(makeMaskPathKeyframe(clipId, maskId, duration, mask.vertices));
      return;
    }
    keyframes.push(makeMaskPathKeyframe(clipId, maskId, duration, mask.vertices, 'ease-in-out'));
  });
  return { masks, keyframes, transitionRender };
}
