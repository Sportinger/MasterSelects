import type { OperatorDefinition, OperatorPort } from '../../types/operatorGraph';
import { msg } from '../../i18n';

const input = (id: string, type: OperatorPort['type'], label: string): OperatorPort => ({ id, type, label, required: true });
const node = (id: string, label: string, description: string, inputs: OperatorPort[], output: OperatorPort): OperatorDefinition => ({
  id, label, description, inputs, outputs: [output], parameters: [], version: 1, invalidates: 'appearance',
  runtime: 'builtin', state: 'stateless', fusion: 'inline', consumers: ['image'], implementation: 'shared', addable: true,
});

/** Motion data uses signed RG UV/second, B confidence, A validity. It is a
 * numeric image field, not display RGB. No decoder or playback state is implicit. */
export const MOTION_IMAGE_OPERATORS: readonly OperatorDefinition[] = [
  { ...node('image.source-motion', msg('Source Motion'),
    msg('Forward motion at the connected source delay. DIS cached source pairs uses adjacent original PTS, a GPU pyramid and backward consistency; the interval input applies only to the local estimator. RG = UV per delay-second, B = confidence, A = validity. Requires a source video.'),
    [input('uv', 'vec2', msg('UV')), input('delay', 'number', msg('Delay (s)')), input('interval', 'number', msg('Analysis interval (s)'))],
    { id: 'image', type: 'image', label: msg('Motion field') }),
    parameters: [
      { id: 'denseInverseSearch', label: msg('DIS cached source pairs'), type: 'boolean', default: false },
      { id: 'stabilize', label: msg('Source stabilization'), type: 'boolean', default: false },
      { id: 'required', label: msg('Wait for analysis'), type: 'boolean', default: false },
      { id: 'lookback', label: msg('History (s)'), type: 'number', default: 4, min: 0, max: 6000, step: .01 },
      { id: 'timeFactor', label: msg('Time factor'), type: 'number', default: 1, min: 1, max: 100, step: .1 },
    ] },
  node('image.optical-flow', msg('Optical Flow'),
    msg('Estimates reference-to-target motion from two explicit images. RG = UV/second, B = confidence, A = validity. Delta is target time minus reference time; zero is invalid. Local estimates can fail on occlusions or large motion.'),
    [input('reference', 'image', msg('Reference')), input('target', 'image', msg('Target')), input('delta', 'number', msg('Time interval (s)'))],
    { id: 'image', type: 'image', label: msg('Motion field') }),
  node('motion.temporal-deformation', msg('Temporal Deformation'),
    msg('Estimates local Slit Scan stretch from forward UV/second motion and the delay gradient in seconds per output pixel. X = maximum stretch, Y = minimum stretch, Z = confidence, W = signed determinant. Identity is (1,1).'),
    [input('motion', 'image', msg('Motion field')), input('gradient', 'vec2', msg('Delay gradient')), input('resolution', 'vec2', msg('Resolution'))],
    { id: 'value', type: 'vec4', label: msg('Deformation') }),
  node('image.motion-consistency', msg('Motion Confidence'),
    msg('Combines nearby motion vectors using confidence and spatial weights. Disagreement reduces confidence before deformation is measured. Radius is a fraction of the longest image edge; zero preserves the field.'),
    [input('image', 'image', msg('Motion field')), input('radius', 'number', msg('Region radius'))],
    { id: 'image', type: 'image', label: msg('Consistent motion') }),
  node('image.directional-smooth', msg('Directional Smooth'),
    msg('Nine symmetric weighted image samples along a pixel-space direction. Radius is in output pixels, mask controls strength. Zero radius/mask preserves the input.'),
    [input('image', 'image', msg('Image')), input('direction', 'vec2', msg('Direction')), input('radius', 'number', msg('Radius (px)')), input('mask', 'number', msg('Mask'))],
    { id: 'image', type: 'image', label: msg('Image') }),
  node('image.mask-overlay', msg('Mask Overlay'),
    msg('Overlays a color with mask-weighted opacity while preserving image alpha. This reusable node renders in exports too; preview-only ownership must disable its mask for export.'),
    [input('image', 'image', msg('Image')), input('mask', 'number', msg('Mask')), input('color', 'rgb', msg('Color')), input('opacity', 'number', msg('Opacity'))],
    { id: 'image', type: 'image', label: msg('Image') }),
];
