import type { ClipMask } from '../../types/masks';
import type { Keyframe } from '../../types/keyframes';
import type { TransitionRenderState } from '../../types/layers';
import type { TransitionPrimitive } from '../../transitions';
import { makeKeyframe, makeMaskPathKeyframe } from './transitionCompositionKeyframes';
import { TRANSITION_RENDER_PROGRESS_PROPERTY } from '../../utils/transitionRenderInterpolation';
import { fitOutlineToCoverFrame, getFeatherMargin, getWipeTravel } from './transitionCompositionMaskGeometry';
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

export function buildWipeMask(maskId: string, direction: 'left' | 'right' | 'up' | 'down', feather: number | undefined): ClipMask {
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
    feather: Math.max(0, Math.round((feather ?? 0.02) * 1200)),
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

/** Which end-shape size to build: the current fitted one, or the one stored before revision 3. */
export type RevealMaskGeometry = 'fitted' | 'legacy';

function getRevealFeather(primitive: RevealMaskPrimitive): number {
  return primitive.mask === 'shape' ? 80 : 60;
}

function getRevealOutline(primitive: RevealMaskPrimitive, geometry: RevealMaskGeometry, frame?: FrameSize): [number, number][] {
  const legacy = getLegacyRevealOutline(primitive);
  if (geometry === 'legacy') return legacy;
  const margin = getFeatherMargin(getRevealFeather(primitive), frame);
  if (primitive.mask !== 'shape' || primitive.shape === 'rect') {
    return [[-margin.x, -margin.y], [1 + margin.x, -margin.y], [1 + margin.x, 1 + margin.y], [-margin.x, 1 + margin.y]];
  }
  return fitOutlineToCoverFrame(legacy, margin).map(([x, y]) => [x, y]);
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
    feather: getRevealFeather(primitive),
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
      const mask = buildWipeMask(maskId, primitive.direction, primitive.feather);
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
    keyframes.push(makeMaskPathKeyframe(clipId, maskId, duration, mask.vertices, 'ease-in-out'));
  });
  return { masks, keyframes, transitionRender };
}
