// 3D Morph: bends, spikes and shatters the mesh of a 3D clip (primitive, 3D text, imported model).
// The scene's mesh pass draws it (engine/native3d/passes/meshPass/morph*.ts, MeshMorph.wgsl); the image
// stage is an identity and the effect stack skips it. Every number can follow MIDI and Live Notes.
import type { EffectDefinition, EffectParam, EffectPreset } from '../types';
import { finiteEffectNumber } from '../_shared/effectNumberParam';
import { msg } from '../../i18n';

type Params = Record<string, number | boolean | string>;

const number = (label: string, value: number, min: number, max: number, step: number, group: string | undefined,
  extra: Partial<EffectParam> = {}): EffectParam => ({
  type: 'number', label, default: value, min, max, step, animatable: true, renderMin: min, renderMax: max, ...(group ? { group } : {}), ...extra,
});
const PERCENT = { displayScale: 100, unit: '%' } as const;

/** Runtime-only distances keyframed rates have travelled (EffectParam.integratedAs); never stored. */
const FLOW_TRAVEL = 'noiseSpeedTravel';
const RIPPLE_TRAVEL = 'rippleSpeedTravel';
const SPIN_TRAVEL = 'spinTravel';

export const MESH_MORPH_TARGETS = ['sphere', 'cube', 'diamond', 'star'] as const;

export const MESH_MORPH_PARAMS = {
  amount: number('Amount', 1, 0, 1, 0.01, undefined, PERCENT),
  target: { type: 'select', label: msg('Target Shape'), default: 'sphere', group: msg('Shape'), options: [
    { value: 'sphere', label: msg('Sphere') }, { value: 'cube', label: msg('Cube') }, { value: 'diamond', label: msg('Diamond') }, { value: 'star', label: msg('Star') }] },
  shape: number(msg('Morph to Target'), 0, 0, 1, 0.01, 'Shape', PERCENT),
  punch: number('Punch', 0, 0, 1, 0.01, 'Shape', PERCENT),
  stretch: number('Stretch', 0, -0.8, 2, 0.01, 'Shape', PERCENT),
  twist: number('Twist', 0, -360, 360, 1, 'Shape', { unit: '°' }),
  noise: number(msg('Blob'), 0.25, 0, 1, 0.01, 'Surface', PERCENT),
  noiseSize: number(msg('Blob Detail'), 1.5, 0.3, 6, 0.05, 'Surface'),
  spikes: number(msg('Spikes'), 0, 0, 1, 0.01, 'Surface', PERCENT),
  spikeDensity: number(msg('Spike Density'), 3, 1, 8, 0.1, 'Surface'),
  ripple: number(msg('Ripple'), 0, 0, 1, 0.01, 'Surface', PERCENT),
  rippleCount: number(msg('Ripple Count'), 4, 0.5, 20, 0.1, 'Surface'),
  ripplePhase: number(msg('Ripple Phase'), 0, 0, 360, 1, 'Surface', { unit: '°', wraps: true, renderMin: undefined, renderMax: undefined }),
  shatter: number(msg('Shatter'), 0, 0, 1, 0.01, msg('Break'), PERCENT),
  pieces: number(msg('Pieces'), 40, 4, 200, 1, msg('Break'), { animatable: false }),
  color: number('Color', 0, 0, 1, 0.01, 'Look', PERCENT),
  baseColor: { type: 'color', label: msg('Base Color'), default: '#20264f', group: msg('Look') },
  peakColor: { type: 'color', label: msg('Peak Color'), default: '#ff6a3d', group: msg('Look') },
  glow: number('Glow', 0, 0, 4, 0.01, 'Look', PERCENT),
  edgeLight: number(msg('Edge Light'), 0, 0, 2, 0.01, 'Look', PERCENT),
  wire: number('Wire', 0, 0, 1, 0.01, 'Look', PERCENT),
  facets: number('Facets', 0, 0, 1, 0.01, 'Look', PERCENT),
  noiseSpeed: number(msg('Blob Speed'), 0.3, -3, 3, 0.01, 'Motion', { integratedAs: FLOW_TRAVEL }),
  rippleSpeed: number(msg('Ripple Speed'), 0.5, -4, 4, 0.01, 'Motion', { integratedAs: RIPPLE_TRAVEL }),
  spin: number('Spin', 0, -360, 360, 1, 'Motion', { unit: '°/s', integratedAs: SPIN_TRAVEL }),
  detail: number(msg('Mesh Detail'), 3, 1, 5, 1, undefined, { animatable: false, quality: true }),
} satisfies Record<string, EffectParam>;

export const MESH_MORPH_PRESETS: readonly EffectPreset[] = [
  { id: 'liquid', name: msg('Liquid'), params: { shape: 0.8, noise: 0.45, noiseSize: 1.2, noiseSpeed: 0.4, color: 1, baseColor: '#101a4a', peakColor: '#39d0ff', glow: 0.5, edgeLight: 0.8, spin: 12 } },
  { id: 'spike-ball', name: msg('Spike Ball'), params: { shape: 1, noise: 0.08, spikes: 0.55, spikeDensity: 3.5, color: 1, baseColor: '#15151c', peakColor: '#ff3d2e', glow: 1, edgeLight: 0.6, spin: 18 } },
  { id: 'sound-rings', name: msg('Sound Rings'), params: { shape: 1, noise: 0, ripple: 0.4, rippleCount: 7, rippleSpeed: 0.6, color: 1, baseColor: '#2a0f45', peakColor: '#ffb02e', glow: 0.7, edgeLight: 0.5 } },
  { id: 'wire-pulse', name: msg('Wire Pulse'), params: { noise: 0.3, noiseSize: 2, color: 1, baseColor: '#05070d', peakColor: '#4dffb8', glow: 0.25, wire: 0.9, edgeLight: 0.3, spin: 15, detail: 1 } },
  { id: 'shattered', name: msg('Shattered'), params: { noise: 0.1, shatter: 0.35, pieces: 60, facets: 1, color: 1, baseColor: '#8b93a8', peakColor: '#ffffff', glow: 0.15, edgeLight: 0.6, spin: 10 } },
];

/** What the mesh pass needs to draw one morphed layer. */
export interface MeshMorphPlan {
  detail: number;
  pieces: number;
  target: number;
  shape: number; punch: number; stretch: number; twist: number;
  noise: number; noiseSize: number; noiseOffset: number;
  spikes: number; spikeDensity: number;
  ripple: number; rippleCount: number; ripplePhase: number;
  shatter: number; spin: number;
  color: number; baseColor: readonly [number, number, number]; peakColor: readonly [number, number, number];
  glow: number; edgeLight: number; wire: number; facets: number;
}

function hexColor(value: unknown, fallback: string): [number, number, number] {
  const hex = typeof value === 'string' && /^#[0-9a-f]{6}/i.test(value) ? value : fallback;
  return [1, 3, 5].map(index => parseInt(hex.slice(index, index + 2), 16) / 255) as [number, number, number];
}

/** The morph of an effect instance at a timeline time, every value finite and inside its range. */
export function resolveMeshMorph(params: Params, timelineTimeSeconds = 0): MeshMorphPlan {
  const time = Number.isFinite(timelineTimeSeconds) ? timelineTimeSeconds : 0;
  const read = (key: keyof typeof MESH_MORPH_PARAMS) => {
    const definition: EffectParam = MESH_MORPH_PARAMS[key];
    const value = finiteEffectNumber(params[key], definition.default as number);
    return Math.min(definition.renderMax ?? Infinity, Math.max(definition.renderMin ?? -Infinity, value));
  };
  // A keyframed rate arrives with the distance it has travelled.
  const travel = (key: 'noiseSpeed' | 'rippleSpeed' | 'spin', travelled: string) => finiteEffectNumber(params[travelled], read(key) * time);
  const amount = read('amount');
  const turns = travel('rippleSpeed', RIPPLE_TRAVEL) + read('ripplePhase') / 360;
  return {
    detail: Math.round(read('detail')), pieces: Math.round(read('pieces')),
    target: Math.max(0, MESH_MORPH_TARGETS.indexOf(params.target as typeof MESH_MORPH_TARGETS[number])),
    shape: read('shape') * amount, punch: read('punch') * amount, stretch: read('stretch') * amount,
    twist: read('twist') * amount * Math.PI / 180,
    noise: read('noise') * amount, noiseSize: read('noiseSize'), noiseOffset: travel('noiseSpeed', FLOW_TRAVEL) % 4096,
    spikes: read('spikes') * amount, spikeDensity: read('spikeDensity'),
    ripple: read('ripple') * amount, rippleCount: read('rippleCount'), ripplePhase: (turns - Math.floor(turns)) * Math.PI * 2,
    shatter: read('shatter') * amount, spin: (travel('spin', SPIN_TRAVEL) % 360) * Math.PI / 180,
    color: read('color'),
    baseColor: hexColor(params.baseColor, MESH_MORPH_PARAMS.baseColor.default as string),
    peakColor: hexColor(params.peakColor, MESH_MORPH_PARAMS.peakColor.default as string),
    glow: read('glow'), edgeLight: read('edgeLight'), wire: read('wire'), facets: read('facets'),
  };
}

export const meshMorph: EffectDefinition = {
  id: 'mesh-morph', name: msg('3D Morph'), category: 'geometry', params: MESH_MORPH_PARAMS,
  shader: `@group(0) @binding(1) var image: texture_2d<f32>;
@group(0) @binding(0) var imageSampler: sampler;
@fragment fn meshMorphFragment(input: VertexOutput) -> @location(0) vec4f { return textureSample(image, imageSampler, input.uv); }`,
  entryPoint: 'meshMorphFragment', uniformSize: 0, packUniforms: () => null,
  presets: MESH_MORPH_PRESETS,
  // Speeds × timeline time: playback, scrubbing and export agree, a paused frame holds still.
  timelineAnimated: true,
};
