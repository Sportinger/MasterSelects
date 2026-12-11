import type { EffectParam } from '../../types';
import { msg } from '../../../i18n';

const number = (label: string, fallback: number, min: number, max: number, group: string, step = 0.01,
  animatable = true): EffectParam => ({ type: 'number', label, default: fallback, min, max, step, animatable, group });
const select = (label: string, fallback: string, group: string, options: { value: string; label: string }[]): EffectParam =>
  ({ type: 'select', label, default: fallback, group, options });

/** Single parameter source shared by the legacy compute effect and its editable operator graph. */
export const ANALOG_SIGNAL_LAB_PARAMS = {
  amount: number('Mix', 1, 0, 1, msg('Signal')),
  palAmount: number(msg('PAL Stage'), 1, 0, 1, msg('PAL Encode / Decode')),
  lumaBandwidth: number(msg('Luma Bandwidth'), 0.72, 0, 1, msg('PAL Encode / Decode')),
  chromaBandwidth: number(msg('Chroma Bandwidth'), 0.38, 0, 1, msg('PAL Encode / Decode')),
  chromaLevel: number(msg('Chroma Level'), 1, 0, 2, msg('PAL Encode / Decode')),
  ycCrosstalk: number(msg('Y/C Crosstalk'), 0.18, 0, 1, msg('PAL Encode / Decode')),
  palPhaseError: number(msg('PAL Phase Error'), 0, -45, 45, msg('PAL Encode / Decode'), 0.5),
  rfAmount: number(msg('RF / Antenna Stage'), 1, 0, 1, msg('RF Channel')),
  signalStrength: number(msg('Signal Strength'), 0.82, 0, 1, msg('Reception')),
  rfNoise: number(msg('RF Noise'), 0.22, 0, 1, msg('Reception')),
  impulseNoise: number(msg('Impulse Noise'), 0.08, 0, 1, msg('Reception')),
  ghostLevel: number(msg('Ghost Level'), 0.22, 0, 1, msg('Multipath')),
  ghostDelayUs: number(msg('Ghost Delay (us)'), 1.8, 0.05, 12, msg('Multipath'), 0.05),
  ghostPhase: number(msg('RF Phase'), 25, -180, 180, msg('Multipath'), 1),
  multipathDrift: number(msg('Path Drift'), 0.12, 0, 1, msg('Multipath')),
  tuning: number(msg('Fine Tuning'), 0, -1, 1, msg('Receiver')),
  interference: number(msg('Co-channel'), 0.05, 0, 1, msg('Receiver')),
  syncInstability: number(msg('Sync Instability'), 0.18, 0, 1, msg('Receiver')),
  colorLock: number(msg('Color Lock'), 0.85, 0, 1, msg('Receiver')),
  receiverAmount: number(msg('Receiver Stage'), 1, 0, 1, msg('Receiver')),
  decoder: select(msg('PAL Decoder'), 'delay-line', msg('Receiver'), [
    { value: 'simple', label: msg('Simple') }, { value: 'delay-line', label: msg('Delay Line') }, { value: 'comb', label: msg('Comb Filter') },
  ]),
  vhsAmount: number(msg('VHS Stage'), 0, 0, 1, msg('VHS Transport')),
  tracking: number(msg('Tracking Error'), 0.12, 0, 1, msg('VHS Transport')),
  dropout: number(msg('Dropouts'), 0.06, 0, 1, msg('VHS Transport')),
  timebaseError: number(msg('Time-base Error'), 0.2, 0, 1, msg('VHS Transport')),
  tapeWear: number(msg('Tape Wear'), 0.08, 0, 1, msg('VHS Transport')),
  chromaBleed: number(msg('Chroma Bleed'), 0.3, 0, 1, msg('VHS Transport')),
  headSwitching: number(msg('Head Switch'), 0.45, 0, 1, msg('VHS Transport')),
  tapeSpeed: select(msg('Tape Speed'), 'sp', msg('VHS Transport'), [
    { value: 'sp', label: msg('SP') }, { value: 'lp', label: msg('LP') }, { value: 'ep', label: msg('EP') },
  ]),
  crtAmount: number(msg('CRT Stage'), 0.25, 0, 1, msg('CRT Display')),
  scanlines: number('Scanlines', 0.22, 0, 1, msg('CRT Display')),
  maskStrength: number('Phosphor Mask', 0.12, 0, 1, msg('CRT Display')),
  bloom: number(msg('Bloom'), 0.16, 0, 1, msg('CRT Display')),
  curvature: number('Curvature', 0.08, 0, 1, msg('CRT Display')),
  flicker: number(msg('Field Flicker'), 0.06, 0, 1, msg('CRT Display')),
  seed: number(msg('Channel Seed'), 1, 0, 9999, msg('Signal'), 1, false),
} satisfies Record<string, EffectParam>;

export type AnalogSignalLabParameterId = keyof typeof ANALOG_SIGNAL_LAB_PARAMS;
