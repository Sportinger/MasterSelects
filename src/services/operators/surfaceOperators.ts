import type { OperatorDefinition, OperatorPort, OperatorSignal, OperatorParameter } from '../../types/operatorGraph';
import { msg } from '../../i18n';

const port = (id: string, type: OperatorSignal, required = false, formats?: string[], constraints?: string[]): OperatorPort =>
  ({ id, label: id[0].toUpperCase() + id.slice(1), type, required, contract: { ...(formats ? { formats } : {}), ...(constraints ? { constraints } : {}) } });
const number = (id: string, label: string, value: number, min: number, max: number, step = 0.01): OperatorParameter =>
  ({ id, label, type: 'number', default: value, min, max, step, animatable: false });
const op = (id: string, label: string, description: string, inputs: OperatorPort[], outputs: OperatorPort[], parameters: OperatorParameter[] = []): OperatorDefinition =>
  ({ id, version: 1, label, description, inputs, outputs, parameters, runtime: 'builtin', invalidates: 'simulation', addable: true });

export const SURFACE_OPERATORS: readonly OperatorDefinition[] = [
  op('geometry.face', msg('Face Mesh'), msg('Converts tracked points into geometry using face topology and source-image UVs. Tracking remains a separate input.'),
    [port('landmarks', 'landmarks', true, ['face-landmarks'], [msg('One tracked face; uses its first 468 points for face topology.')])], [port('geometry', 'geometry', false, ['face-mesh'])]),
  op('depth.calibrate', msg('Depth Calibration'), msg('Fits relative depth to reference geometry. Without a reference, normalizes it to the source-image size.'),
    [port('depth', 'depth', false, ['relative-depth']), port('reference', 'geometry', false, ['face-mesh'], [msg('Must match the tracked source used by anchors.')])], [port('depth', 'depth', false, ['calibrated-depth'])], [number('strength', msg('Depth strength'), 1, 0.1, 2)]),
  op('geometry.depth', msg('Depth Mesh'), msg('Reconstructs a UV-mapped image surface from calibrated depth. No MediaPipe dependency.'),
    [port('depth', 'depth', false, ['calibrated-depth'])], [port('geometry', 'geometry', false, ['depth-mesh'])]),
  op('geometry.merge-surface', msg('Stitch Surfaces'), msg('Cuts the primary outline from the background, joins the seam to the primary vertices and preserves source UVs.'),
    [port('primary', 'geometry', false, ['face-mesh'], [msg('Closed UV outline; primary vertex positions are preserved.')]),
      port('background', 'geometry', false, ['depth-mesh'], [msg('Depth reconstruction in the same source UV and coordinate space as Primary.')])], [port('geometry', 'geometry', false, ['stitched-mesh'])],
    [number('blendWidth', msg('Seam blend'), 0.05, 0, 0.2), number('subdivisions', msg('Subdivision'), 4, 0, 5, 1)]),
  { ...op('collision.mesh', msg('Mesh Collision'), msg('Builds a contact surface from connected geometry for the rope solver.'),
    [port('geometry', 'geometry', true, ['face-mesh', 'stitched-mesh'], [msg('Must use the same face or stitched surface as rendering.')])], [port('surface', 'surface')]), bypass: 'mute' },
];
