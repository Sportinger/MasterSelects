import type { OperatorDefinition, OperatorValue } from '../../../types/operatorGraph';
import { STRAND_CURVES_FORMAT } from './curveFormat';
import { msg } from '../../../i18n';

export const CURVE_WAKE_NUMBERS = [
  ['count', msg('Particles'), 6000, 1, 262144, 1],
  ['opacity', msg('Opacity'), .5, 0, 1, .01],
  ['size', msg('Particle Radius'), .003, .0001, .1, .0001],
  ['pixelSize', msg('Pixel Size (0 = world)'), 0, 0, 4, 1],
  ['intensity', msg('Light Intensity'), 1, 0, 32, .1],
  ['inherit', msg('Motion Inheritance'), .65, 0, 2, .01],
  ['lifetime', msg('Lifetime (s)'), 2, .1, 10, .1],
  ['speed', msg('Drift Speed'), .18, 0, 2, .01],
  ['drag', msg('Drift Damping'), 1.2, .01, 10, .01],
  ['curl', msg('Curl Amount'), .12, 0, 2, .01],
  ['curlRate', msg('Curl Rate'), .8, 0, 5, .01],
  ['vortex', msg('Stroke Vortex Strength'), 0, 0, 3, .01],
  ['vortexRadius', msg('Stroke Vortex Radius'), .16, .005, 2, .005],
  ['vortexDecay', msg('Stroke Vortex Decay'), 1.2, .01, 8, .01],
  ['pulseRate', msg('Pulse Rate (Hz)'), .4, 0, 10, .01],
  ['pulsePhase', msg('Pulse Phase (turns)'), 0, -1000000, 1000000, .01],
  ['waveLag', msg('Wave Delay'), 3.2, 0, 30, .01],
  ['waveFront', msg('Wave Origin'), .8, -10, 10, .01],
  ['waveScale', msg('Wave Length Scale'), 1, .001, 1000, .01],
  ['surfaceRadius', msg('Surface Offset'), .015, 0, 1, .001],
  ['seed', msg('Seed'), 41, 0, 99999, 1],
] as const;
export type CurveWakeSpec = Record<typeof CURVE_WAKE_NUMBERS[number][0], number> & { color: string; time?: number };
export const CURVE_WAKE_OPERATOR: OperatorDefinition = {
  id: 'geometry.curve-wake', version: 1, label: msg('Curve Particle Wake'),
  description: msg('A GPU particle wake emitted from final curve positions with inherited source motion, viscous damping and slow curl advection in world space. Pulses peel small 3D particles off the yarn into damped curly trails along local -Z. Connect Pulse Phase to the same unwrapped phase as the curve wave; Wave Delay/Origin/Length Scale match its longitudinal phase. Stroke Vortex Strength adds sideward rolling eddies at pulse births; Radius sets their size and Decay their fade. Continuous playback retains independent particle positions after birth. Seeking/reversing or a gap over half a second reseeds from the current shape instead of replaying historical geometry. Pixel Size >= 1 draws hard pixel-aligned squares; zero uses world-radius dots. No fluid pressure or collisions. Pulse Rate 0 disables the wake; use opacity to fade it in/out. Place before Strand Render; one wake per strand layer. Bypass removes only the wake.'),
  inputs: [{ id: 'curves', label: msg('Curves'), type: 'curves', required: true, contract: { formats: [STRAND_CURVES_FORMAT] } },
    ...CURVE_WAKE_NUMBERS.map(([id, label]) => ({ id, label, type: 'number' as const }))],
  outputs: [{ id: 'curves', label: msg('Curves'), type: 'curves', contract: { formats: [STRAND_CURVES_FORMAT] } }],
  parameters: [...CURVE_WAKE_NUMBERS.map(([id, label, value, min, max, step]) =>
    ({ id, label, type: 'number' as const, default: value, min, max, step, animatable: true })),
    { id: 'color', label: msg('Color'), type: 'color', default: '#fff0d5', animatable: true }],
  runtime: 'builtin', invalidates: 'appearance', state: 'simulation', addable: true,
  implementation: 'shared', consumers: ['Weave'], bypass: 'passthrough',
};

export function readCurveWake(read: (id: string) => OperatorValue | undefined): CurveWakeSpec {
  const out: Record<string, unknown> = {};
  for (const [id, label, initial, min, max] of CURVE_WAKE_NUMBERS) {
    const value = read(id) ?? initial;
    if (typeof value !== 'number' || !Number.isFinite(value) || value < min || value > max
      || ((id === 'count' || id === 'seed' || id === 'pixelSize') && !Number.isInteger(value)))
      throw new Error(`Curve Particle Wake: ${label} must be ${min}–${max}${id === 'count' || id === 'seed' || id === 'pixelSize' ? ' (integer)' : ''}.`);
    out[id] = value;
  }
  const color = read('color') ?? '#fff0d5';
  if (typeof color !== 'string' || !/^#[\da-f]{6}$/i.test(color)) throw new Error('Curve Particle Wake: use a six-digit color.');
  out.color = color;
  return out as CurveWakeSpec;
}

export function isCurveWake(value: unknown): value is CurveWakeSpec {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
  const record = value as Record<string, unknown>;
  const allowed = new Set<string>(['color', 'time', ...CURVE_WAKE_NUMBERS.map(([id]) => id)]);
  if (Object.keys(record).some(key => !allowed.has(key)) || [...allowed].some(key => key !== 'time' && !['pixelSize', 'intensity', 'inherit', 'vortex', 'vortexRadius', 'vortexDecay'].includes(key) && !(key in record))) return false;
  if (record.time !== undefined && (typeof record.time !== 'number' || !Number.isFinite(record.time))) return false;
  try { readCurveWake(id => record[id] as OperatorValue); return true; } catch { return false; }
}
