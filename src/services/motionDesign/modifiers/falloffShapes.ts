import type { ShapePrimitive } from '../../../types/motionDesign';

/**
 * Shapes a Motion Modifier falloff can measure distance in. The planner computes a box (rectangle) or
 * a radial (ellipse) distance; any other shape has no reference and the falloff fails, which hid every
 * replicator copy without a word (X4). The runtime, the inspector and the AI tool share this rule.
 */
export const FALLOFF_SHAPE_PRIMITIVES = ['rectangle', 'ellipse'] as const satisfies readonly ShapePrimitive[];

export type FalloffShapePrimitive = (typeof FALLOFF_SHAPE_PRIMITIVES)[number];

export function isFalloffShapePrimitive(primitive: unknown): primitive is FalloffShapePrimitive {
  return primitive === 'rectangle' || primitive === 'ellipse';
}

interface FalloffCandidateClip {
  id: string;
  name?: string;
  motion?: { kind?: string; shape?: { primitive?: unknown } | null } | null;
}

/** Why a clip cannot be a falloff shape, or null when it can. */
export function falloffShapeProblem(clip: FalloffCandidateClip | undefined, shapeClipId: string): string | null {
  if (!clip) return `Falloff shape clip ${shapeClipId} is missing. Pick a Rectangle or Ellipse shape clip.`;
  const label = clip.name ? `"${clip.name}"` : clip.id;
  if (clip.motion?.kind !== 'shape' || !clip.motion.shape) return `${label} is not a motion shape. Falloff needs a Rectangle or Ellipse shape clip.`;
  const primitive = clip.motion.shape.primitive;
  if (!isFalloffShapePrimitive(primitive)) {
    return `${label} is a ${String(primitive)} shape. Falloff works with Rectangle and Ellipse shapes only; the copies would disappear.`;
  }
  return null;
}
