// Acuarela - watercolour painting: pigment washes with pooled edges, bleeding, granulation and paper.
// It renders through its node graph (src/services/operators/acuarelaWatercolorGraph.ts). Effects
// saved with the original watery-smoke recipe keep it (acuarelaEffectGraph.ts): this registered
// shader and packUniforms are that legacy recipe's reference and read only its parameters.

import shader from './shader.wgsl?raw';
import type { EffectDefinition, EffectParam, EffectPreset } from '../../types';
import { FEEDBACK_PARAMETERS } from '../../_shared/feedbackParameters';
import { acuarelaParamWarnings } from './warnings';
import { msg } from '../../../i18n';

const LEGACY = 'Only Acuarela effects saved with the original watery-smoke recipe read it; the watercolour recipe ignores it.';
const legacy = (param: EffectParam): EffectParam => ({ ...param, deprecated: LEGACY });
const paint = (label: string, defaultValue: number, min: number, max: number, group: string, step = 0.01): EffectParam =>
  ({ type: 'number', label, default: defaultValue, min, max, step, animatable: true, group, graphOnly: true });

export const ACUARELA_PRESETS: readonly EffectPreset[] = [
  // A careful study: small washes, crisp pooled edges and little paper, so faces and hands stay readable.
  { id: 'fine-study', name: msg('Fine Study'), params: { wash: 2, bleed: 3, edges: 1.8, simplify: 0.25, blooms: 0.2, granulation: 0.4, paper: 0.5, lift: 0.05 } },
  // Big, flat washes in a few tones with hard pooled edges and few stains: a quick, loose sketch.
  { id: 'loose-wash', name: msg('Loose Wash'), params: { wash: 12, bleed: 8, edges: 2, simplify: 1, blooms: 0.4, granulation: 0.8, paper: 0.8 } },
  // Colour runs far across the borders with soft edges, many blooms, and the wet patches drift with the playhead.
  { id: 'wet-in-wet', name: msg('Wet in Wet'), params: { wash: 5, bleed: 30, edges: 0.4, simplify: 0.3, blooms: 2, flow: 0.8, lift: 0.15 } },
  // A thin wash on coarse, strongly grained paper that shows through: a faded page from a sketchbook.
  { id: 'pale-paper', name: msg('Pale Paper'), params: { wash: 4, edges: 1.4, shadows: 1, granulation: 1.3, paper: 1.4, grainSize: 1.8, lift: 0.4 } },
];

export const acuarela: EffectDefinition = {
  id: 'acuarela',
  name: msg('Acuarela'),
  category: 'stylize',

  shader,
  entryPoint: 'acuarelaFragment',
  uniformSize: 48,
  // Graph-owned: frame history comes from the graph (only the legacy recipe has it), and the
  // result depends on the timeline time only, so a paused frame needs no continuous rendering.
  usesFeedback: true,

  params: {
    opacity: {
      type: 'number',
      label: msg('Mix'),
      default: 1,
      min: 0,
      max: 1,
      step: 0.01,
      animatable: true,
    },
    wash: { ...paint(msg('Wash'), 5.5, 0, 12, msg('Paint'), 0.1), unit: 'px' },
    bleed: { ...paint(msg('Bleed'), 8, 0, 30, msg('Paint'), 0.1), unit: 'px' },
    edges: paint('Edges', 1.2, 0, 2, msg('Paint')),
    simplify: paint(msg('Simplify'), 0.5, 0, 1, msg('Paint')),
    blooms: paint(msg('Blooms'), 0.5, 0, 2, msg('Paint')),
    shadows: paint(msg('Shadow Pigment'), 0.5, 0, 1, msg('Paint')),
    granulation: paint(msg('Granulation'), 0.6, 0, 2, 'Paper'),
    paper: paint('Paper', 0.6, 0, 2, 'Paper'),
    // A scale factor of the paper grain (1 = the standard grain), not a pixel size.
    grainSize: { ...paint('Grain Size', 1, 0.25, 4, 'Paper'), unit: '×' },
    lift: paint('Lift', 0.1, 0, 1, 'Paper'),
    flow: paint('Flow', 0, 0, 2, 'Motion'),
    historyLoop: legacy(FEEDBACK_PARAMETERS.historyLoop),
    gain: legacy({ type: 'number', label: msg('Gain'), default: 0.01, min: 0, max: 1, step: 0.001, animatable: true }),
    speed: legacy({ type: 'number', label: msg('Speed'), default: 4, min: 0, max: 40, step: 0.1, animatable: true }),
    detail: legacy({ type: 'number', label: msg('Detail'), default: 4, min: 0, max: 8, step: 0.1, animatable: true }),
    strength: legacy({ type: 'number', label: msg('Strength'), default: 0.32, min: 0, max: 1, step: 0.01, animatable: true }),
    density: legacy({ type: 'number', label: msg('Density'), default: 4, min: 0, max: 100, step: 0.1, animatable: true }),
    gainX: legacy({ type: 'number', label: msg('Gain X'), default: 0.3, min: 0, max: 1, step: 0.01, animatable: true }),
    gainY: legacy({ type: 'number', label: msg('Gain Y'), default: 0.3, min: 0, max: 1, step: 0.01, animatable: true }),
    reset: legacy({ type: 'boolean', label: msg('Reset'), default: false, animatable: false }),
  },

  presets: ACUARELA_PRESETS,
  paramWarnings: acuarelaParamWarnings,

  packUniforms: (params, width, height, timelineTimeSeconds = 0) => {
    return new Float32Array([
      params.opacity as number ?? 1,
      params.gain as number ?? 0.01,
      params.speed as number ?? 4,
      params.detail as number ?? 4,
      params.strength as number ?? 0.32,
      params.density as number ?? 4,
      params.gainX as number ?? 0.3,
      params.gainY as number ?? 0.3,
      width,
      height,
      Number.isFinite(timelineTimeSeconds) ? timelineTimeSeconds : 0,
      0,
    ]);
  },
};
