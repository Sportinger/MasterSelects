import type { Layer } from '../../../types/layers';
import { getEffect, isParticleRenderEffectDefinition } from '../..';
import { canvasPlacement } from '../../../utils/photoCanvasPlacement';
import { apply3, invert3, transformMatrix, type Matrix3, type TransformPoint } from './geometry';

interface CanvasLayer { layer: Layer; effects: Layer['effects'] }

/**
 * Transform effects move a 2D clip over the whole composition: the first one places the clip on the
 * frame (as composite.wgsl would), and the layer itself is then drawn frame-filling. Every Transform
 * turns around the picture's middle, wherever the ones before it put that. A clip that cannot be
 * placed flat (3D, projected, masked) keeps its own frame, and the picture moves inside it.
 */
export function prepareTransformEffects(layer: Layer, effects: Layer['effects'], source: { width: number; height: number },
  frame: { width: number; height: number }, options: { skipEffects: boolean; keepFrame: boolean; canvas: CanvasLayer | null }): (CanvasLayer & { onCanvas: boolean }) | null {
  const list = options.canvas?.effects ?? effects;
  const first = list.findIndex(effect => effect.enabled && effect.type === 'transform');
  if (options.skipEffects || first < 0) return null;
  // Nothing runs after a particle effect (layerEffectStack.ts), so such a Transform cannot place the clip.
  const dropped = list.slice(0, first).some(effect => effect.enabled && isParticleRenderEffectDefinition(getEffect(effect.type)));
  let placement: Matrix3 | null = null;
  if (!options.canvas && !options.keepFrame && !dropped) {
    try { placement = [...canvasPlacement(layer, source.width, source.height, frame.width, frame.height), 0, 0, 1]; } catch { /* tilted or empty: own frame */ }
  }
  const onCanvas = Boolean(options.canvas || placement);
  const aspect = onCanvas || layer.source?.type === 'motion-adjustment' ? frame.width / frame.height : source.width / source.height;
  const toFrame = placement && invert3(placement);
  let center: TransformPoint = toFrame ? apply3(toFrame, { x: 0.5, y: 0.5 }) : { x: 0.5, y: 0.5 };
  let pending = placement;
  const placed = list.map(effect => {
    if (!effect.enabled || effect.type !== 'transform') return effect;
    const params: Record<string, number | boolean | string> = { ...effect.params, frameAspect: aspect, centerX: center.x, centerY: center.y };
    pending?.slice(0, 6).forEach((value, i) => { params[`placement${i}`] = value; });
    pending = null;
    const moved = apply3(transformMatrix(params, aspect, center), center);
    if (Number.isFinite(moved.x) && Number.isFinite(moved.y)) center = moved;
    return { ...effect, params };
  });
  if (!placement) return { layer: options.canvas?.layer ?? layer, effects: placed, onCanvas };
  return { onCanvas, layer: { ...layer, position: { x: 0, y: 0, z: 0 }, anchor: { x: 0, y: 0, z: 0 }, scale: { x: 1, y: 1 }, rotation: { x: 0, y: 0, z: 0 } }, effects: placed };
}
