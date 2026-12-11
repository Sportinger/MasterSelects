import type { ComputeEffectDefinition, EffectCategory, EffectParam } from '../types';
import computeShader from './compute.wgsl?raw';
import stablePixelSort16 from '../_shared/stablePixelSort16.wgsl?raw';
import marchingSquaresTopology from '../_shared/marchingSquaresTopology.wgsl?raw';
import { msg } from '../../i18n';

interface ComputeEffectOptions {
  id: string;
  name: string;
  entryPoint: string;
  params?: Record<string, EffectParam>;
  animated?: boolean;
  variant?: number;
  category?: EffectCategory;
  computeMode?: ComputeEffectDefinition['computeMode'];
  colors?: boolean;
}

/** Voronoi's Cell Size in 1080p pixels (voronoiSeedCompute), shared by the effect card and its Voronoi Seeds node. */
export const VORONOI_CELL_SIZE_PARAM: EffectParam = {
  type: 'number', label: msg('Cell Size'), default: 24, min: 4, max: 96, step: 1, unit: ' px', animatable: true, group: msg('Structure'),
};

/** Canonical compute-effect parameter schema shared by catalog definitions and operator metadata. */
export function createComputeEffectParameterSchema(options: Pick<ComputeEffectOptions, 'params' | 'animated' | 'colors'> = {}): Record<string, EffectParam> {
  const rawParams: Record<string, EffectParam> = {
    scale: { type: 'number', label: msg('Cell / Segment Size'), default: 24, min: 4, max: 96, step: 1, animatable: true, group: msg('Structure') },
    amount: { type: 'number', label: msg('Amount'), default: 0.8, min: 0, max: 1, step: 0.01, animatable: true, group: msg('Style') },
    threshold: { type: 'number', label: msg('Threshold'), default: 0.45, min: 0, max: 1, step: 0.01, animatable: true, group: msg('Style') },
    ...(options.animated ? {
      speed: { type: 'number' as const, label: msg('Speed'), default: 0.5, min: 0, max: 4, step: 0.05, animatable: true, group: msg('Motion') },
    } : {}),
    ...(options.colors ? {
      colorA: { type: 'color' as const, label: msg('Line'), default: '#111827', group: msg('Color') },
      colorB: { type: 'color' as const, label: msg('Paper'), default: '#f8fafc', group: msg('Color') },
    } : {}),
    ...options.params,
  };
  return Object.fromEntries(Object.entries(rawParams).map(([name, param]) => [name,
    param.type === 'number' && param.animatable === undefined ? { ...param, animatable: true } : param]));
}

function numberValue(value: unknown, fallback: number): number {
  return typeof value === 'number' && Number.isFinite(value) ? value : fallback;
}

function colorValue(value: unknown, fallback: string): [number, number, number, number] {
  const candidate = typeof value === 'string' && /^#[\da-f]{6}$/i.test(value) ? value : fallback;
  return [
    Number.parseInt(candidate.slice(1, 3), 16) / 255,
    Number.parseInt(candidate.slice(3, 5), 16) / 255,
    Number.parseInt(candidate.slice(5, 7), 16) / 255,
    1,
  ];
}

export function createComputeEffect(options: ComputeEffectOptions): ComputeEffectDefinition {
  const params = createComputeEffectParameterSchema(options);
  return {
    pipelineKind: 'compute',
    id: options.id,
    name: options.name,
    category: options.category ?? 'geometry',
    shader: `${stablePixelSort16}\n${marchingSquaresTopology}\n${computeShader}`,
    entryPoint: options.entryPoint,
    uniformSize: 64,
    workgroupSize: [8, 8],
    computeMode: options.computeMode ?? 'single',
    requiresContinuousRender: options.animated,
    params,
    packUniforms: (params, width, height, timelineTimeSeconds = 0) => {
      const colorA = colorValue(params.colorA, '#111827');
      const colorB = colorValue(params.colorB, '#f8fafc');
      return new Float32Array([
        width,
        height,
        numberValue(params.amount, 0.8),
        numberValue(params.scale, 24),
        numberValue(params.threshold, 0.45),
        Number.isFinite(timelineTimeSeconds) ? timelineTimeSeconds : 0,
        numberValue(params.speed, 0),
        options.variant ?? 0,
        ...colorA,
        ...colorB,
      ]);
    },
  };
}
