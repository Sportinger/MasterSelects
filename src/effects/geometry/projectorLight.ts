// Projector: the clip's picture becomes the light of a real projector in a 3D scene. It lights every model
// clip that carries baked light paths (glTF extension MASTERSELECTS_projection, engine/native3d/projector).
// The scene draws it (ProjectorLightPass); the image stage is an identity and the effect stack skips it.
import type { EffectDefinition, EffectParam } from '../types';
import { finiteEffectNumber } from '../_shared/effectNumberParam';
import { msg } from '../../i18n';

const number = (label: string, value: number, min: number, max: number, step: number, group: string, extra: Partial<EffectParam> = {}): EffectParam => ({
  type: 'number', label, default: value, min, max, step, animatable: true, renderMin: min, renderMax: max, group, ...extra,
});
const PERCENT = { displayScale: 100, unit: '%' } as const;

export const PROJECTOR_FITS = ['cover', 'contain', 'stretch'] as const;

export const PROJECTOR_LIGHT_PARAMS = {
  lumens: number('Brightness', 12000, 0, 60000, 100, 'Projector', { unit: ' lm' }),
  gauze: number('Gauze', 0.15, 0, 1, 0.01, 'Projector', PERCENT),
  roomLight: number(msg('Room light'), 0, 0, 2, 0.01, 'Projector', PERCENT),
  fit: { type: 'select', label: msg('Fit'), default: 'cover', group: msg('Picture'), options: [
    { value: 'cover', label: msg('Fill') }, { value: 'contain', label: msg('Fit inside') }, { value: 'stretch', label: msg('Stretch') }] },
  size: number('Size', 1, 0.1, 4, 0.01, 'Picture', PERCENT),
  offsetX: number(msg('Move X'), 0, -1, 1, 0.005, 'Picture', PERCENT),
  offsetY: number(msg('Move Y'), 0, -1, 1, 0.005, 'Picture', PERCENT),
  exposure: number('Exposure', -2.2, -10, 6, 0.1, 'Camera', { unit: ' EV' }),
  contrast: number('Contrast', 1.3, 0.6, 2, 0.01, 'Camera'),
} satisfies Record<string, EffectParam>;

export interface ProjectorLightPlan {
  lumens: number; gauze: number; roomLight: number; fit: number; size: number; offsetX: number; offsetY: number; exposure: number; contrast: number;
}

/** The projector settings of an effect instance, every value finite and inside its range. */
export function resolveProjectorLight(params: Record<string, unknown>): ProjectorLightPlan {
  const read = (key: Exclude<keyof typeof PROJECTOR_LIGHT_PARAMS, 'fit'>) => {
    const definition: EffectParam = PROJECTOR_LIGHT_PARAMS[key];
    const value = finiteEffectNumber(params[key] as number, definition.default as number);
    return Math.min(definition.renderMax ?? Infinity, Math.max(definition.renderMin ?? -Infinity, value));
  };
  return {
    lumens: read('lumens'), gauze: read('gauze'), roomLight: read('roomLight'), fit: Math.max(0, PROJECTOR_FITS.indexOf(params.fit as typeof PROJECTOR_FITS[number])),
    size: read('size'), offsetX: read('offsetX'), offsetY: read('offsetY'), exposure: read('exposure'), contrast: read('contrast'),
  };
}

export const projectorLight: EffectDefinition = {
  id: 'projector-light', name: msg('Projector'), category: 'geometry', params: PROJECTOR_LIGHT_PARAMS,
  shader: `@group(0) @binding(1) var image: texture_2d<f32>;
@group(0) @binding(0) var imageSampler: sampler;
@fragment fn projectorLightFragment(input: VertexOutput) -> @location(0) vec4f { return textureSample(image, imageSampler, input.uv); }`,
  entryPoint: 'projectorLightFragment', uniformSize: 0, packUniforms: () => null,
};
