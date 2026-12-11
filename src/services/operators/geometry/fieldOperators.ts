import type { OperatorDefinition, OperatorParameter, OperatorPort } from '../../../types/operatorGraph';
import { msg } from '../../../i18n';

/**
 * General per-element field nodes. An unconnected Position reads the element being evaluated
 * (the curve point here); other unconnected inputs use the node's parameter. They lower to the
 * shared pointwise table, so every per-element executor evaluates them identically.
 */
const port = (id: string, label: string, type: OperatorPort['type'], required = false): OperatorPort => ({ id, label, type, required });
const number = (id: string, label: string, value: number, min: number, max: number, step = 0.001, animatable = true): OperatorParameter =>
  ({ id, label, type: 'number', default: value, min, max, step, animatable });
const field = (id: string, label: string, description: string, inputs: OperatorPort[], parameters: OperatorParameter[]): OperatorDefinition =>
  ({ id, version: 1, label, description, inputs, outputs: [port('value', msg('Value'), 'number')], parameters,
    invalidates: 'appearance', runtime: 'builtin', state: 'stateless', fusion: 'inline', addable: true, implementation: 'shared', consumers: ['Weave'] });

export const FIELD_OPERATORS: readonly OperatorDefinition[] = [
  field('field.shape-distance', msg('Shape Distance'), msg('Signed distance from each element to a sphere, cube or horizontal plane: negative inside, positive outside.'),
    [port('position', msg('Position'), 'vec3'), port('center', msg('Center'), 'vec3'), port('size', msg('Size'), 'number')],
    [{ id: 'shape', label: msg('Shape'), type: 'select', default: 'sphere', options: [
      { value: 'sphere', label: msg('Sphere') }, { value: 'box', label: msg('Cube') }, { value: 'plane', label: msg('Plane') }] },
    { id: 'center', label: msg('Center'), type: 'vector', default: [0, 0, 0], animatable: true }, number('size', msg('Size'), 0.5, 0, 100)]),
  field('field.noise', msg('Noise'), msg('Smooth fractal value noise at each element position, between -Amplitude and +Amplitude; Seed picks an independent pattern.'),
    [port('position', msg('Position'), 'vec3'), port('frequency', msg('Frequency'), 'number'), port('amplitude', msg('Amplitude'), 'number')],
    [number('frequency', msg('Frequency'), 2, 0, 1000, 0.01), number('amplitude', msg('Amplitude'), 1, -100, 100, 0.01),
      number('octaves', msg('Octaves'), 3, 1, 6, 1, false), number('seed', msg('Seed'), 0, 0, 9999, 1, false)]),
  field('field.ramp', msg('Ramp'), msg('Maps a value through a smooth curve with three keys; values beyond the first or last key hold that key.'),
    [port('value', msg('Value'), 'number', true)],
    [number('x0', msg('Key 1 In'), -0.1, -100, 100), number('y0', msg('Key 1 Out'), 1, -100, 100), number('x1', msg('Key 2 In'), 0, -100, 100),
      number('y1', msg('Key 2 Out'), 1, -100, 100), number('x2', msg('Key 3 In'), 0.1, -100, 100), number('y2', msg('Key 3 Out'), 0, -100, 100)]),
];
