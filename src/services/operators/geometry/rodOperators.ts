import type { OperatorDefinition, OperatorParameter, OperatorPort } from '../../../types/operatorGraph';
import { msg } from '../../../i18n';

/** Curve points a Rod Simulation holds in place: none, the first point of each curve, or both ends. */
export const ROD_PINS = ['none', 'start', 'ends'] as const;
/** Where the rods begin: in the incoming curves, or laid out straight (open curves) to be formed into them. */
export const ROD_STARTS = ['rest', 'straight'] as const;
/** Upper bound of simulated rod nodes per Rod Simulation; denser input is coarsened to fit. */
export const ROD_NODE_LIMIT = 16_384;
/** Every curve keeps at least two nodes (three on rings), so the curve count is bounded too. */
export const ROD_CURVE_LIMIT = 4096;
export const ROD_SUBSTEP_LIMIT = 64;

const curves = (required = false): OperatorPort => ({ id: 'curves', label: msg('Curves'), type: 'curves', required, contract: { formats: ['strand-curves'] } });
const number = (id: string, label: string, value: number, min: number, max: number, step = 0.01): OperatorParameter =>
  ({ id, label, type: 'number', default: value, min, max, step, animatable: false });

/**
 * General rod simulation: any curves become elastic rods with thickness that collide with each
 * other and themselves. Its incoming curves are the rest state at the start of the simulation.
 */
export const ROD_OPERATORS: readonly OperatorDefinition[] = [
  { id: 'geometry.rod-simulation', version: 1, label: msg('Rod Simulation'),
    description: msg('Simulates the incoming curves as elastic rods with thickness in the source time of their clip: they bend, barely stretch, collide with each other and themselves with friction, and can rest on a floor. Pin holds curve ends or the points where Pin is above 0.5; Pull draws pinned points over Pull Time from the Pull Start (seconds) of each point, to tighten knots or unravel a fabric. Pull Direction sets a fixed direction per pinned point, including pins on closed curves; vectors are interpolated onto rod nodes and normalized, with zero keeping a pin stationary. Without it, open curves pull outward along their end tangents and closed curves keep pins stationary. Pull Motion Out and back repeatedly moves selected pins out and back, with a full cycle of twice Pull Time plus Pull Hold and Pull Pause; it does not rewind the solver. Pull Hold waits at full extension and Pull Pause rests at home between cycles. Start Straight lays every open curve out as a straight thread of its length; from its Form Time (seconds) on, each point is drawn onto its place in the incoming curves over Form Ease, so threads fold into a fabric while their loose ends are pulled in. Segment Length sets the rod resolution (0 = one radius); finer curve detail rides along.'),
    inputs: [curves(true), { id: 'pin', label: msg('Pin'), type: 'number' }, { id: 'pullStart', label: msg('Pull Start'), type: 'number' },
      { id: 'pullDirection', label: msg('Pull Direction'), type: 'vec3' },
      { id: 'form', label: msg('Form Time'), type: 'number' },
      { id: 'cycleGuide', label: msg('Cycle Guide'), type: 'curves', contract: { formats: ['strand-curves'] } },
      { id: 'forces', label: msg('Forces'), type: 'force', repeated: true }, { id: 'drag', label: msg('Drag'), type: 'drag', repeated: true }],
    outputs: [curves()],
    parameters: [number('radius', msg('Radius'), 0.03, 0.0005, 10, 0.001), number('segmentLength', msg('Segment Length'), 0, 0, 100, 0.001),
      number('stretch', msg('Stretch Stiffness'), 0.9, 0, 1), number('bend', msg('Bend Stiffness'), 0.5, 0, 1),
      number('friction', msg('Friction'), 0.3, 0, 2), number('damping', msg('Damping'), 0.5, 0, 20),
      number('substeps', msg('Substeps'), 16, 1, ROD_SUBSTEP_LIMIT, 1), number('preroll', msg('Pre-roll'), 0.5, 0, 30, 0.1),
      number('timeScale', msg('Time Scale'), 1, -4, 4, 0.01), number('timeOffset', msg('Time Offset'), 0, -600, 600, 0.01),
      { id: 'pin', label: msg('Pin'), type: 'select', default: 'ends', animatable: false, options: [{ value: 'none', label: msg('None') },
        { value: 'start', label: msg('Curve starts') }, { value: 'ends', label: msg('Curve ends') }] },
      number('pull', msg('Pull'), 0, -100, 100, 0.001), number('pullTime', msg('Pull Time'), 2, 0.01, 60, 0.1),
      { id: 'pullMotion', label: msg('Pull Motion'), type: 'select', default: 'eased', animatable: false,
        options: [{ value: 'eased', label: msg('Ease in/out') }, { value: 'linear', label: msg('Constant speed') },
          { value: 'out-and-back', label: msg('Out and back') }] },
      number('pullHold', msg('Pull Hold'), 0, 0, 60, 0.1), number('pullPause', msg('Pull Pause'), 0, 0, 60, 0.1),
      { id: 'floor', label: msg('Floor'), type: 'select', default: 'none', animatable: false, options: [{ value: 'none', label: msg('None') },
        { value: 'floor', label: msg('Floor plane') }] },
      number('floorHeight', msg('Floor Height'), -1, -1000, 1000, 0.01),
      { id: 'start', label: msg('Start'), type: 'select', default: 'rest', animatable: false, options: [{ value: 'rest', label: msg('Incoming curves') },
        { value: 'straight', label: msg('Straight') }] },
      number('formEase', msg('Form Ease'), 0.5, 0.01, 30, 0.01)],
    invalidates: 'simulation', runtime: 'builtin', state: 'simulation', bypass: 'passthrough', addable: true,
    implementation: 'shared', consumers: ['Weave'] },
];
