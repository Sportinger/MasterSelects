import shader from './graphPassThrough.wgsl?raw';
import type { EffectDefinition, EffectParam, EffectPreset } from '../types';
import { clampedValueNotes } from './analogParamWarnings';
import { OBJECT_MASK_OPTIONS } from './blockDissolveLimits';
import { DATA_HUD_BOX_RANGE, DATA_HUD_LINE_RANGE, DATA_HUD_MARK_RANGE, DATA_HUD_RATE_RANGE, DATA_HUD_SEED_RANGE, DATA_HUD_SIZE_RANGE, DATA_HUD_TEXT_RANGE } from './dataHudLimits';
import { msg } from '../../i18n';

const params: Record<string, EffectParam> = {
  scale: { type: 'number', label: msg('Box Size'), default: 240, min: 40, max: 400, step: 1, animatable: true, unit: ' px', group: msg('Boxes'),
    renderMin: DATA_HUD_SIZE_RANGE[0], renderMax: DATA_HUD_SIZE_RANGE[1] },
  boxes: { type: 'number', label: msg('Boxes'), default: 3, min: DATA_HUD_BOX_RANGE[0], max: DATA_HUD_BOX_RANGE[1], step: 1, animatable: true, group: msg('Boxes') },
  variation: { type: 'number', label: msg('Size Variation'), default: 0.6, min: 0, max: 1, step: 0.01, animatable: true, group: msg('Boxes') },
  gap: { type: 'number', label: msg('Gap'), default: 0.35, min: 0, max: 0.9, step: 0.01, animatable: true, group: msg('Boxes') },
  lineWidth: { type: 'number', label: msg('Line Width'), default: 3, min: DATA_HUD_LINE_RANGE[0], max: DATA_HUD_LINE_RANGE[1], step: 1, animatable: true, unit: ' px', group: msg('Boxes') },
  labels: { type: 'number', label: msg('Labels'), default: 0.7, min: 0, max: 1, step: 0.01, animatable: true, group: msg('Marks') },
  textSize: { type: 'number', label: msg('Text Size'), default: 15, min: DATA_HUD_TEXT_RANGE[0], max: DATA_HUD_TEXT_RANGE[1], step: 1, animatable: true, unit: ' px', group: msg('Marks') },
  dots: { type: 'number', label: msg('Dots'), default: 0.9, min: 0, max: 1, step: 0.01, animatable: true, group: msg('Marks') },
  marks: { type: 'number', label: msg('Small Marks'), default: 3, min: DATA_HUD_MARK_RANGE[0], max: DATA_HUD_MARK_RANGE[1], step: 1, animatable: true, group: msg('Marks') },
  textBlocks: { type: 'number', label: msg('Text Blocks'), default: 2, min: DATA_HUD_BOX_RANGE[0], max: DATA_HUD_BOX_RANGE[1], step: 1, animatable: true, group: msg('Marks') },
  mask: { type: 'select', label: msg('Object'), default: 'dark', options: OBJECT_MASK_OPTIONS.map(option => ({ ...option })), group: msg('Object') },
  threshold: { type: 'number', label: msg('Threshold'), default: 0.75, min: 0, max: 1, step: 0.01, animatable: true, group: msg('Object') },
  colorA: { type: 'color', label: msg('Lines'), default: '#c8e04c', group: msg('Color') },
  colorB: { type: 'color', label: msg('Labels'), default: '#e4e6e0', group: msg('Color') },
  dotColor: { type: 'color', label: msg('Dots'), default: '#3cc8b4', group: msg('Color') },
  markColor: { type: 'color', label: msg('Marks'), default: '#c8e04c', group: msg('Color') },
  rate: { type: 'number', label: msg('Rate'), default: 1.5, min: DATA_HUD_RATE_RANGE[0], max: DATA_HUD_RATE_RANGE[1], step: 0.1, animatable: true, unit: ' /s',
    group: msg('Motion'), integratedAs: 'rateTravel' },
  drift: { type: 'number', label: msg('Glide'), default: 0.3, min: 0, max: 1, step: 0.01, animatable: true, group: msg('Motion') },
  seed: { type: 'number', label: msg('Seed'), default: 0, min: DATA_HUD_SEED_RANGE[0], max: DATA_HUD_SEED_RANGE[1], step: 1, animatable: false, group: msg('Motion') },
  amount: { type: 'number', label: msg('Amount'), default: 1, min: 0, max: 1, step: 0.01, animatable: true, group: msg('Mix') },
};

const ranges = {
  boxes: DATA_HUD_BOX_RANGE, variation: [0, 1], gap: [0, 0.9], lineWidth: DATA_HUD_LINE_RANGE, labels: [0, 1], textSize: DATA_HUD_TEXT_RANGE,
  dots: [0, 1], marks: DATA_HUD_MARK_RANGE, textBlocks: DATA_HUD_BOX_RANGE, drift: [0, 1], threshold: [0, 1], amount: [0, 1], seed: DATA_HUD_SEED_RANGE,
} as const;

/** Presets: only values that differ from the defaults (EffectPreset). */
const presets: readonly EffectPreset[] = [
  { id: 'tracking-data', name: msg('Tracking Data'), params: {} },
  // Lime boxes with open sides, teal centre dots and coordinate labels, jumping at the glitch rate.
  { id: 'lime-overlay', name: msg('Lime Overlay'), params: { scale: 300, gap: 0.4, lineWidth: 2, labels: 0.8 } },
  { id: 'quiet-scan', name: msg('Quiet Scan'), params: { boxes: 1, textBlocks: 1, labels: 0.4, rate: 0.7, gap: 0.2, drift: 0.6 } },
  { id: 'dense-readout', name: msg('Dense Readout'), params: { scale: 200, textBlocks: 3, labels: 1, textSize: 12, rate: 3 } },
];

export const dataHud: EffectDefinition = {
  id: 'data-hud', name: msg('Data HUD'), category: 'analog',
  shader, entryPoint: 'dataHudFragment', uniformSize: 0,
  params,
  presets,
  // The marks follow the playhead and hold while paused.
  requiresContinuousRender: false,
  timelineAnimated: true,
  // Amount 0 is the input unchanged: the renderer skips the graph while it is keyed off.
  mixParam: 'amount',
  paramWarnings: values => {
    const notes = clampedValueNotes(params, values, ranges);
    if (typeof values.rate === 'number' && values.rate < 0) notes.push(`Rate ${values.rate} is below 0; the marks hold still as at 0.`);
    return notes;
  },
  packUniforms: () => null,
};
