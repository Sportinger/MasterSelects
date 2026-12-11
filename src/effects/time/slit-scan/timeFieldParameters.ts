import type { EffectParam } from '../../types';
import { msg } from '../../../i18n';

const number = (label: string, value: number, min: number, max: number, step: number, group: string): EffectParam =>
  ({ type: 'number', label, default: value, min, max, step, group, animatable: true });

/** Choice order is persisted through the image graph's numeric choice nodes. Append only. */
export const timeFieldChannelOptions = [
  { value: 'red', label: msg('Red') }, { value: 'green', label: msg('Green') }, { value: 'blue', label: msg('Blue') },
  { value: 'hue', label: msg('Hue') }, { value: 'saturation', label: msg('Saturation') }, { value: 'value', label: msg('Value') },
];

export const slitScanTimeFieldParams: Record<string, EffectParam> = {
  rgbTimeMode: { type: 'select', label: msg('Channel times'), default: 'linked', group: msg('RGB time'), options: [
    { value: 'linked', label: msg('Linked') }, { value: 'separate', label: msg('Separate RGB (no smoothing)') },
  ] },
  rgbRedOffset: number(msg('Red offset (s)'), 0, -60, 60, .01, 'RGB time'),
  rgbGreenOffset: number(msg('Green offset (s)'), 0, -60, 60, .01, 'RGB time'),
  rgbBlueOffset: number(msg('Blue offset (s)'), 0, -60, 60, .01, 'RGB time'),
  rgbTimePreview: { type: 'select', label: msg('Time map channel'), default: 'base', group: msg('RGB time'), options: [
    { value: 'base', label: msg('Base / alpha') }, { value: 'red', label: msg('Red') }, { value: 'green', label: msg('Green') }, { value: 'blue', label: msg('Blue') },
  ] },
  mapSource: { type: 'select', label: msg('Field source'), default: 'external', group: msg('Time map'), options: [
    { value: 'external', label: msg('External image / video') }, { value: 'input', label: msg('Effect input') },
    { value: 'noise', label: msg('Noise') }, { value: 'mask', label: msg('Clip mask') }, { value: 'motion', label: msg('Source motion') },
    { value: 'edges', label: msg('Edge strength (Sobel)') },
    { value: 'shape', label: msg('Shape target (tracked 2D motion)') },
  ] },
  shapeTrackId: { type: 'text', label: msg('Shape tracking'), default: '', hidden: true },
  shapeAnchorX: number(msg('Anchor X'), .5, 0, 1, .01, msg('Shape target')),
  shapeAnchorY: number(msg('Anchor Y'), .5, 0, 1, .01, msg('Shape target')),
  shapeStretch: number(msg('Target stretch (×)'), 1, .1, 8, .01, msg('Shape target')),
  shapeCoherence: number(msg('Time coherence'), .25, 0, 1, .01, msg('Shape target')),
  mapMotionMode: { type: 'select', label: msg('Motion value'), default: 'magnitude', group: msg('Motion field'), options: [
    { value: 'magnitude', label: msg('Magnitude') }, { value: 'direction', label: msg('Directed velocity') },
  ] },
  mapMotionAngle: number(msg('Direction (degrees)'), 0, -180, 180, 1, 'Motion field'),
  mapMotionMin: number(msg('Minimum (UV/s)'), 0, -10, 10, .01, 'Motion field'),
  mapMotionMax: number(msg('Maximum (UV/s)'), .25, -10, 10, .01, 'Motion field'),
  mapMotionConfidence: number(msg('Confidence threshold'), .1, 0, 1, .01, 'Motion field'),
  mapMaskId: { type: 'text', label: msg('Time field mask'), default: '', group: msg('Resources') },
  mapAlignment: { type: 'select', label: msg('Map alignment'), default: 'timeline', group: msg('Time map'), options: [
    { value: 'timeline', label: msg('Timeline (free)') }, { value: 'source', label: msg('Depth source') },
  ] },
  mapMin: number(msg('Input minimum'), 0, 0, 1, .01, 'Field shaping'),
  mapMax: number(msg('Input maximum'), 1, 0, 1, .01, 'Field shaping'),
  mapGamma: number('Gamma', 1, .01, 10, .01, 'Field shaping'),
  mapHueMode: { type: 'select', label: msg('Hue mapping'), default: 'wave', group: msg('Field shaping'), options: [
    { value: 'wave', label: msg('Periodic wave') }, { value: 'ramp', label: msg('Direct ramp (seam)') },
  ] },
  mapHuePhase: number(msg('Hue phase'), 0, 0, 1, .01, 'Field shaping'),
  mapNoiseScale: number(msg('Noise scale'), 4, .1, 100, .1, 'Field noise'),
  mapNoiseSeed: number(msg('Noise seed'), 0, 0, 1000, 1, 'Field noise'),
  mapNoiseDriftX: number(msg('Drift X (UV/s)'), .02, -1, 1, .001, 'Field noise'),
  mapNoiseDriftY: number(msg('Drift Y (UV/s)'), .01, -1, 1, .001, 'Field noise'),
  mapNoiseMode: { type: 'select', label: msg('Noise type'), default: 'smooth', group: msg('Field noise'), options: [
    { value: 'smooth', label: msg('Smooth') }, { value: 'cells', label: msg('Hard cells') },
  ] },
  mapNoiseAmount: number(msg('Noise strength'), 0, 0, 1, .01, 'Field combination'),
  mapCombine: { type: 'select', label: msg('Combine noise'), default: 'mix', group: msg('Field combination'), options: [
    { value: 'mix', label: msg('Mix') }, { value: 'add', label: msg('Add (centered)') }, { value: 'multiply', label: msg('Multiply') },
    { value: 'min', label: msg('Minimum') }, { value: 'max', label: msg('Maximum') },
  ] },
};

export const slitScanTimeFieldPresets: ReadonlyArray<{ value: string; label: string; params: Record<string, number | string> }> = [
  { value: 'color', label: msg('Color Time'), params: { mapSource: 'input', mapChannel: 'luminance' } },
  { value: 'hue', label: msg('Hue Waves'), params: { mapSource: 'input', mapChannel: 'hue', mapHueMode: 'wave' } },
  { value: 'fog', label: msg('Time Fog'), params: { mapSource: 'noise', mapNoiseMode: 'smooth' } },
  { value: 'shards', label: msg('Time Shards'), params: { mapSource: 'noise', mapNoiseMode: 'cells' } },
  { value: 'mask', label: msg('Mask Time'), params: { mapSource: 'mask' } },
];

export function slitScanTimeFieldPreset(value: string): Record<string, number | string> | undefined {
  const preset = slitScanTimeFieldPresets.find(item => item.value === value);
  return preset && { mapAmount: 1, mapNoiseAmount: 0, mapMin: 0, mapMax: 1, mapGamma: 1,
    mapInvert: 'off', mapHuePhase: 0, mapNoiseScale: 4, mapNoiseSeed: 0, mapNoiseDriftX: .02, mapNoiseDriftY: .01,
    ...preset.params };
}
