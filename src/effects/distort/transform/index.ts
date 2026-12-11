// Transform: the Transform tab as an effect, so a clip can carry several (each with its own keyframes,
// MIDI and Live Notes). canvas.ts lets a 2D clip move over the whole composition.

import shader from './shader.wgsl?raw';
import type { EffectDefinition, EffectParam, EffectPreset } from '../../types';
import common from '../uvDistortCommon.wgsl?raw';
import { invert3, multiply3, transformMatrix, transformNumber, type Matrix3 } from './geometry';
import { msg } from '../../../i18n';

const percent = (label: string, group: string, min: number, max: number, value = 0): EffectParam =>
  ({ type: 'number', label, default: value, min, max, step: 0.001, animatable: true, group, displayScale: 100, unit: '%' });
const factor = (label: string): EffectParam =>
  ({ type: 'number', label, default: 1, min: 0, max: 4, step: 0.01, animatable: true, group: msg('zoom') });
const angle = (label: string): EffectParam =>
  ({ type: 'number', label, default: 0, min: -180, max: 180, step: 0.1, animatable: true, wraps: true, group: msg('rotation'), unit: '°' });
const EDGES = [
  { value: 'transparent', label: msg('Transparent') },
  { value: 'repeat', label: msg('Repeat') },
  { value: 'mirror', label: msg('Mirror') },
  { value: 'clamp', label: msg('Clamp') },
];

export const TRANSFORM_PRESETS: readonly EffectPreset[] = [
  // A small picture in the top right corner.
  { id: 'corner-picture', name: msg('Corner Picture'), params: { zoom: 0.35, positionX: 0.3, positionY: -0.3 } },
  // The picture as a wall that runs away to the right.
  { id: 'side-wall', name: msg('Side Wall'), params: { yaw: 50, zoom: 1.2 } },
  // The picture again and again, every other one mirrored, so no seam shows.
  { id: 'mirror-tiles', name: msg('Mirror Tiles'), params: { zoom: 0.34, edges: 'mirror' } },
];

export const transform: EffectDefinition = {
  id: 'transform',
  name: msg('Transform'),
  category: 'distort',
  shader: `${common}\n${shader}`,
  entryPoint: 'transformFragment',
  uniformSize: 80,
  params: {
    positionX: percent('Position X', 'position', -1, 1),
    positionY: percent('Position Y', 'position', -1, 1),
    zoom: factor('Zoom'),
    zoomX: factor(msg('Zoom X')),
    zoomY: factor(msg('Zoom Y')),
    flipX: { type: 'boolean', label: msg('Flip Horizontal'), default: false, group: msg('zoom') },
    flipY: { type: 'boolean', label: msg('Flip Vertical'), default: false, group: msg('zoom') },
    rotation: angle('Rotation'),
    pitch: angle('Pitch'),
    yaw: angle('Yaw'),
    anchorX: percent(msg('Anchor X'), 'rotation', -1, 1),
    anchorY: percent(msg('Anchor Y'), 'rotation', -1, 1),
    cropLeft: percent(msg('Crop Left'), msg('crop'), 0, 1),
    cropRight: percent(msg('Crop Right'), msg('crop'), 0, 1),
    cropTop: percent(msg('Crop Top'), msg('crop'), 0, 1),
    cropBottom: percent(msg('Crop Bottom'), msg('crop'), 0, 1),
    softness: percent('Softness', msg('crop'), 0, 0.5),
    opacity: percent('Opacity', 'look', 0, 1, 1),
    edges: { type: 'select', label: msg('Frame Edges'), default: 'transparent', options: EDGES, group: msg('look') },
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
