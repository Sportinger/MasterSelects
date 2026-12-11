import type { BoundOperatorNode, OperatorDefinition, OperatorParameter, OperatorPort } from '../../types/operatorGraph';
import { IMAGE_OPERATORS } from '../operators/imageOperators';
import { SKELETON_JOINT_LABELS, SKELETON_JOINTS } from '../rig/skeletonRig';
import { msg, msgx } from '../../i18n';

const port = (id: string, label = id): OperatorPort => ({ id, label, type: 'number' });
const number = (id: string, label: string, value: number, min = -10, max = 10, step = 0.01): OperatorParameter =>
  ({ id, label, type: 'number', default: value, min, max, step });
const select = (id: string, label: string, value: string, options: ReadonlyArray<readonly [string, string]>): OperatorParameter =>
  ({ id, label, type: 'select', default: value, options: options.map(([option, text]) => ({ value: option, label: text })) });
const source = (id: string, label: string, parameters: OperatorParameter[], inputs: string[] = [],
  outputs: OperatorPort[] = [port('value')]): OperatorDefinition => ({
  id, label, description: label, version: 1, runtime: 'builtin', invalidates: 'appearance', state: 'stateless',
  inputs: inputs.map(input => port(input)), outputs, parameters, consumers: ['parameter-control'], implementation: 'shared',
});

/** Gait outputs share ids with the Stick Figure joint parameters, so they connect one to one. */
const GAIT_ANGLE_PORTS: OperatorPort[] = [['spine', msg('Spine')], ['head', msg('Head')], ['shoulderL', msg('Shoulder L')], ['elbowL', msg('Elbow L')],
  ['shoulderR', msg('Shoulder R')], ['elbowR', msg('Elbow R')], ['hipL', msg('Hip L')], ['kneeL', msg('Knee L')], ['hipR', msg('Hip R')], ['kneeR', msg('Knee R')]]
  .map(([id, label]) => port(id, label));
export const GAIT_ANGLE_OUTPUTS: readonly string[] = GAIT_ANGLE_PORTS.map(output => output.id);

/** Control-only additions plus the canonical scalar Math definitions. No GPU field evaluation. */
export const CONTROL_OPERATORS: readonly OperatorDefinition[] = [
  source('values.number', msg('Value'), [number('value', msg('Value'), 0)]),
  source('control.time', msg('Time'), [{ id: 'basis', label: msg('Time basis'), type: 'select', default: 'clip',
    options: [{ value: 'clip', label: msg('Clip time') }, { value: 'timeline', label: msg('Timeline time') }] }]),
  source('control.lfo', msg('Oscillator'), [number('frequency', msg('Frequency (Hz)'), 1, 0, 10),
    number('amplitude', msg('Amplitude'), 1), number('offset', msg('Offset'), 0), number('phase', msg('Phase (cycles)'), 0, 0, 1)],
    ['time', 'frequency', 'amplitude', 'offset', 'phase']),
  source('control.noise', msg('Smooth Noise'), [number('frequency', msg('Frequency (Hz)'), 2, 0, 30),
    number('amplitude', msg('Amplitude'), 1), number('offset', msg('Offset'), 0), number('seed', msg('Seed'), 0, 0, 1000, 1),
    number('octaves', msg('Detail'), 1, 1, 4, 1)],
    ['time', 'frequency', 'amplitude', 'offset', 'seed']),
  source('control.envelope', msg('Envelope'), [number('attack', msg('Attack (s)'), 0, 0, 5), number('hold', msg('Hold (s)'), 0, 0, 5),
    number('decay', msg('Decay (s)'), 0.3, 0, 10), number('amplitude', msg('Amplitude'), 1),
    select('curve', msg('Decay curve'), 'exponential', [['exponential', msg('Exponential')], ['linear', msg('Linear')]])],
    ['age', 'attack', 'hold', 'decay', 'amplitude']),
  source('control.marker-trigger', msg('Marker Trigger'), [{ id: 'label', label: msg('Marker'), type: 'select', default: '', options: [] },
    select('mode', msg('Output'), 'since', [['since', msg('Seconds since marker')], ['until', msg('Seconds until next marker')],
      ['count', msg('Markers passed')], ['progress', msg('Progress to next marker')]])], ['time']),
  source('control.ik-two-bone', msg('Two-Bone IK'), [number('rootX', msg('Root X'), 0), number('rootY', msg('Root Y'), 0),
    number('targetX', msg('Target X'), 0.5), number('targetY', msg('Target Y'), 0),
    number('length1', msg('Upper length'), 0.3, 0, 10), number('length2', msg('Lower length'), 0.3, 0, 10),
    select('bend', msg('Bend'), 'positive', [['positive', msg('Positive rotation')], ['negative', msg('Negative rotation')]]),
    number('aspect', msg('X scale'), 1, 0.01, 10)],
    ['rootX', 'rootY', 'targetX', 'targetY', 'length1', 'length2'],
    [port('angle1', msg('Upper angle')), port('angle2', msg('Lower angle')), port('jointX', msg('Joint X')), port('jointY', msg('Joint Y')),
      port('endX', msg('End X')), port('endY', msg('End Y')), port('reach', msg('Reach'))]),
  source('control.ballistic', msg('Ballistic'), [number('launch', msg('Launch (s)'), 0, 0, 600), number('startX', msg('Start X'), 0),
    number('startY', msg('Start Y'), 0), number('velocityX', msg('Velocity X'), 0.5), number('velocityY', msg('Velocity Y'), -2),
    number('gravity', msg('Gravity'), 6, -100, 100), select('floor', msg('Floor'), 'on', [['on', msg('Bounce on floor')], ['off', msg('No floor')]]),
    number('floorY', msg('Floor Y'), 0.8), number('bounce', msg('Bounce'), 0.45, 0, 1), number('slide', msgx('node', 'Slide'), 0.85, 0, 1)],
    ['time', 'launch', 'startX', 'startY', 'velocityX', 'velocityY', 'gravity', 'floorY', 'bounce', 'slide'],
    [port('x', msg('X')), port('y', msg('Y')), port('vx', msg('Velocity X')), port('vy', msg('Velocity Y')), port('bounces', msg('Bounces')),
      port('resting', msg('Resting'))]),
  source('rig.gait-cycle', msg('Gait Cycle'), [select('gait', msg('Gait'), 'walk', [['walk', msg('Walk')], ['run', msg('Run')], ['idle', msg('Idle')]]),
    number('speed', msg('Cycles per second'), 1, 0, 10), number('stride', msg('Stride'), 1, 0, 3), number('lean', msg('Lean (deg)'), 0, -90, 90),
    number('phase', msg('Phase (cycles)'), 0, 0, 1)],
    ['time', 'speed', 'stride', 'lean', 'phase'],
    [...GAIT_ANGLE_PORTS, port('bounce', msg('Bounce (px)')), port('contactL', msg('Foot L down')), port('contactR', msg('Foot R down'))]),
  source('rig.limb-ik', msg('Limb IK'), [{ id: 'figure', label: msg('Stick figure'), type: 'select', default: '', options: [] },
    select('limb', msg('Limb'), 'legL', [['legL', msg('Leg L')], ['legR', msg('Leg R')], ['armL', msg('Arm L')], ['armR', msg('Arm R')]]),
    number('targetX', msg('Target X (px)'), 20, -1000, 1000, 1), number('targetY', msg('Target Y (px)'), 130, -1000, 1000, 1),
    select('bend', msg('Bend'), 'natural', [['natural', msg('Natural (knee forward, elbow back)')], ['reverse', msg('Reverse')]])],
    ['targetX', 'targetY'],
    [port('upper', msg('Hip / Shoulder')), port('lower', msg('Knee / Elbow')), port('reach', msg('Reach'))]),
  source('rig.attach', msg('Attach to Joint'), [{ id: 'figure', label: msg('Stick figure'), type: 'select', default: '', options: [] },
    select('joint', msg('Joint'), 'handR', SKELETON_JOINTS.map(joint => [joint, SKELETON_JOINT_LABELS[joint]] as const)),
    number('grab', msg('Grab (s)'), 0, 0, 600), number('blend', msg('Blend (s)'), 0.15, 0, 10),
    select('releaseMode', msgx('node', 'Release'), 'time', [['time', msg('At Release time')], ['throw', msg("At the figure's next throw")]]),
    number('release', msg('Release (s, -1 = hold)'), -1, -1, 600),
    number('restX', msg('Rest X'), 0), number('restY', msg('Rest Y'), 0), number('restRotation', msg('Rest rotation'), 0, -360, 360, 0.1),
    number('spin', msg('Spin after release (deg/s)'), 0, -3600, 3600, 1),
    number('gravity', msg('Gravity'), 6, -100, 100), select('floor', msg('Floor'), 'on', [['on', msg('Bounce on floor')], ['off', msg('No floor')]]),
    number('floorY', msg('Floor Y'), 0.8), number('bounce', msg('Bounce'), 0.45, 0, 1), number('slide', msgx('node', 'Slide'), 0.85, 0, 1)],
    ['time', 'grab', 'blend', 'release', 'restX', 'restY', 'restRotation', 'spin', 'gravity', 'floorY', 'bounce', 'slide'],
    [port('x', msg('X')), port('y', msg('Y')), port('rotation', msg('Rotation')), port('attached', msg('Attached'))]),
  source('rig.contact-trigger', msg('Contact Trigger'), [{ id: 'figure', label: msg('Stick figure'), type: 'select', default: '', options: [] },
    select('mode', msg('Output'), 'since', [['since', msg('Seconds since contact')], ['until', msg('Seconds until next contact')],
      ['count', msg('Contacts passed')], ['progress', msg('Progress to next contact')]])], ['time']),
  source('control.keyframes', msg('Keyframes'), [{ id: 'property', label: msg('Source curve'), type: 'select', default: '', options: [] }]),
  source('control.audio-envelope', msg('Audio Envelope'), [
    { id: 'audioClipId', label: msg('Audio source'), type: 'select', default: '', options: [] },
    { id: 'basis', label: msg('Time basis'), type: 'select', default: 'timeline', options: [
      { value: 'timeline', label: msg('Timeline seconds') }, { value: 'source', label: msg('Source seconds') }] },
    { id: 'metric', label: msg('Level'), type: 'select', default: 'rms-dbfs', options: [
      { value: 'rms-dbfs', label: msg('RMS (dBFS)') }, { value: 'momentary-lufs', label: msg('Momentary loudness') },
      { value: 'short-term-lufs', label: msg('Short-term loudness') }] },
    { id: 'interpolation', label: msg('Interpolation'), type: 'select', default: 'linear', options: [
      { value: 'linear', label: msg('Linear') }, { value: 'nearest', label: msg('Nearest') }] },
    number('floorDb', msg('Silence level (dB)'), -60, -120, 0), number('ceilingDb', msg('Full level (dB)'), 0, -60, 12),
  ], ['time']),
  ...IMAGE_OPERATORS.filter(def => ['math.add.scalar', 'math.multiply.scalar', 'math.clamp.scalar'].includes(def.id)),
  source('control.remap', msg('Remap'), [number('inMin', msg('Input minimum'), -1), number('inMax', msg('Input maximum'), 1),
    number('outMin', msg('Output minimum'), 0), number('outMax', msg('Output maximum'), 1)],
    ['value', 'inMin', 'inMax', 'outMin', 'outMax']),
];

/** Unwired clock inputs follow an authored clock instead of a constant zero. */
const CLOCK_INPUTS: Readonly<Record<string, Readonly<Record<string, 'clip' | 'timeline'>>>> = {
  'control.lfo': { time: 'clip' },
  'control.noise': { time: 'clip' },
  'control.envelope': { age: 'clip' },
  'control.ballistic': { time: 'clip' },
  'rig.gait-cycle': { time: 'clip' },
  'rig.attach': { time: 'clip' },
  'rig.contact-trigger': { time: 'timeline' },
  'control.marker-trigger': { time: 'timeline' },
  'control.audio-envelope': { time: 'timeline' },
};
export const controlClockInputs = (operator: string) => CLOCK_INPUTS[operator] ?? {};

export function getControlOperator(id: string): OperatorDefinition | undefined {
  return CONTROL_OPERATORS.find(definition => definition.id === id);
}

export function createControlNode(operator: string, id: string): BoundOperatorNode {
  const definition = getControlOperator(operator);
  if (!definition) throw new Error(`Unsupported control operator: ${operator}`);
  return { id, operator, operatorVersion: 1, bindings: {}, constants: {
    ...Object.fromEntries(definition.inputs.map(input => [input.id, input.id === 'max' || input.id === 'b' ? 1 : 0])),
    ...Object.fromEntries(definition.parameters.map(param => [param.id, param.default])),
    ...controlClockInputs(operator),
  } };
}
