import { SPLAT_OPERATORS } from './splatOperators';
import { PARTICLE_FORCE_OPERATORS } from './particleForces';
import type { OperatorDefinition, OperatorParameter, OperatorPort, OperatorSignal } from '../../types/operatorGraph';
import { msg } from '../../i18n';

const port = (id: string, type: OperatorSignal, label = id, formats?: string[]): OperatorPort => ({ id, type, label, ...(formats ? { contract: { formats } } : {}) });
const number = (id: string, label: string, value: number, min: number, max: number): OperatorParameter =>
  ({ id, label, type: 'number', default: value, min, max, step: 0.01, animatable: false });
const op = (id: string, label: string, description: string, inputs: OperatorPort[], outputs: OperatorPort[], parameters: OperatorParameter[] = [], addable = true): OperatorDefinition =>
  ({ id, version: 1, label, description, inputs, outputs, parameters, runtime: 'builtin', invalidates: 'appearance', addable });

export function sceneBypassDescription(operator: string): string {
  if (operator.startsWith('splat.')) return ['splat.source', 'splat.render', 'splat.surface', 'splat.merge'].includes(operator) ? msg('Mute this branch.') : msg('Pass the original attributes through unchanged.');
  if (operator === 'scene.clip-transform') return msg('Bypass the clip transform and its keyframes; pass the object through.');
  if (operator === 'texture.uv') return msg('Bypass this UV transform; pass the incoming UVs through.');
  if (operator === 'image.frame' || operator === 'texture.image') return msg('Mute this texture source; the material uses its solid color.');
  return msg('Mute this output; the connected object is hidden.');
}

export const SCENE_OPERATORS: readonly OperatorDefinition[] = [
  ...PARTICLE_FORCE_OPERATORS,
  ...SPLAT_OPERATORS,
  op('image.frame', msg('Input Frame'), msg('The current decoded source frame, shared by every connected texture.'), [], [port('image', 'image', msg('Frame'))], [], false),
  op('texture.image', msg('Image Texture'), msg('Uploads the connected frame as a reusable GPU texture.'), [port('image', 'image', msg('Frame')), port('uv', 'uv', msg('UV mapping'))], [port('texture', 'texture', msg('Texture'))]),
  op('texture.uv', msg('UV Transform'), msg('Scale and offset source UV coordinates. Chained UV transforms compose in connection order.'), [port('uv', 'uv', msg('UV'))], [port('uv', 'uv', msg('UV'))], [
    number('scaleU', msg('Scale U'), 1, -10, 10), number('scaleV', msg('Scale V'), 1, -10, 10), number('offsetU', msg('Offset U'), 0, -10, 10), number('offsetV', msg('Offset V'), 0, -10, 10),
  ]),
  op('material.surface', msg('Surface Material'), msg('Texture with RGB tint and opacity; without a texture, a solid color. Roughness, Metallic and Emission (color, strength, from texture) shape it under scene lights and in the path tracer; the defaults keep the plain look.'), [port('texture', 'texture', msg('Color texture'))], [port('material', 'material', msg('Material'))], [
    number('red', msg('Red'), 1, 0, 2), number('green', msg('Green'), 1, 0, 2), number('blue', msg('Blue'), 1, 0, 2), number('opacity', msg('Opacity'), 1, 0, 1),
    number('roughness', msg('Roughness'), 1, 0, 1), number('metallic', msg('Metallic'), 0, 0, 1),
    number('emissionRed', msg('Emission Red'), 1, 0, 1), number('emissionGreen', msg('Emission Green'), 1, 0, 1), number('emissionBlue', msg('Emission Blue'), 1, 0, 1),
    number('emissionStrength', msg('Emission Strength'), 0, 0, 100), number('emissionFromTexture', msg('Emission from Texture'), 0, 0, 1),
  ]),
  op('material.wireframe', msg('Wireframe Material'), msg('Color tint and opacity for a reconstructed splat mesh.'), ['red', 'green', 'blue', 'opacity'].map(id => port(id, 'number', id)), [port('material', 'material', msg('Material'))], [
    number('red', msg('Red'), 1, 0, 2), number('green', msg('Green'), 1, 0, 2), number('blue', msg('Blue'), 1, 0, 2), number('opacity', msg('Opacity'), 0.5, 0, 1),
  ]),
  op('geometry.plane' , msg('Plane'), msg('A rectangular surface sized relative to the source image. Material UVs are independent of its size.'), [], [port('geometry', 'geometry', msg('Geometry'), ['plane-mesh'])], [number('width', msg('Width'), 1, 0.01, 10), number('height', msg('Height'), 1, 0.01, 10)]),
  op('geometry.primitive', msg('Primitive'), msg('A native 3D box, sphere or cylinder. The selected shape is stored with this node.'), [], [port('geometry', 'geometry', msg('Geometry'), ['primitive-mesh'])]),
  op('geometry.source', msg('Clip Geometry'), msg('Uses the saved face/depth/cable geometry of this clip, or its image plane when there is no bake.'), [], [port('geometry', 'geometry', msg('Geometry'), ['plane-mesh', 'baked-geometry'])]),
  op('scene.mesh', msg('Mesh Object'), msg('Combines connected geometry and material. A disconnected geometry or material produces no object.'), [port('geometry', 'geometry', msg('Geometry'), ['plane-mesh', 'primitive-mesh', 'baked-geometry', 'voxel-grid', 'splat-mesh']), port('material', 'material', msg('Material'))], [port('scene', 'scene', msg('Object'))]),
  op('scene.clip-transform', msg('Clip Transform'), msg('Applies the clip transform and its keyframes to the connected object.'), [port('scene', 'scene', msg('Object'))], [port('scene', 'scene', msg('World space'))], [], false),
  op('scene.render', msg('3D Render'), msg('Renders the connected object with the timeline camera and lights. Disconnect to mute the object.'), [port('scene', 'scene', msg('Scene'))], [port('image', 'image', msg('Rendered image'))], [], false),
];
