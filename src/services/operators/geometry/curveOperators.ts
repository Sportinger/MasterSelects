import { CURVE_WAKE_OPERATOR } from './curveWake';
import { CURVE_LABEL_OPERATOR } from './curveLabels';
import type { OperatorDefinition, OperatorParameter, OperatorPort } from '../../../types/operatorGraph';
import { WEAVE_OPERATORS } from './weaveOperators';
import { FIELD_OPERATORS } from './fieldOperators';
import { CLOTH_OPERATORS } from './clothOperators';
import { KNOT_OPERATORS } from './knotOperators';
import { ROD_OPERATORS } from './rodOperators';
import { FIBER_MATERIAL_OPERATORS } from './fiberMaterialOperators';
import { STRAND_CURVES_FORMAT } from './curveFormat';
import { KNIT_CYCLE_OPERATORS } from './knitCycleOperators';
import { KNIT_PASSAGE_OPERATORS } from './knitPassageOperators';
import { msg } from '../../../i18n';

/**
 * General curve geometry operators. Curves flow between generators and modifiers;
 * number/vector inputs of a modifier are evaluated once per curve point, exactly
 * like image math is evaluated once per pixel (see fields/pointwiseLowering).
 */
export { STRAND_CURVES_FORMAT };
const curves = (id = 'curves', required = false): OperatorPort =>
  ({ id, label: msg('Curves'), type: 'curves', required, contract: { formats: [STRAND_CURVES_FORMAT] } });
const number = (id: string, label: string, value: number, min: number, max: number, step = 0.01, animatable = true): OperatorParameter =>
  ({ id, label, type: 'number', default: value, min, max, step, animatable });
const axis = (value: 'x' | 'y' | 'z'): OperatorParameter => ({ id: 'axis', label: msg('Axis'), type: 'select', default: value,
  options: [{ value: 'x', label: msg('X') }, { value: 'y', label: msg('Y') }, { value: 'z', label: msg('Z') }] });
const operator = (id: string, label: string, description: string, inputs: OperatorPort[], outputs: OperatorPort[],
  parameters: OperatorParameter[] = [], options: Partial<OperatorDefinition> = {}): OperatorDefinition =>
  ({ id, version: 1, label, description, inputs, outputs, parameters, invalidates: 'appearance', runtime: 'builtin',
    state: 'stateless', addable: true, implementation: 'shared', consumers: ['Weave'], ...options });

export const CURVE_POINT_LIMIT = 1_048_576;
export const CURVE_STRAND_LIMIT = 65_536;

export const CURVE_OPERATORS: readonly OperatorDefinition[] = [
  CURVE_LABEL_OPERATOR,
  CURVE_WAKE_OPERATOR,
  operator('geometry.curve-line', msg('Curve Line'), msg('Creates one straight curve of evenly spaced points centered on the origin; Points sets the resolution.'),
    [], [curves()], [number('points', msg('Points'), 2000, 2, 65_536, 1, false), number('length', msg('Length'), 2, 0, 100), axis('z')]),
  operator('geometry.strand-array', msg('Strand Array'), msg('Repeats every incoming curve Count times, spaced evenly along Axis and centered on the original.'),
    [curves('curves', true)], [curves()], [number('count', msg('Count'), 8, 1, 4096, 1, false), number('spacing', msg('Spacing'), 0.12, 0, 100), axis('x')],
    { bypass: 'passthrough' }),
  operator('geometry.set-position', msg('Set Position'), msg('Moves each curve point: a connected Position replaces it, then a connected Offset is added. Inputs are evaluated per point.'),
    [curves('curves', true), { id: 'position', label: msg('Position'), type: 'vec3' }, { id: 'offset', label: msg('Offset'), type: 'vec3' }], [curves()], [],
    { bypass: 'passthrough' }),
  operator('geometry.curve-contact', msg('Curve Contact'), msg('Separates overlapping yarn capsules after animated deformations. Radius is the outer contact radius and follows an upstream Yarn Profile radius scale. More iterations reduce residual overlaps. Strength fades the correction; zero skips all contact work. Connect a uniform value or clock envelope, not a per-point field. Place after all position modifiers. Frame-local correction, without temporal friction; decorative flyaways are not collision bodies. Supports up to 16384 active points.'),
    [curves('curves', true), { id: 'strength', label: msg('Strength'), type: 'number' }], [curves()], [number('radius', msg('Contact Radius'), 0.02, 0.0005, 10, 0.001), number('strength', msg('Strength'), 1, 0, 1),
      number('iterations', msg('Iterations'), 24, 1, 128, 1, false), number('smoothing', msg('Correction Smoothing'), 0.35, 0, 1)],
    { bypass: 'passthrough' }),
  operator('geometry.curve-flow', msg('Closed Curve Flow'), msg('Moves material points along an existing closed path. Unlike forming new loops, the stitch path stays fixed while yarn and its colors circulate. Requires a repeated endpoint; linearly resamples positions and radius scales. Flow Units selects legacy point-index turns or actual curve-local distance. Distance mode maintains travel speed through uneven sample spacing and different loop lengths; changing shape can still move points independently of circulation.'),
    [curves('curves', true), { id: 'time', label: msg('Motion Seconds'), type: 'number' }], [curves()], [{ id: 'units', label: msg('Flow Units'), type: 'select', default: 'turns', options: [
      { value: 'turns', label: msg('Turns (point indices)') }, { value: 'distance', label: msg('Curve Distance') }] },
      number('speed', msg('Travel per Second'), 0.05, -10, 10, 0.01),
      number('phase', msg('Travel Offset'), 0, -1000, 1000, 0.01)], { bypass: 'passthrough' }),
  operator('geometry.close-curve', msg('Close Curve'), msg('Connects each open strand end back to its own start through a smooth return bow. Offset places the back of the bow relative to the endpoint midpoint. Place before Rod Simulation for a physically closed rope. This closes the geometry; it does not loop the animation.'),
    [curves('curves', true)], [curves()], [
      { id: 'offset', label: msg('Return Offset'), type: 'vector', default: [0, 0, -1], animatable: false },
      number('handle', msg('End Handles'), 0.4, 0, 100, 0.01, false),
      number('points', msg('Return Points'), 96, 8, 4096, 1, false)], { bypass: 'passthrough' }),
  operator('geometry.position', msg('Position'), msg('The current position of each curve point, evaluated where a modifier reads it.'),
    [], [{ id: 'position', label: msg('Position'), type: 'vec3' }]),
  operator('geometry.clip-time', msg('Clip Time'), msg('Seconds of source time of the clip that hosts the effect: 0 where the clip starts, continuing across splits. Cloth runs on the same clock.'),
    [], [{ id: 'value', label: msg('Seconds'), type: 'number' }]),
  operator('geometry.motion-time', msg('Motion Time'), msg('Integrated source-time clock: starts at rest, smoothly reaches normal speed after Acceleration, then slows to rest during Deceleration before Duration. Connect only to motion that should ease; other clocks stay independent. Frozen outside the interval; scrubbing and export are deterministic. Acceleration and Deceleration must not overlap. Optional Direction Turn slows Motion Seconds through zero at the middle of Turn Duration, then runs backwards. Turn Start -1 disables it. The turn must finish within Duration. Loop Phase always advances monotonically from 0 to 1, independently of the turn: multiply it by whole turns for a periodic loop without rewinding its seam. Final Stillness 2–4 makes the end of deceleration progressively quieter without changing the acceleration or the stopping time. Minimum Speed sets an optional fraction of normal speed at both ends (0 means full rest), while Loop Phase still closes at 1. This sets parameter travel, not world-space speed along changing curve lengths.'),
    [], [{ id: 'value', label: msg('Motion Seconds'), type: 'number' }, { id: 'phase', label: msg('Loop Phase (0–1)'), type: 'number' }], [
      number('duration', msg('Duration'), 59, 0.001, 36000, 0.01),
      number('attack', msg('Acceleration'), 5, 0, 36000, 0.01),
      number('release', msg('Deceleration'), 5, 0, 36000, 0.01),
      number('stopPower', msg('Final Stillness'), 1, 1, 4, 1, false),
      number('minimumSpeed', msg('Minimum Speed'), 0, 0, 1, 0.001, false),
      number('turnStart', msg('Turn Start (-1 off)'), -1, -1, 36000, 0.1, false),
      number('turnDuration', msg('Turn Duration'), 1, 0.001, 36000, 0.1, false)]),
  operator('geometry.curve-info', msg('Curve Info'), msg('Per-point curve data: Curve Param runs from 0 to 1 along each curve; indices count from 0.'),
    [], [{ id: 'u', label: msg('Curve Param'), type: 'number' }, { id: 'point', label: msg('Point Index'), type: 'number' },
      { id: 'strand', label: msg('Strand Index'), type: 'number' }, { id: 'points', label: msg('Point Count'), type: 'number' },
      { id: 'strands', label: msg('Strand Count'), type: 'number' }]),
  operator('geometry.yarn-profile', msg('Yarn Profile'), msg('Turns each curve into a twisted yarn of plies and fibers at render time; twist follows curve length, so animating Radius never spins it. Surface Feed moves the ply, fiber and flyaway detail along arc length in units per source second; positive follows curve order. It does not move the centerline, advect color fields, or simulate tension.'),
    [curves('curves', true), { id: 'radius', label: msg('Radius Scale'), type: 'number' }], [curves()],
    [number('plies', msg('Plies'), 3, 1, 8, 1, false), number('fibers', msg('Fibers per Ply'), 7, 1, 32, 1, false),
      number('radius', msg('Radius'), 0.03, 0, 10, 0.001), number('plyTwist', msg('Ply Twist'), 5, -500, 500, 0.1),
      number('fiberTwist', msg('Fiber Twist'), -11, -2000, 2000, 0.1),
      number('feedSpeed', msg('Surface Feed'), 0, -10, 10, 0.01)],
    { bypass: 'passthrough' }),
  operator('geometry.flyaways', msg('Flyaways'), msg('Lets single fibers of a Yarn Profile leave the yarn at random places: loops arc out and return, free ends stick out and stop. Drawn at render time.'),
    [curves('curves', true)], [curves()],
    [number('density', msg('Density'), 3, 0, 200, 0.1), number('length', msg('Length'), 0.08, 0.001, 10, 0.001),
      number('lift', msg('Lift'), 2.5, 0, 50, 0.1), number('hair', msg('Free Ends'), 0.35, 0, 1, 0.01),
      number('seed', msg('Seed'), 0, 0, 9999, 1, false)],
    { bypass: 'passthrough' }),
  operator('geometry.thread-along', msg('Thread Along'), msg('Pulls each curve in along its own path behind a tip that arcs up by Lift and settles behind it. Ahead of the tip the curve is hidden, or with Ahead set to Trail it streams from the tip along Trail Direction as a loose thread. Progress runs from 0 to 1 (per point when connected); Stagger starts later curves later.'),
    [curves('curves', true), { id: 'progress', label: msg('Progress'), type: 'number' }], [curves()],
    [number('progress', msg('Progress'), 1, 0, 1, 0.001), number('stagger', msg('Stagger'), 0.5, 0, 0.99, 0.01),
      number('lift', msg('Lift'), 0.06, 0, 10, 0.001), number('liftLength', msg('Lift Length'), 0.2, 0.001, 100, 0.001),
      number('settle', msg('Settle'), 1.2, 0, 20, 0.01),
      { id: 'ahead', label: msg('Ahead'), type: 'select', default: 'hide', animatable: false,
        options: [{ value: 'hide', label: msg('Hide') }, { value: 'trail', label: msg('Trail') }] },
      { id: 'trail', label: msg('Trail Direction'), type: 'vector', default: [0, 1, 0.5] }],
    { bypass: 'passthrough' }),
  operator('geometry.extend', msg('Extend'), msg('Continues every curve straight beyond both ends along its end direction by Length, with Points per End new points, so threads run on out of frame and can be pulled from there. Rings open at their seam.'),
    [curves('curves', true)], [curves()],
    [number('length', msg('Length'), 1, 0, 100, 0.01, false), number('points', msg('Points per End'), 64, 1, 4096, 1, false)],
    { bypass: 'passthrough' }),
  ...KNOT_OPERATORS,
  ...WEAVE_OPERATORS,
  ...FIELD_OPERATORS,
  ...CLOTH_OPERATORS,
  ...ROD_OPERATORS,
  ...FIBER_MATERIAL_OPERATORS,
  ...KNIT_CYCLE_OPERATORS,
  ...KNIT_PASSAGE_OPERATORS,
  operator('render.strands', msg('Strand Render'), msg('Draws the connected curves as thin strands in the shared 3D scene. Color applies when no Fiber Material comes before it; Subdivision sets the linear pieces per curve segment for the path tracer.'),
    [curves('curves', true), { id: 'color', label: msg('Color'), type: 'vec3' }], [{ id: 'scene', label: msg('Scene'), type: 'scene' }],
    [number('width', msg('Width'), 0.004, 0, 1, 0.0005), { id: 'color', label: msg('Color'), type: 'color', default: '#e8e2d6', animatable: true },
      { id: 'antialiasing', label: msg('Antialiasing'), type: 'select', default: 'hashed', animatable: false,
        options: [{ value: 'hashed', label: msg('Hashed') }, { value: 'coverage4x', label: msg('4x Coverage') }, { value: 'analytic', label: msg('Analytic') }] },
      number('subdivision', msg('Subdivision'), 2, 1, 16, 1, false)],
    { bypass: 'mute' }),
];

const CURVE_OPERATOR_IDS = new Set(CURVE_OPERATORS.map(item => item.id));
export const isCurveOperator = (id: string) => CURVE_OPERATOR_IDS.has(id);
