// Transform: the Transform tab as an effect, so a clip can carry several (each with its own keyframes,
// MIDI and Live Notes). canvas.ts lets a 2D clip move over the whole composition.

import shader from './shader.wgsl?raw';
import type { EffectDefinition, EffectParam, EffectPreset } from '../../types';
import common from '../uvDistortCommon.wgsl?raw';
import { invert3, multiply3, transformMatrix, transformNumber, type Matrix3 } from './geometry';

const percent = (label: string, group: string, min: number, max: number, value = 0): EffectParam =>
  ({ type: 'number', label, default: value, min, max, step: 0.001, animatable: true, group, displayScale: 100, unit: '%' });
const factor = (label: string): EffectParam =>
  ({ type: 'number', label, default: 1, min: 0, max: 4, step: 0.01, animatable: true, group: 'zoom' });
const angle = (label: string): EffectParam =>
  ({ type: 'number', label, default: 0, min: -180, max: 180, step: 0.1, animatable: true, wraps: true, group: 'rotation', unit: '°' });
const EDGES = [
  { value: 'transparent', label: 'Transparent' },
  { value: 'repeat', label: 'Repeat' },
  { value: 'mirror', label: 'Mirror' },
  { value: 'clamp', label: 'Clamp' },
];

export const TRANSFORM_PRESETS: readonly EffectPreset[] = [
  // A small picture in the top right corner.
  { id: 'corner-picture', name: 'Corner Picture', params: { zoom: 0.35, positionX: 0.3, positionY: -0.3 } },
  // The picture as a wall that runs away to the right.
  { id: 'side-wall', name: 'Side Wall', params: { yaw: 50, zoom: 1.2 } },
  // The picture again and again, every other one mirrored, so no seam shows.
  { id: 'mirror-tiles', name: 'Mirror Tiles', params: { zoom: 0.34, edges: 'mirror' } },
];

export const transform: EffectDefinition = {
  id: 'transform',
  name: 'Transform',
  category: 'distort',
  shader: `${common}\n${shader}`,
  entryPoint: 'transformFragment',
  uniformSize: 80,
  params: {
    positionX: percent('Position X', 'position', -1, 1),
    positionY: percent('Position Y', 'position', -1, 1),
    zoom: factor('Zoom'),
    zoomX: factor('Zoom X'),
    zoomY: factor('Zoom Y'),
    flipX: { type: 'boolean', label: 'Flip Horizontal', default: false, group: 'zoom' },
    flipY: { type: 'boolean', label: 'Flip Vertical', default: false, group: 'zoom' },
    rotation: angle('Rotation'),
    pitch: angle('Pitch'),
    yaw: angle('Yaw'),
    anchorX: percent('Anchor X', 'rotation', -1, 1),
    anchorY: percent('Anchor Y', 'rotation', -1, 1),
    cropLeft: percent('Crop Left', 'crop', 0, 1),
    cropRight: percent('Crop Right', 'crop', 0, 1),
    cropTop: percent('Crop Top', 'crop', 0, 1),
    cropBottom: percent('Crop Bottom', 'crop', 0, 1),
    softness: percent('Softness', 'crop', 0, 0.5),
    opacity: percent('Opacity', 'look', 0, 1, 1),
    edges: { type: 'select', label: 'Frame Edges', default: 'transparent', options: EDGES, group: 'look' },
  },
  presets: TRANSFORM_PRESETS,
  packUniforms(params, width, height) {
    const value = (key: string, fallback: number) => transformNumber(params[key], fallback);
    const aspect = value('frameAspect', Math.max(1, width) / Math.max(1, height));
    const inverse = invert3(transformMatrix(params, aspect, { x: value('centerX', 0.5), y: value('centerY', 0.5) }));
    const placement = [1, 0, 0, 0, 1, 0].map((fallback, i) => value(`placement${i}`, fallback));
    const m = inverse ? multiply3([...placement, 0, 0, 1] as Matrix3, inverse) : [1, 0, 0, 0, 1, 0, 0, 0, 1];
    const unit = (key: string, fallback = 0) => Math.max(0, Math.min(1, value(key, fallback)));
    return new Float32Array([
      m[0], m[1], m[2], unit('cropLeft'),
      m[3], m[4], m[5], unit('cropTop'),
      m[6], m[7], m[8], unit('cropRight'),
      unit('softness'), inverse ? unit('opacity', 1) : 0, Math.max(0, EDGES.findIndex(edge => edge.value === params.edges)), unit('cropBottom'),
      0, 0, 0, 0,
    ]);
  },
};
