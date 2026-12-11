import type { OperatorDefinition, OperatorParameter } from '../../types/operatorGraph';
import { msg } from '../../i18n';

const number = (id: string, label: string, value: number, min: number, max: number): OperatorParameter =>
  ({ id, label, type: 'number', default: value, min, max, step: 0.01, animatable: true });

/** Existing gravity/drag identities stay shared with cable physics. Positive gravity points down. */
export const PARTICLE_FORCE_OPERATORS: readonly OperatorDefinition[] = [
  { id: 'forces.gravity', version: 1, label: msg('Gravity'), description: msg('Constant downward acceleration. Negative strength reverses its direction.'),
    inputs: [], outputs: [{ id: 'force', label: msg('Force'), type: 'force' }], parameters: [number('strength', msg('Strength'), 1, -30, 30)],
    runtime: 'builtin', invalidates: 'simulation', addable: true, bypass: 'mute', implementation: 'shared', consumers: [msg('Cable physics'), msg('Gaussian particles')] },
  { id: 'forces.drag', version: 1, label: msg('Drag'), description: msg('Velocity damping consumed by the connected simulation.'),
    inputs: [], outputs: [{ id: 'drag', label: msg('Drag'), type: 'drag' }], parameters: [number('amount', msg('Damping'), 0.4, 0, 20)],
    runtime: 'builtin', invalidates: 'simulation', addable: true, bypass: 'mute', implementation: 'shared', consumers: [msg('Cable physics'), msg('Gaussian particles')] },
  { id: 'forces.turbulence', version: 1, label: msg('Turbulence'), description: msg('Animated spatial sine/cosine force field integrated along each particle path.'),
    inputs: [{ id: 'strength', label: msg('Strength'), type: 'number' }, { id: 'frequency', label: msg('Spatial frequency'), type: 'number' }],
    outputs: [{ id: 'force', label: msg('Force'), type: 'force' }], parameters: [number('strength', msg('Strength'), 0.2, 0, 10), number('frequency', msg('Spatial frequency'), 2, 0.01, 50)],
    runtime: 'builtin', invalidates: 'simulation', addable: true, bypass: 'mute', implementation: 'shared', consumers: [msg('Gaussian particles')] },
];
