import type { FlockOperatorDescriptor } from './flockOperatorTypes';
import { boolParam, enumParam, integerParam, numberParam, port, vecParam } from './flockParamBuilders';
import { msg } from '../../../i18n';

/** Simulation space uses 100 units per shared-scene world unit (frame height = 2 world units). */
export const FLOCK_SIM_UNITS_PER_WORLD_UNIT = 100;
export const FLOCK_MAX_EMITTERS = 8;
export const FLOCK_MAX_CAPACITY = 4_194_304;

export const POPULATION_OPERATORS: FlockOperatorDescriptor[] = [
  {
    id: 'flock.emitter',
    version: 1,
    label: msg('Emitter'),
    category: 'population',
    description: msg('Seeded particle births inside a shape. Capacity is fixed; animate Active Fraction or lifetime to change population.'),
    phase: 'init',
    inputs: [],
    outputs: [port('spawn', msg('Spawn'), 'spawn')],
    params: [
      integerParam('count', msg('Count'), 4000, 'topology', { min: 1, max: FLOCK_MAX_CAPACITY }),
      enumParam('shape', msg('Shape'), 'sphere', ['sphere', 'shell', 'box', 'disc', 'point', 'line', 'grid'], 'topology'),
      vecParam('center', msg('Center'), [0, 0, 0], 'behavior'),
      vecParam('size', msg('Size'), [80, 80, 80], 'behavior', { min: 0 }),
      numberParam('gridJitter', msg('Grid Jitter'), 0.6, 'behavior', { min: 0, max: 1, step: 0.01, advanced: true, description: msg('Grid shape: random offset per particle, in cells; breaks moire on dense canvases.') }),
      integerParam('group', msg('Group'), 0, 'topology', { min: 0, max: 7 }),
      integerParam('seed', msg('Seed'), 1, 'topology', { min: 0, max: 999_999 }),
      enumParam('birthMode', msg('Birth'), 'burst', ['burst', 'stagger'], 'topology'),
      numberParam('stagger', msg('Stagger Time'), 2, 'behavior', { min: 0, unit: 's', advanced: true }),
      numberParam('activeFraction', msg('Active Fraction'), 1, 'behavior', { min: 0, max: 1, step: 0.01 }),
      numberParam('lifetime', msg('Lifetime'), 0, 'behavior', { min: 0, unit: 's', description: msg('0 keeps particles alive forever.') }),
      numberParam('lifetimeVariance', msg('Lifetime Variance'), 0.25, 'behavior', { min: 0, max: 1, step: 0.01, advanced: true }),
      boolParam('respawn', msg('Respawn'), true, 'behavior', { advanced: true }),
      numberParam('initialSpeed', msg('Initial Speed'), 20, 'behavior', { min: 0 }),
      vecParam('direction', msg('Initial Heading'), [0, 0, 1], 'behavior', { advanced: true }),
      numberParam('spread', msg('Heading Spread'), 1, 'behavior', { min: 0, max: 1, step: 0.01, advanced: true }),
    ],
    bypass: { kind: 'mute' },
    maxInstances: FLOCK_MAX_EMITTERS,
  },
  {
    id: 'flock.merge-spawn',
    version: 1,
    label: msg('Merge Emitters'),
    category: 'population',
    description: msg('Combines several emitters into one spawn stream, in connection order.'),
    phase: 'init',
    inputs: [port('spawn', msg('Spawn'), 'spawn', { required: true, repeated: true })],
    outputs: [port('spawn', msg('Spawn'), 'spawn')],
    params: [],
    bypass: { kind: 'none' },
  },
];

export const SIMULATION_OPERATORS: FlockOperatorDescriptor[] = [
  {
    id: 'flock.simulation',
    version: 1,
    label: msg('Simulation'),
    category: 'simulation',
    description: msg('Owns the particle state. Advances a fixed source-time step and emits an immutable state sample.'),
    phase: 'step',
    inputs: [
      port('spawn', msg('Spawn'), 'spawn', { required: true }),
      port('behavior', msg('Behavior'), 'behavior'),
      port('obstacles', msg('Obstacles'), 'obstacle', { repeated: true }),
      port('boundary', msg('Boundary'), 'boundary'),
    ],
    outputs: [port('particles', msg('Particles'), 'particles')],
    params: [
      enumParam('stepRate', msg('Step Rate'), '60', [
        { value: '30', label: msg('30 Hz') },
        { value: '60', label: msg('60 Hz') },
        { value: '120', label: msg('120 Hz') },
      ], 'topology'),
      numberParam('maxSpeed', msg('Max Speed'), 45, 'behavior', { min: 0 }),
      numberParam('minSpeed', msg('Min Speed'), 8, 'behavior', { min: 0 }),
      numberParam('pace', msg('Pace'), 1, 'behavior', {
        min: 0,
        max: 4,
        step: 0.01,
        description: msg('Runs the swarm\'s motion faster or slower without changing its shape: 2 flies twice as fast, 0.5 half as fast, 0 stops it. Particles with a lifetime also age faster.'),
      }),
      numberParam('maxAcceleration', msg('Max Acceleration'), 120, 'behavior', { min: 0, advanced: true }),
      numberParam('turnRate', msg('Turn Smoothing'), 6, 'behavior', { min: 0.1, max: 60, advanced: true }),
      integerParam('neighborLimit', msg('Neighbors Sampled'), 24, 'topology', {
        min: 1,
        max: 64,
        advanced: true,
        description: msg('Target neighbor count. Dense neighborhoods are sampled with a deterministic stride instead of scanning every candidate.'),
      }),
      integerParam('cellCandidates', msg('Candidate Work Cap'), 32, 'topology', {
        min: 4,
        max: 128,
        advanced: true,
        description: msg('Caps candidates examined per particle (x8); a simulation-quality setting that changes results.'),
      }),
      boolParam('planar', msg('Planar (2D)'), false, 'behavior'),
      enumParam('planarAxis', msg('Planar Axis'), 'z', ['x', 'y', 'z'], 'behavior', { advanced: true }),
      numberParam('warmup', msg('Warm-up'), 0, 'topology', { min: 0, max: 30, unit: 's', advanced: true }),
    ],
    bypass: { kind: 'none' },
    maxInstances: 1,
  },
];
