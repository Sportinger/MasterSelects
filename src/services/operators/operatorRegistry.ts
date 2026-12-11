import type { OperatorDefinition, OperatorPort, OperatorParameter, OperatorSignal } from '../../types/operatorGraph';
import { WIND_OPERATOR } from './wind';
import { SCENE_OPERATORS } from './sceneOperators';
import { SURFACE_OPERATORS } from './surfaceOperators';
import { SOURCE_ARTIFACT_OPERATORS } from './sourceArtifactOperators';
import { VOXEL_OPERATORS } from './voxelOperators';
import { SCALAR_FIELD_OPERATORS } from './scalarField';
import { IMAGE_OPERATORS } from './imageOperators';
import { AUDIO_OPERATORS } from './audioOperators';
import { ANALOG_SIGNAL_OPERATORS } from './analogSignalOperators';
import { VORONOI_OPERATORS } from './voronoiOperators';
import { PARTICLE_DISINTEGRATE_OPERATORS } from './particleDisintegrateOperators';
import { CURVE_OPERATORS } from './geometry/curveOperators';
import { IMAGE_COMPOSITIONS, SPACE_COMPOSITIONS, GEOMETRY_COMPOSITIONS } from './operatorCompositionRegistry';
import { msg } from '../../i18n';

const port = (id: string, type: OperatorSignal, required = false): OperatorPort => ({ id, label: id[0].toUpperCase() + id.slice(1), type, required });
const number = (id: string, label: string, value: number, min: number, max: number): OperatorParameter =>
  ({ id, label, type: 'number', default: value, min, max, step: 0.01, animatable: true });
const stage = (id: string, label: string, inputs: OperatorPort[], outputs: OperatorPort[], parameters: OperatorParameter[] = [],
  invalidates: OperatorDefinition['invalidates'] = 'simulation'): OperatorDefinition =>
  ({ id, version: 1, label, description: label, inputs, outputs, parameters, invalidates, runtime: 'builtin' });

export const EFFECT_OPERATORS: readonly OperatorDefinition[] = [
  ...AUDIO_OPERATORS,
  ...SCENE_OPERATORS,
  ...SURFACE_OPERATORS,
  ...SOURCE_ARTIFACT_OPERATORS,
  ...VOXEL_OPERATORS,
  ...SCALAR_FIELD_OPERATORS,
  ...IMAGE_OPERATORS,
  ...IMAGE_COMPOSITIONS,
  ...SPACE_COMPOSITIONS,
  ...GEOMETRY_COMPOSITIONS,
  ...ANALOG_SIGNAL_OPERATORS,
  ...VORONOI_OPERATORS,
  ...PARTICLE_DISINTEGRATE_OPERATORS,
  ...CURVE_OPERATORS,
  WIND_OPERATOR,
  { ...stage('values.number', msg('Value'), [], [port('value', 'number')], [number('value', msg('Value'), 1, -30, 30)]), family: 'values.numeric', variant: 'float', addable: true },
  { ...stage('values.oscillator', msg('Oscillator'), [], [port('value', 'number')], [number('amplitude', msg('Amplitude'), 1, 0, 30), number('frequency', msg('Frequency'), 1, 0, 10), number('offset', msg('Offset'), 0, -30, 30)]), addable: true },
  stage('media.source', msg('Video Source'), [], [port('image', 'image')], [], 'analysis'),
  stage('tracking.face', msg('Face Tracker'), [port('image', 'image', true)], [port('landmarks', 'landmarks')], [], 'analysis'),
  { ...stage('tracking.smooth', msg('Smooth Landmarks'), [port('landmarks', 'landmarks', true)], [port('landmarks', 'landmarks')], [{ ...number('strength', msg('Smoothing'), 0, 0, 1), animatable: false }], 'analysis'),
    description: msg('Temporal, motion-adaptive smoothing of neighboring landmark samples. Preserves the landmark signal and fast movement; skips missing detections and timing gaps.') },
  stage('tracking.anchors', msg('Face Anchors'), [port('landmarks', 'landmarks', true)], [port('anchors', 'anchors')]),
  { ...stage('depth.estimate', msg('Depth Estimation'), [port('image', 'image', true)], [{ ...port('depth', 'depth'), contract: { formats: ['relative-depth'] } }], [], 'analysis'), bypass: 'mute', runtime: 'worker' },
  stage('surface.hybrid', msg('Face + depth surface'), [port('landmarks', 'landmarks', true), port('depth', 'depth')], [port('surface', 'surface')]),
  { ...stage('collision.face', msg('Face collision'), [port('landmarks', 'landmarks', true)], [port('surface', 'surface')]), bypass: 'mute' },
  { ...stage('collision.surface', msg('Surface collision'), [port('surface', 'surface', true)], [port('surface', 'surface')]), bypass: 'mute' },
  stage('simulation.rope', msg('Cable Simulation'), [port('anchors', 'anchors', true), { ...port('forces', 'force'), repeated: true }, { ...port('drag', 'drag'), repeated: true }, { ...port('colliders', 'surface'), repeated: true }], [port('curves', 'curves')]),
  stage('render.cables', msg('Cable Render'), [port('curves', 'curves', true), { ...port('surface', 'geometry'), contract: { formats: ['stitched-mesh'] } }], [port('scene', 'scene')], [
    { id: 'scene3D', label: msg('Native 3D'), type: 'boolean', default: false },
    { id: 'shadows', label: msg('Face shadows (2D)'), type: 'boolean', default: false },
  ], 'appearance'),
  { ...stage('scene.transform', msg('Clip Transform'), [port('scene', 'scene', true)], [port('scene', 'scene')], [], 'appearance'), description: msg('Applies the clip transform and its keyframes to the cable scene.') },
  stage('scene.output', msg('Output'), [port('scene', 'scene', true)], [], [], 'appearance'),
];
const registry = new Map(EFFECT_OPERATORS.map(operator => [operator.id, operator]));
export function getEffectOperator(id: string) { return registry.get(id); }
