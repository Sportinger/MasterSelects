import type { OperatorDefinition, OperatorParameter, OperatorPort, OperatorSignal } from '../../types/operatorGraph';
import { VOXEL_RELIEF_PARAMS } from '../../effects/stylize/voxel-relief/parameters';
import { SCALAR_FIELD_OPERATORS } from './scalarField';
import { msg, msgx } from '../../i18n';

const port = (id: string, type: OperatorSignal, label: string, formats?: string[]): OperatorPort =>
  ({ id, type, label, ...(formats ? { contract: { formats } } : {}) });
const parameters = (group: string): OperatorParameter[] => Object.entries(VOXEL_RELIEF_PARAMS)
  .filter(([, value]) => (value.group ?? 'quality') === group).map(([id, value]) => ({
    id, label: value.label, type: value.type === 'select' ? 'select' : value.type === 'boolean' ? 'boolean' : 'number', default: value.default,
    ...(value.type === 'select' ? { options: value.options } : {}),
    min: value.min, max: value.max, step: value.step, animatable: value.animatable,
    ...(value.unit === '°' ? { unit: 'degrees' } : {}),
  }));
const op = (id: string, label: string, description: string, inputs: OperatorPort[], outputs: OperatorPort[], params: OperatorParameter[], addable = true): OperatorDefinition =>
  ({ id, version: 1, label, description, inputs, outputs, parameters: params, runtime: 'builtin', invalidates: 'appearance', bypass: 'mute', addable });
const primitive = (id: string, label: string, variant: string): OperatorDefinition => ({
  ...op(id, label, `Reusable unit ${label.toLowerCase()}. X and Y scale its footprint within each cell; Z scales the sampled height.`,
    [], [port('geometry', 'geometry', label, ['box-primitive'])], ['width', 'height', 'depth'].map((name, axis) => ({ id: name, label: `Size ${'XYZ'[axis]}`, type: 'number', default: 1, min: 0, max: axis === 2 ? 4 : 1, step: 0.01, animatable: true }))),
  family: 'geometry.primitive', variant,
});

/** Only relief construction and its render controls are new. Image, UV, texture,
 * material and mesh nodes are the existing scene operators. */
export const VOXEL_OPERATORS: readonly OperatorDefinition[] = [
  op('geometry.grid', msg('Grid Points'), msg('Creates a source-aspect grid of cell centers. Columns controls the density in both axes.'),
    [], [port('points', 'geometry', msg('Points'), ['grid-points'])], parameters('relief').filter(param => param.id === 'columns')),
  primitive('geometry.box', msg('Primitive'), 'box'),
  primitive('geometry.sphere', msg('Primitive'), 'sphere'),
  primitive('geometry.cylinder', msg('Primitive'), 'cylinder'),
  op('geometry.instances', msg('Instance on Points'), msg('Places the connected primitive on each grid point and scales its Z axis with the connected height field. Uses instancing in native 3D and the same shape in 2D raymarching.'),
    [port('points', 'geometry', msg('Points'), ['grid-points']), port('geometry', 'geometry', msg('Instance'), ['box-primitive']), port('height', 'field', msg('Height field'))],
    [port('geometry', 'geometry', msg('Instances'), ['voxel-grid'])], parameters('relief').filter(param => ['gap', 'limitToVideo'].includes(param.id))),
  op('geometry.voxel', msg('Voxel Relief'), msg('Extrudes a grid of cells from the connected texture luminance. Disconnect the height texture to mute the geometry.'),
    [port('height', 'texture', msg('Height texture'))], [port('geometry', 'geometry', msg('Voxels'), ['voxel-grid'])], parameters('relief'), false),
  op('camera.orbit', msg('Orbit Camera'), msg('The relief camera in 2D. Native 3D uses the timeline scene camera instead.'),
    [], [port('camera', 'camera', msg('Camera'))], parameters('camera')),
  op('light.relief', msg('Relief Light'), msg('Directional and ambient relief shading. Disconnect for unlit surface color.'),
    [], [port('light', 'light', msgx('node', 'Light'))], parameters('light')),
  op('render.voxel', msg('Relief Render'), msg('Renders the connected voxel mesh. Disconnected or muted geometry produces transparency.'),
    [port('scene', 'scene', msg('Object')), port('camera', 'camera', msg('Camera')), port('light', 'light', msgx('node', 'Light'))],
    [port('image', 'image', msg('Rendered image'))], [...parameters('look'), ...parameters('quality')], false),
];

export const VOXEL_SHARED_OPERATOR_IDS = new Set(['image.frame', 'texture.image', 'texture.uv', 'material.surface', 'scene.mesh']);
export function isVoxelOperator(id: string): boolean {
  return VOXEL_SHARED_OPERATOR_IDS.has(id) || VOXEL_OPERATORS.some(operator => operator.id === id) || SCALAR_FIELD_OPERATORS.some(operator => operator.id === id);
}
