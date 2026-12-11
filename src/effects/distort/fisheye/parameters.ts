import type { EffectParam } from '../../types';
import { msg } from '../../../i18n';

/** Canonical UI-unit schema. Angular values intentionally remain degrees. Labels fit the card's label column. */
export const FISHEYE_PARAMS = {
  projection: { type: 'select', label: msg('Projection'), default: 'equidistant', options: [
    { value: 'equidistant', label: msg('Equidistant') }, { value: 'equisolid', label: msg('Equisolid Angle') },
    { value: 'stereographic', label: msg('Stereographic') }, { value: 'orthographic', label: msg('Orthographic') },
  ], group: msg('lens') },
  strength: { type: 'number', label: msg('Strength'), default: 1, min: -1, max: 1, step: .01, animatable: true, group: msg('lens') },
  fieldOfView: { type: 'number', label: msg('Field of View'), default: 140, min: 20, max: 175, step: 1, unit: '°', animatable: true, group: msg('lens') },
  curveBias: { type: 'number', label: msg('Curve Bias'), default: 0, min: -1, max: 1, step: .01, animatable: true, group: msg('lens') },
  radius: { type: 'number', label: msg('Lens Radius'), default: 2.1, min: .1, max: 3, step: .01, animatable: true, group: msg('framing') },
  zoom: { type: 'number', label: msg('Zoom'), default: 1, min: .25, max: 4, step: .01, animatable: true, group: msg('framing') },
  centerX: { type: 'number', label: msg('Center X'), default: .5, min: 0, max: 1, step: .01, animatable: true, group: msg('framing') },
  centerY: { type: 'number', label: msg('Center Y'), default: .5, min: 0, max: 1, step: .01, animatable: true, group: msg('framing') },
  squeeze: { type: 'number', label: msg('Squeeze'), default: 1, min: .25, max: 4, step: .01, animatable: true, group: msg('framing') },
  rotation: { type: 'number', label: msg('Lens Rotation'), default: 0, min: -180, max: 180, step: .1, unit: '°', animatable: true, group: msg('framing') },
  preserveAspect: { type: 'boolean', label: msg('Round Lens'), default: true, group: msg('framing') },
  outside: { type: 'select', label: msg('Outside Lens'), default: 'original', options: [
    { value: 'original', label: msg('Original Image') }, { value: 'transparent', label: msg('Transparent') },
  ], group: msg('edges') },
  feather: { type: 'number', label: msg('Lens Feather'), default: .05, min: 0, max: .5, step: .005, animatable: true, group: msg('edges') },
  edgeMode: { type: 'select', label: msg('Frame Edges'), default: 'transparent', options: [
    { value: 'transparent', label: msg('Transparent') }, { value: 'clamp', label: msg('Clamp') },
    { value: 'mirror', label: msg('Mirror') }, { value: 'repeat', label: msg('Repeat') },
  ], group: msg('edges') },
  edgeFeather: { type: 'number', label: msg('Edge Feather'), default: .005, min: 0, max: .1, step: .001, animatable: true, group: msg('edges') },
  chromaticAberration: { type: 'number', label: msg('Color Fringe'), default: 0, min: 0, max: .05, step: .0005, animatable: true, group: msg('optics') },
  vignette: { type: 'number', label: msg('Lens Vignette'), default: 0, min: 0, max: 1, step: .01, animatable: true, group: msg('optics') },
  vignetteSoftness: { type: 'number', label: msg('Softness'), default: .25, min: .01, max: 1, step: .01, animatable: true, group: msg('optics') },
  samples: { type: 'number', label: msg('Edge Sampling'), default: 4, min: 1, max: 8, step: 1, animatable: false, quality: true },
} satisfies Record<string, EffectParam>;
