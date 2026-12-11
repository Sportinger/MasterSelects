import shader from './graphPassThrough.wgsl?raw';
import type { EffectDefinition, EffectParam, EffectPreset } from '../types';
import { clampedValueNotes } from './analogParamWarnings';
import { BLOCK_SILHOUETTE_AREA_OPTIONS, BLOCK_SILHOUETTE_GRID_RANGE, BLOCK_SILHOUETTE_MARK_OPTIONS, BLOCK_SILHOUETTE_MARK_RANGE, BLOCK_SILHOUETTE_MEASURE_OPTIONS, BLOCK_SILHOUETTE_SIZE_RANGE } from './blockSilhouetteLimits';
import { msg } from '../../i18n';

const params: Record<string, EffectParam> = {
  scale: { type: 'number', label: msg('Block Size'), default: 26, min: 4, max: 120, step: 1, animatable: true, unit: ' px', group: msg('Silhouette'),
    renderMin: BLOCK_SILHOUETTE_SIZE_RANGE[0], renderMax: BLOCK_SILHOUETTE_SIZE_RANGE[1] },
  measure: { type: 'select', label: msg('Measure'), default: 'brightness', options: BLOCK_SILHOUETTE_MEASURE_OPTIONS.map(option => ({ ...option })), group: msg('Silhouette') },
  threshold: { type: 'number', label: msg('Threshold'), default: 0.2, min: 0, max: 1, step: 0.01, animatable: true, group: msg('Silhouette') },
  invert: { type: 'number', label: msg('Invert'), default: 0, min: 0, max: 1, step: 1, animatable: true, group: msg('Silhouette') },
  marks: { type: 'select', label: msg('Marks'), default: 'dots', options: BLOCK_SILHOUETTE_MARK_OPTIONS.map(option => ({ ...option })), group: msg('Marks') },
  gridSize: { type: 'number', label: msg('Grid Size'), default: 36, min: BLOCK_SILHOUETTE_GRID_RANGE[0], max: 200, step: 1, animatable: true, unit: ' px', group: msg('Marks') },
  markSize: { type: 'number', label: msg('Mark Size'), default: 4, min: BLOCK_SILHOUETTE_MARK_RANGE[0], max: BLOCK_SILHOUETTE_MARK_RANGE[1], step: 1, animatable: true, unit: ' px', group: msg('Marks') },
  markArea: { type: 'select', label: msg('Mark Area'), default: 'edges', options: BLOCK_SILHOUETTE_AREA_OPTIONS.map(option => ({ ...option })), group: msg('Marks') },
  markAmount: { type: 'number', label: msg('Mark Amount'), default: 0.5, min: 0, max: 1, step: 0.01, animatable: true, group: msg('Marks') },
  markOpacity: { type: 'number', label: msg('Mark Opacity'), default: 1, min: 0, max: 1, step: 0.01, animatable: true, group: msg('Marks') },
  colorA: { type: 'color', label: msg('Ink'), default: '#000000', group: msg('Color') },
  colorB: { type: 'color', label: msg('Paper'), default: '#eeff0d', group: msg('Color') },
  seed: { type: 'number', label: msg('Seed'), default: 0, min: 0, max: 9999, step: 1, animatable: false, group: msg('Mix') },
  amount: { type: 'number', label: msg('Amount'), default: 1, min: 0, max: 1, step: 0.01, animatable: true, group: msg('Mix') },
};

const ranges = {
  threshold: [0, 1], invert: [0, 1], gridSize: BLOCK_SILHOUETTE_GRID_RANGE, markSize: BLOCK_SILHOUETTE_MARK_RANGE, markAmount: [0, 1], markOpacity: [0, 1], amount: [0, 1], seed: [0, 9999],
} as const;

/** Presets: only values that differ from the defaults (EffectPreset). */
const presets: readonly EffectPreset[] = [
  // Black object on neon yellow, sparse dots.
  { id: 'neon-yellow', name: msg('Neon Yellow'), params: {} },
  // Frames 84-91: the same silhouette white on black, with a faint cross grid.
  { id: 'white-on-black', name: msg('White on Black'), params: { colorA: '#f4f4f6', colorB: '#000000', marks: 'crosses', markArea: 'ink', markSize: 3, markAmount: 0.9, markOpacity: 0.15 } },
  { id: 'big-pixels', name: msg('Big Pixels'), params: { scale: 60, marks: 'none' } },
  { id: 'blueprint', name: msg('Blueprint'), params: { colorA: '#ffffff', colorB: '#1d3fbf', invert: 1, marks: 'crosses', markArea: 'everywhere', gridSize: 48, markAmount: 1, markOpacity: 0.6 } },
];

export const blockSilhouette: EffectDefinition = {
  id: 'block-silhouette', name: msg('Block Silhouette'), category: 'analog',
  shader, entryPoint: 'blockSilhouetteFragment', uniformSize: 0,
  params,
  presets,
  // Amount 0 is the input unchanged: the renderer skips the graph while it is keyed off.
  mixParam: 'amount',
  paramWarnings: values => clampedValueNotes(params, values, ranges),
  packUniforms: () => null,
};
