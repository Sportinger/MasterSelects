import shader from './graphPassThrough.wgsl?raw';
import type { EffectDefinition, EffectParam, EffectPreset } from '../types';
import { clampedValueNotes } from './analogParamWarnings';
import {
  BLOCK_DISSOLVE_DITHER_SIZE_RANGE, BLOCK_DISSOLVE_DOT_COLOR_OPTIONS, BLOCK_DISSOLVE_EDGE_WIDTH_RANGE, BLOCK_DISSOLVE_FILL_OPTIONS, BLOCK_DISSOLVE_PATTERN_OPTIONS, BLOCK_DISSOLVE_PLACEMENT_OPTIONS, BLOCK_DISSOLVE_SLANT_OPTIONS, BLOCK_DISSOLVE_MARK_GRID_RANGE, BLOCK_DISSOLVE_MARK_SIZE_RANGE, BLOCK_DISSOLVE_PAPER_MARK_OPTIONS, BLOCK_DISSOLVE_HOLE_SIZE_RANGE, OBJECT_MASK_OPTIONS,
  BLOCK_DISSOLVE_RATE_RANGE, BLOCK_DISSOLVE_SEED_RANGE, BLOCK_DISSOLVE_SIZE_RANGE,
} from './blockDissolveLimits';
import { msg } from '../../i18n';

/** Runtime-only distances keyframed rates have travelled (EffectParam.integratedAs); never stored. */
const STRUCTURE_TRAVEL = 'structureRateTravel';
const FLICKER_TRAVEL = 'flickerRateTravel';

const params: Record<string, EffectParam> = {
  scale: { type: 'number', label: msg('Block Size'), default: 24, min: 4, max: 120, step: 1, animatable: true, unit: ' px', group: msg('Blocks'),
    renderMin: BLOCK_DISSOLVE_SIZE_RANGE[0], renderMax: BLOCK_DISSOLVE_SIZE_RANGE[1] },
  variation: { type: 'number', label: msg('Variation'), default: 0.6, min: 0, max: 1, step: 0.01, animatable: true, group: msg('Blocks') },
  mask: { type: 'select', label: msg('Object'), default: 'dark', options: OBJECT_MASK_OPTIONS.map(option => ({ ...option })), group: msg('Blocks') },
  threshold: { type: 'number', label: msg('Threshold'), default: 0.75, min: 0, max: 1, step: 0.01, animatable: true, group: msg('Blocks') },
  solid: { type: 'number', label: msg('Solid'), default: 0, min: 0, max: 1, step: 0.01, animatable: true, group: msg('Blocks') },
  holes: { type: 'number', label: msg('Holes'), default: 0.12, min: 0, max: 1, step: 0.01, animatable: true, group: msg('Holes') },
  holePlacement: { type: 'select', label: msg('Placement'), default: 'edges', options: BLOCK_DISSOLVE_PLACEMENT_OPTIONS.map(option => ({ ...option })), group: msg('Holes') },
  holeSize: { type: 'number', label: msg('Hole Size'), default: 3, min: BLOCK_DISSOLVE_HOLE_SIZE_RANGE[0], max: BLOCK_DISSOLVE_HOLE_SIZE_RANGE[1], step: 1, animatable: true, unit: ' blocks', group: msg('Holes') },
  edgeAmount: { type: 'number', label: msg('Edge Amount'), default: 0.35, min: 0, max: 1, step: 0.01, animatable: true, group: msg('Dither') },
  edgeDither: { type: 'number', label: msg('Edge Dither'), default: 0.7, min: 0, max: 1, step: 0.01, animatable: true, group: msg('Dither') },
  dither: { type: 'number', label: msg('Dither'), default: 0, min: 0, max: 1, step: 0.01, animatable: true, group: msg('Dither') },
  slant: { type: 'number', label: msg('Slant'), default: 0.5, min: 0, max: 1, step: 0.01, animatable: true, group: msg('Dither') },
  slantDirection: { type: 'select', label: msg('Slant Direction'), default: 'falling', options: BLOCK_DISSOLVE_SLANT_OPTIONS.map(option => ({ ...option })), group: msg('Dither') },
  edgeWidth: { type: 'number', label: msg('Edge Width'), default: 10, min: BLOCK_DISSOLVE_EDGE_WIDTH_RANGE[0], max: BLOCK_DISSOLVE_EDGE_WIDTH_RANGE[1], step: 1, animatable: true, unit: ' px', group: msg('Dither') },
  ditherSize: { type: 'number', label: msg('Dot Size'), default: 3, min: BLOCK_DISSOLVE_DITHER_SIZE_RANGE[0], max: BLOCK_DISSOLVE_DITHER_SIZE_RANGE[1], step: 1, animatable: true, unit: ' px', group: msg('Dither') },
  displace: { type: 'number', label: msg('Displace'), default: 0.06, min: 0, max: 1, step: 0.01, animatable: true, group: msg('Dither') },
  pattern: { type: 'select', label: msg('Pattern'), default: 'checker', options: BLOCK_DISSOLVE_PATTERN_OPTIONS.map(option => ({ ...option })), group: msg('Dither') },
  dotColor: { type: 'select', label: msg('Dot Colour'), default: 'original', options: BLOCK_DISSOLVE_DOT_COLOR_OPTIONS.map(option => ({ ...option })), group: msg('Dither') },
  colorA: { type: 'color', label: msg('Ink'), default: '#000000', group: msg('Color') },
  colorB: { type: 'color', label: msg('Paper'), default: '#ffffff', group: msg('Color') },
  paperMarks: { type: 'select', label: msg('Paper Marks'), default: 'none', options: BLOCK_DISSOLVE_PAPER_MARK_OPTIONS.map(option => ({ ...option })), group: msg('Color') },
  markGrid: { type: 'number', label: msg('Mark Grid'), default: 36, min: BLOCK_DISSOLVE_MARK_GRID_RANGE[0], max: 200, step: 1, animatable: true, unit: ' px', group: msg('Color') },
  markSize: { type: 'number', label: msg('Mark Size'), default: 3, min: BLOCK_DISSOLVE_MARK_SIZE_RANGE[0], max: BLOCK_DISSOLVE_MARK_SIZE_RANGE[1], step: 1, animatable: true, unit: ' px', group: msg('Color') },
  markColor: { type: 'color', label: msg('Mark Colour'), default: '#ffffff', group: msg('Color') },
  fill: { type: 'select', label: msg('Removed'), default: 'paper', options: BLOCK_DISSOLVE_FILL_OPTIONS.map(option => ({ ...option })), group: msg('Color') },
  structureRate: { type: 'number', label: msg('Structure Rate'), default: 1, min: BLOCK_DISSOLVE_RATE_RANGE[0], max: BLOCK_DISSOLVE_RATE_RANGE[1], step: 0.1, animatable: true,
    unit: ' /s', group: msg('Motion'), integratedAs: STRUCTURE_TRAVEL },
  flickerRate: { type: 'number', label: msg('Flicker Rate'), default: 3, min: BLOCK_DISSOLVE_RATE_RANGE[0], max: BLOCK_DISSOLVE_RATE_RANGE[1], step: 0.1, animatable: true,
    unit: ' /s', group: msg('Motion'), integratedAs: FLICKER_TRAVEL },
  seed: { type: 'number', label: msg('Seed'), default: 0, min: BLOCK_DISSOLVE_SEED_RANGE[0], max: BLOCK_DISSOLVE_SEED_RANGE[1], step: 1, animatable: false, group: msg('Motion') },
  amount: { type: 'number', label: msg('Amount'), default: 1, min: 0, max: 1, step: 0.01, animatable: true, group: msg('Mix') },
};

const ranges = {
  variation: [0, 1], solid: [0, 1], threshold: [0, 1], holes: [0, 1], holeSize: BLOCK_DISSOLVE_HOLE_SIZE_RANGE,
  markGrid: BLOCK_DISSOLVE_MARK_GRID_RANGE, markSize: BLOCK_DISSOLVE_MARK_SIZE_RANGE, edgeAmount: [0, 1], edgeDither: [0, 1], dither: [0, 1], slant: [0, 1], edgeWidth: BLOCK_DISSOLVE_EDGE_WIDTH_RANGE, ditherSize: BLOCK_DISSOLVE_DITHER_SIZE_RANGE, displace: [0, 1], amount: [0, 1], seed: BLOCK_DISSOLVE_SEED_RANGE,
} as const;

/** Presets: only values that differ from the defaults (EffectPreset). */
const presets: readonly EffectPreset[] = [
  { id: 'data-dissolve', name: msg('Data Dissolve'), params: {} },
  // Even blocks, the object itself revealed (no fill), one large hole, dithered edges, slanted diagonal cuts.
  { id: 'diagonal-burst', name: msg('Diagonal Burst'), params: { scale: 39, variation: 0.1, holes: 0.2, holeSize: 2, edgeDither: 0.9, ditherSize: 5, pattern: 'diagonal', slant: 0.7, displace: 0.06, structureRate: 0.7, flickerRate: 2 } },
  // The body flat black, a ring of original blocks at the outline, white crosses on black around it.
  { id: 'cross-grid', name: msg('Cross Grid'), params: { scale: 39, variation: 0.1, solid: 1, holes: 0, edgeAmount: 1, edgeDither: 0, displace: 0, colorB: '#000000', paperMarks: 'crosses', markGrid: 36, markSize: 3, structureRate: 0.7, flickerRate: 2 } },
  { id: 'crumble', name: msg('Crumble'), params: { holes: 0.35, holeSize: 4, edgeDither: 0.9, dither: 0.15, displace: 0.12, flickerRate: 6 } },
  { id: 'big-blocks', name: msg('Big Blocks'), params: { scale: 60, variation: 0.8, holeSize: 2, holes: 0.2, ditherSize: 4, displace: 0.15 } },
];

export const blockDissolve: EffectDefinition = {
  id: 'block-dissolve', name: msg('Block Dissolve'), category: 'analog',
  shader, entryPoint: 'blockDissolveFragment', uniformSize: 0,
  params,
  presets,
  // Blocks, holes and flicker follow the playhead and hold while paused.
  requiresContinuousRender: false,
  timelineAnimated: true,
  // Amount 0 is the input unchanged: the renderer skips the graph while it is keyed off.
  mixParam: 'amount',
  paramWarnings: values => {
    const notes = clampedValueNotes(params, values, ranges);
    for (const key of ['structureRate', 'flickerRate'] as const) {
      const value = values[key];
      if (typeof value === 'number' && value < 0) notes.push(`${params[key].label} ${value} is below 0; the blocks hold still as at 0.`);
    }
    return notes;
  },
  packUniforms: () => null,
};
