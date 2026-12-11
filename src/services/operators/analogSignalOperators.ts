import { ANALOG_SIGNAL_LAB_PARAMS, type AnalogSignalLabParameterId } from '../../effects/analog/signal-lab/parameters';
import type { OperatorDefinition, OperatorParameter, OperatorPort, OperatorSignal } from '../../types/operatorGraph';
import { msg } from '../../i18n';

const port = (id: string, label: string, type: OperatorSignal, required = false, formats?: string[]): OperatorPort =>
  ({ id, label, type, required, contract: formats ? { formats } : undefined });
const parameter = (id: AnalogSignalLabParameterId): OperatorParameter => {
  const spec = ANALOG_SIGNAL_LAB_PARAMS[id];
  if (spec.type !== 'number' && spec.type !== 'boolean' && spec.type !== 'select') throw new Error(`Unsupported Analog Signal parameter: ${id}`);
  return { id, label: spec.label, type: spec.type, default: spec.default, min: spec.min, max: spec.max,
    step: spec.step, animatable: spec.animatable, options: spec.options };
};
const parameters = (...ids: AnalogSignalLabParameterId[]) => [...new Set(ids)].map(parameter);
const PAL = ['pal-composite-864x313-rgba16f'];
const LINES = ['receiver-lines-313-rgba16f'];
const DECODED = ['analog-decoded-702x288-rgba16f'];
const operator = (id: string, label: string, inputs: OperatorPort[], outputs: OperatorPort[], ids: AnalogSignalLabParameterId[],
  bypass?: 'passthrough'): OperatorDefinition => ({ id, version: 1, label, description: `${label} stage of the existing Analog Signal Lab compute pipeline.`,
    inputs, outputs, parameters: parameters(...ids), invalidates: 'appearance', runtime: 'builtin', state: 'stateless', fusion: 'pass-boundary',
    family: id, consumers: ['analog-signal-lab'], implementation: 'local', addable: true, bypass });

const encode = ['palAmount', 'chromaLevel', 'palPhaseError', 'seed'] as AnalogSignalLabParameterId[];
const rf = ['rfAmount', 'signalStrength', 'rfNoise', 'impulseNoise', 'ghostLevel', 'ghostDelayUs', 'ghostPhase', 'multipathDrift', 'tuning', 'interference'] as AnalogSignalLabParameterId[];
const vhs = ['vhsAmount', 'tracking', 'dropout', 'timebaseError', 'tapeWear', 'chromaBleed', 'headSwitching', 'tapeSpeed'] as AnalogSignalLabParameterId[];
const receiver = ['receiverAmount', 'syncInstability', 'colorLock'] as AnalogSignalLabParameterId[];
const decode = ['lumaBandwidth', 'chromaBandwidth', 'ycCrosstalk', 'decoder'] as AnalogSignalLabParameterId[];
const display = ['amount', 'crtAmount', 'scanlines', 'maskStrength', 'bloom', 'curvature', 'flicker'] as AnalogSignalLabParameterId[];

export const ANALOG_SIGNAL_OPERATORS: readonly OperatorDefinition[] = [
  operator('analog.pal-encode', msg('PAL Encode'), [port('image', msg('Image'), 'image', true, ['decoded-frame'])], [port('signal', msg('PAL Signal'), 'pal-signal', false, PAL)], encode),
  operator('analog.rf-channel', msg('RF Channel'), [port('signal', msg('Signal'), 'pal-signal', true, PAL)], [port('signal', msg('PAL Signal'), 'pal-signal', false, PAL)], rf, 'passthrough'),
  operator('analog.vhs-transport', msg('VHS Transport'), [port('signal', msg('Signal'), 'pal-signal', true, PAL)], [port('signal', msg('PAL Signal'), 'pal-signal', false, PAL)], vhs, 'passthrough'),
  operator('analog.receiver-analyze', msg('Receiver Analysis'), [port('signal', msg('Signal'), 'pal-signal', true, PAL)], [port('lines', msg('Receiver Lines'), 'receiver-lines', false, LINES)], receiver),
  operator('analog.pal-decode', msg('PAL Decode'), [port('signal', msg('Signal'), 'pal-signal', true, PAL), port('receiver', msg('Receiver Lines'), 'receiver-lines', true, LINES)],
    [port('image', msg('Decoded Image'), 'image', false, DECODED), port('signalAmount', msg('Signal Amount'), 'number')], decode),
  operator('analog.display-resolve', msg('Display'), [port('source', msg('Original'), 'image', true, ['decoded-frame']), port('decoded', msg('Decoded'), 'image', true, DECODED)],
    [port('image', msg('Image'), 'image', false, ['decoded-frame'])], display, 'passthrough'),
];
