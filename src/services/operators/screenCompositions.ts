import type { OperatorDefinition } from '../../types/operatorGraph';
import { createLegacyCrtScreenGraph } from './legacyCrtScreenGraph';
import { extractImageComposition } from './extractImageComposition';
import { msg } from '../../i18n';

const crt = createLegacyCrtScreenGraph();
/** V1 contracts retain the source arithmetic/order. Time and textures are always external signals. */
export const SCREEN_COMPOSITIONS: readonly OperatorDefinition[] = [
  extractImageComposition(crt, {
    id: 'coordinates.radial-curvature.vec2', label: msg('Radial Curvature'),
    description: msg('Center UV in [-1, 1], apply the squared-radius curvature and return normalized UV. Curve and amount are explicit; clamping and sampling stay outside.'),
    members: ['two-vec2', 'one-vec2', 'uv-two', 'centered', 'radius-squared', 'radius-curve', 'distortion',
      'warp', 'warped', 'curved-half', 'half-vec2', 'curved'],
    keepLiteralInputs: ['curve'],
    inputLabels: { 'uv-uv': msg('UV'), 'curve-value': msg('Curvature'), 'amount-value': msg('Amount') },
    outputLabels: { 'curved-value': msg('Curved UV') }, consumers: [msg('Image graphs'), msg('CRT Screen')],
  }),
  extractImageComposition(crt, {
    id: 'color.rgb-stripe-mask', label: msg('Phosphor Stripes'),
    description: msg('Build repeating RGB phosphor stripes from horizontal UV and pixel width. Stripe width is bounded to at least one pixel; low/high channel levels remain explicit.'),
    members: ['safe-scale', 'pixel-x', 'mask-cell', 'mask-floor', 'mask-thirds', 'mask-third-floor', 'mask-third-triple',
      'mask-phase', 'is-red', 'is-blue', 'above-half', 'below-one-half', 'is-green', 'mask-r', 'mask-g', 'mask-b', 'mask-vector', 'mask'],
    keepLiteralInputs: ['mask-low', 'mask-high'],
    inputLabels: { 'scale-value': msg('Stripe width (px)'), 'uv-split-x': msg('UV X'), 'resolution-split-x': msg('Width (px)'),
      'mask-low-value': msg('Low level'), 'mask-high-value': msg('High level') },
    outputLabels: { 'mask-rgb': msg('RGB mask') }, consumers: [msg('Image graphs'), msg('CRT Screen')],
  }),
  extractImageComposition(crt, {
    id: 'signal.sine-gain.scalar', label: msg('Sine Wave'),
    description: msg('Compute base + amplitude * sin(phase), retaining operand order. Phase is in radians; no internal clock, frequency or clamping.'),
    members: ['scan-sine', 'scan-wave', 'scan'], captureLiterals: false,
    inputLabels: { 'scan-angle-value': msg('Phase (rad)'), 'scan-range-value': msg('Amplitude'), 'scan-base-value': msg('Base') },
    outputLabels: { 'scan-value': msg('Gain') }, consumers: [msg('Image graphs'), msg('CRT scanlines'), msg('CRT flicker')],
  }),
  extractImageComposition(crt, {
    id: 'sampling.clamped-image', label: msg('Clamped Image Sample'),
    description: msg('Clamp UV to explicit lower/upper bounds, then sample the supplied image including alpha. Uses the existing image sampler; no extra texture or render pass.'),
    members: ['clamped-uv', 'curved-sample'], captureLiterals: false,
    inputLabels: { 'curved-value': msg('UV'), 'min-vec2-value': msg('Minimum UV'), 'max-vec2-value': msg('Maximum UV'), 'frame-image': msg('Image') },
    outputLabels: { 'curved-sample-image': msg('Sampled image') }, consumers: [msg('Image graphs'), msg('CRT Screen'), msg('Glitch')],
  }),
];
