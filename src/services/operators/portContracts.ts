import { formatsOverlap } from '../nodeGraph/graphConnections';
export { formatsOverlap } from '../nodeGraph/graphConnections';
import type { NodePortContract } from '../../types/nodePortContract';
import type { OperatorPort, OperatorSignal } from '../../types/operatorGraph';
import { msg, msgx } from '../../i18n';

export const SIGNAL_FORMAT_LABELS: Record<string, string> = {
  'grid-points': msg('Grid cell centers'),
  'box-primitive': msg('Unit box geometry'),
  'voxel-grid': msg('Instanced boxes with a height field'),
  'scalar-field': msg('Scalar value at each cell'),
  'orbit-camera': msg('Perspective orbit camera'),
  'relief-light': msg('Ambient and directional light'),
  'decoded-frame': msg('Decoded video / still-image frame'),
  'rgba-texture': msg('2D RGBA color texture'),
  'pal-composite-864x313-rgba16f': msg('PAL composite signal · 864×313 RGBA16F'),
  'receiver-lines-313-rgba16f': msg('Receiver line analysis · 313 RGBA16F entries'),
  'analog-decoded-702x288-rgba16f': msg('Analog decoded image · 702×288 RGBA16F'),
  'nearest-seed-rgba16float': msg('Nearest-seed field · RGBA16F pixel records'),
  'uv-transform': msg('UV scale + offset (U, V)'),
  'surface-material': msg('Color texture / solid RGB + opacity'),
  'face-mesh': msg('Indexed face mesh · XYZ + UV + outline'),
  'depth-mesh': msg('Reconstructed depth mesh · XYZ + UV'),
  'stitched-mesh': msg('Stitched surface · XYZ + UV'),
  'plane-mesh': msg('Image plane · XYZ + UV'),
  'primitive-mesh': msg('Native primitive mesh · XYZ + normals'),
  'baked-geometry': msg('Saved face / depth / cable geometry'),
  'face-landmarks': msg('MediaPipe face landmarks · normalized XYZ'),
  'anchor-pairs': msg('Endpoint pairs · XYZ'),
  'relative-depth': msg('Relative inverse depth · Float32 grid'),
  'calibrated-depth': msg('Calibrated depth · Float32 grid'),
  'mesh-collider': msg('Front-surface mesh contact'),
  'force-vector': msg('Directional force · XYZ'),
  'drag-scalar': msg('Damping coefficient · scalar'),
  'rope-curves': msg('Cable polylines · XYZ'),
  'strand-curves': msg('Strand curves · XYZ per point'),
  'scene-object': msg('Renderable object / scene contribution'),
  scalar: msg('Finite scalar number'),
};

const contract = (typeLabel: string, description: string, ...formats: string[]): NodePortContract => ({ typeLabel, description, formats });
export const OPERATOR_SIGNAL_CONTRACTS: Record<OperatorSignal, NodePortContract> = {
  audio: contract(msg('Audio samples'), msg('One value per audio sample and channel. Scalar inputs broadcast without changing sample rate or channel count.'), 'audio-samples'),
  rgb: contract(msg('RGB'), msg('Source RGB channels preserving the source color encoding.'), 'source-rgb'),
  alpha: contract(msg('Alpha'), msg('Straight alpha coverage in the normalized zero-to-one range.'), 'straight-alpha'),
  mask: contract(msg('Mask'), msg('A normalized single-channel image mask.'), 'normalized-mask'),
  vec2: contract(msg('Vector 2'), msg('Two ordered scalar components.'), 'vec2'),
  vec3: contract(msg('Vector 3'), msg('Three ordered scalar components.'), 'vec3'),
  vec4: contract(msg('Vector 4'), msg('Four ordered scalar components.'), 'vec4'),
  field: contract(msg('Scalar field'), msg('A numeric value evaluated at each grid cell in one GPU pass.'), 'scalar-field'),
  'nearest-seed-field': contract(msg('Nearest-seed field'), msg('A frame-local RGBA16F field whose XY stores the nearest seed pixel, Z marks validity, and W is reserved.'), 'nearest-seed-rgba16float'),
  camera: contract(msg('Camera'), msg('Perspective orbit camera used by the relief renderer.'), 'orbit-camera'),
  light: contract(msgx('node', 'Light'), msg('Directional and ambient relief lighting.'), 'relief-light'),
  image: contract(msg('Image'), msg('Image pixels from the source or rendered output. Encoded files are decoded before entering this port.'), 'decoded-frame'),
  'uint32-texture': contract(msg('Unsigned word texture'), msg('A two-dimensional texture of exact unsigned 32-bit words.'), 'r32uint'),
  'pal-signal': contract(msg('PAL signal'), msg('Frame-local PAL composite samples with fixed signal-grid dimensions.'), 'pal-composite-864x313-rgba16f'),
  'receiver-lines': contract(msg('Receiver lines'), msg('Frame-local receiver analysis rebuilt from the connected PAL signal.'), 'receiver-lines-313-rgba16f'),
  texture: contract(msg('Texture'), msg('A sampled two-dimensional color texture. UV coordinates are supplied separately.'), 'rgba-texture'),
  uv: contract(msg('UV'), msg('Source-image sampling coordinates. Transforming UVs changes image placement on the surface, not its geometry.'), 'uv-transform'),
  material: contract(msg('Material'), msg('Surface appearance paired with geometry by a Mesh node.'), 'surface-material'),
  geometry: contract(msg('Geometry'), msg('Spatial geometry with source UV coordinates. Supported mesh representations depend on the receiving node.'), 'face-mesh', 'depth-mesh', 'stitched-mesh', 'plane-mesh', 'primitive-mesh', 'baked-geometry'),
  'primitive-mesh': contract(msg('Primitive mesh'), msg('Native triangle geometry for reusable Box, Sphere and Cylinder instances.'), 'primitive-mesh'),
  landmarks: contract(msg('Landmarks'), msg('Tracked points before triangulation. All consumers must use the same source and coordinate mapping.'), 'face-landmarks'),
  anchors: contract(msg('Anchors'), msg('Attachment points used by the cable solver.'), 'anchor-pairs'),
  depth: contract(msg('Depth'), msg('One depth value per grid sample. Relative inference must be calibrated before mesh reconstruction.'), 'relative-depth', 'calibrated-depth'),
  surface: contract(msg('Collider'), msg('A contact surface for simulation; it does not carry a rendered material.'), 'mesh-collider'),
  force: contract(msg('Force'), msg('A directional force evaluated by the connected simulation.'), 'force-vector'),
  drag: contract(msg('Drag'), msg('Velocity damping applied by the connected simulation.'), 'drag-scalar'),
  curves: contract(msg('Curves'), msg('Ordered spatial points: cable polylines or strand curves. Formats are not interchangeable.'), 'rope-curves'),
  scene: contract(msg('Scene'), msg('Geometry and appearance in a scene. A transform preserves this signal type.'), 'scene-object'),
  number: contract(msg('Number'), msg('A scalar value; it can drive a compatible numeric input.'), 'scalar'),
  boolean: contract(msg('Boolean'), msg('A strict true-or-false condition.'), 'boolean'),
};

export function getOperatorPortContract(port: OperatorPort): NodePortContract {
  return { ...OPERATOR_SIGNAL_CONTRACTS[port.type], ...port.contract };
}
export function operatorPortsCompatible(output: OperatorPort, input: OperatorPort): boolean {
  return output.type === input.type && formatsOverlap(getOperatorPortContract(output).formats, getOperatorPortContract(input).formats);
}
export function signalFormatLabel(format: string): string { return SIGNAL_FORMAT_LABELS[format] ?? format; }
