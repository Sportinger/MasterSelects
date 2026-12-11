import { extractImageComposition } from './extractImageComposition';
import { createLegacyMotionBlurGraph, createLegacyRadialBlurGraph } from './legacyDirectionalBlurEffectGraphs';
import { createDefaultGaussianBlurGraph } from './blurEffectGraphs';
import { createLegacyContrastGraph, createLegacySaturationGraph } from './legacyColorEffectGraphs';
import { createLegacyGlowGraph } from './glowEffectGraph';
import { createEarlierEdgeDetectGraph } from './edgeDetectEffectGraph';
import { createDefaultAsciiGraph, createDefaultAsciiGhostGraph } from './asciiEffectGraph';
import { msg } from '../../i18n';

const ascii = createDefaultAsciiGraph();
const gaussian = createDefaultGaussianBlurGraph();
const glyphConsumers = [msg('Image graphs'), msg('ASCII / Glyph effects')];
/** Versioned recipes, not additional shader implementations. Resource owners stay outside each recipe. */
export const PROCESSING_COMPOSITIONS = [
  // Extracted from the original single-pass Motion/Radial recipes so the shared definitions stay byte-stable.
  extractImageComposition(createLegacyMotionBlurGraph(), {
    id: 'sampling.bounded-count', label: msg('Bounded Sample Count'),
    description: msg('Bound a sample count using explicit lower/upper inputs, preserving the existing max, comparison and selection arithmetic. Truncation remains with the reducer.'),
    members: ['samples-at-least-minimum', 'samples-over-maximum', 'count'], captureLiterals: false,
    consumers: [msg('Image graphs'), msg('Legacy saved blur graphs (Gaussian, Motion, Radial, Zoom)')],
  }),
  extractImageComposition(createLegacyRadialBlurGraph(), {
    id: 'coordinates.centered-scale.vec2', label: msg('Scale UV'),
    description: msg('Scale a direction vector and add its center, using the existing scalar broadcast and vector math.'),
    members: ['scale-vec2', 'scaled-direction', 'sample-uv'], consumers: [msg('Image graphs'), msg('Legacy saved blur graphs (Radial, Zoom)')],
  }),
  // Linear-sampling pair taps of the separable Box/Gaussian Blur: one tap reads two texels at their weighted centre.
  extractImageComposition(gaussian, {
    id: 'sampling.pair-tap-offsets', label: msg('Pair Tap Offsets'),
    description: msg('For entry k of a 2 * pairs + 1 sequence: the near and far texel offsets (2|j|-1 and 2|j| times the stride, j = k - pairs), a gate that is 0 for the centre entry and the side (-1, 0 or 1). Weight both offsets with any kernel, then merge them with Merge Pair Weights.'),
    members: ['horizontal-signed', 'horizontal-magnitude', 'horizontal-far-texel', 'horizontal-far', 'horizontal-near-texel-raw', 'horizontal-near-texel',
      'horizontal-near', 'horizontal-pair-gate', 'horizontal-magnitude-floor', 'horizontal-side'],
    inputLabels: { 'horizontal-sequence-index': msg('Sequence index'), 'pairs-value': msg('Pairs per side'), 'stride-value': msg('Texel stride') },
    outputLabels: { 'horizontal-far-value': msg('Far offset'), 'horizontal-near-value': msg('Near offset'), 'horizontal-pair-gate-value': msg('Pair gate'), 'horizontal-side-value': msg('Side') },
    consumers: [msg('Image graphs'), msg('Gaussian Blur'), msg('Box Blur')],
  }),
  extractImageComposition(gaussian, {
    id: 'sampling.pair-merge', label: msg('Merge Pair Weights'),
    description: msg('Merge two kernel weights into one linear-filtered tap: weight = near * gate + far, offset = side * weighted centre of the two offsets. Exact for any weights on texel-aligned offsets.'),
    members: ['horizontal-near-weight', 'horizontal-weight', 'horizontal-near-moment', 'horizontal-far-moment', 'horizontal-moment',
      'horizontal-safe-weight', 'horizontal-centre', 'horizontal-offset-px'],
    inputLabels: { 'horizontal-near-weight-raw-value': msg('Near weight'), 'horizontal-pair-gate-value': msg('Pair gate'), 'horizontal-far-weight-value': msg('Far weight'),
      'horizontal-near-value': msg('Near offset'), 'horizontal-far-value': msg('Far offset'), 'horizontal-side-value': msg('Side') },
    outputLabels: { 'horizontal-weight-value': msg('Weight'), 'horizontal-offset-px-value': msg('Offset (texels)') },
    consumers: [msg('Image graphs'), msg('Gaussian Blur'), msg('Box Blur')],
  }),
  // Extracted from the original Saturation/Contrast recipes so the shared definitions stay byte-stable.
  extractImageComposition(createLegacySaturationGraph(), {
    id: 'color.luma-saturation.rgb', label: msg('Saturation'),
    description: msg('Mix Rec.601 luminance with the original RGB using an explicit amount. Output is not clamped; alpha stays with the caller.'),
    members: ['luma', 'luma-rgb', 'mix'], consumers: [msg('Image graphs'), msg('Saturation/Vibrance (saved before 2026-10)')],
  }),
  extractImageComposition(createLegacyContrastGraph(), {
    id: 'color.contrast-pivot.rgb', label: msg('Contrast'),
    description: msg('Apply RGB contrast around 0.5. Output is not clamped; alpha stays with the caller.'),
    members: ['amount-rgb', 'half-rgb', 'subtract-half', 'multiply', 'add-half'], consumers: [msg('Image graphs'), msg('Contrast (saved before 2026-10)')],
  }),
  // Extracted from the original Glow recipe so the shared definition stays byte-stable.
  extractImageComposition(createLegacyGlowGraph(), {
    id: 'color.soft-bright-pass', label: msg('Bright Pass'),
    description: msg('Rec.709 luminance, smooth lower/upper threshold and RGBA scaling. Threshold edges are explicit inputs.'),
    members: ['sample-luma', 'sample-bright', 'bright-sample'], consumers: [msg('Image graphs'), msg('Glow')],
    // Graphs saved while this pass was extracted from the alpha-aware Glow recipe fed the
    // alpha-weighted sample into the multiply separately from the luminance input.
    legacyInputs: { 'sample-energy-value': [{ nodeId: 'bright-sample', portId: 'a' }] },
  }),
  extractImageComposition(createEarlierEdgeDetectGraph(), {
    id: 'color.sobel-magnitude', label: msg('Edge Strength (Taps)'),
    description: msg('Compute the Sobel magnitude from eight neighboring luminance samples, preserving the original expression order.'),
    members: ['negative-tl', 'two-l', 'gx-left-mid', 'gx-left', 'gx-tr', 'two-r', 'gx-right-mid', 'gx',
      'two-t', 'gy-top-mid', 'gy-top', 'gy-bl', 'two-b', 'gy-bottom-mid', 'gy', 'gradient', 'gradient-dot', 'magnitude'],
    consumers: [msg('Image graphs'), msg('Edge Detect')],
  }),
  extractImageComposition(ascii, {
    id: 'glyph.cell-grid', label: msg('Cell Grid'),
    description: msg('Pixel-sized glyph grid, cell indices, local coordinates and cell-center UV. Shares the existing minimum cell size and half-cell placement.'),
    members: ['safe-cell', 'safe-cell-vec2', 'grid', 'scaled-uv', 'cell-id', 'local-uv', 'half-vec2', 'sample-pixel', 'sample-uv'],
    additionalOutputs: ['safe-cell', 'safe-cell-vec2', 'grid', 'cell-id', 'half-vec2'].map(nodeId => ({ nodeId, portId: 'value' })), consumers: glyphConsumers,
    // Saved before the 1080p grid (3.2.7 and earlier) Cell Size fed the grid directly: those instances keep max(Cell Size, 2) output pixels.
    legacyInputs: { 'cell-size-value': [{ nodeId: 'safe-cell', portId: 'a' }] },
    outputLabels: { 'safe-cell-value': msg('Cell Pixels'), 'safe-cell-vec2-value': msg('Cell Pixels (XY)'), 'grid-value': msg('Cells Across'), 'cell-id-value': msg('Cell Number'),
      'half-vec2-value': msg('Half'), 'local-uv-value': msg('Position in Cell'), 'sample-uv-value': msg('Cell Center') },
  }),
  extractImageComposition(ascii, {
    id: 'glyph.tone-index', label: msg('Tone to Glyph'),
    description: msg('Optionally invert luminance, clamp below one and map into the glyph count. The tone, invert choice and glyph count are explicit inputs.'),
    members: ['inverse-tone', 'mapped-tone', 'clamped-tone', 'safe-count', 'glyph-scaled', 'glyph-index'],
    additionalOutputs: [{ nodeId: 'safe-count', portId: 'value' }], consumers: glyphConsumers,
    outputLabels: { 'glyph-index-value': msg('Glyph Index'), 'safe-count-value': msg('Glyph Count') },
  }),
  extractImageComposition(ascii, {
    id: 'glyph.atlas-alpha', label: msg('Atlas Alpha'),
    description: msg('Map a glyph index and local cell coordinates into an explicitly supplied atlas. Returns glyph coverage; font loading stays with the atlas source.'),
    members: ['safe-columns', 'safe-rows', 'column-ratio', 'atlas-row', 'row-width', 'atlas-column', 'atlas-tile',
      'atlas-inset-vec2', 'atlas-inset-end-vec2', 'clamped-local-uv', 'atlas-pixel', 'atlas-size', 'atlas-uv', 'atlas-sample', 'atlas-vec4', 'atlas-split'],
    inputLabels: { 'local-uv-value': msg('Position in Cell') }, consumers: glyphConsumers,
    // Saved before 2026-10-22 the tile was read .001–.999 (Tiny / Almost One inputs); those instances keep it:
    // their edges replace the body's half-texel inset edges into the same clamp (expandOperatorCompositions).
    legacyInputs: { 'tiny-vec2-value': [{ nodeId: 'clamped-local-uv', portId: 'min' }], 'almost-vec2-value': [{ nodeId: 'clamped-local-uv', portId: 'max' }] },
  }),
  extractImageComposition(createDefaultAsciiGhostGraph(), {
    id: 'feedback.decay-max-rgba', label: msg('Decay Trail'),
    description: msg('Componentwise max(current, previous * decay). Both frames and decay are explicit inputs; this stateless block never allocates or advances history.'),
    members: ['ghost-current', 'ghost-history-value', 'ghost-current-parts', 'ghost-history-parts', 'ghost-resolved', 'ghost-image',
      ...['x', 'y', 'z', 'w'].flatMap(channel => [`ghost-faded-${channel}`, `ghost-max-${channel}`])],
    captureLiterals: false, consumers: [msg('Image graphs'), msg('ASCII Ghost')],
  }),
];
