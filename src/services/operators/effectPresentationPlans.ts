import type { BoundOperatorNode, EffectOperatorGraph } from '../../types/operatorGraph';
import { mirrorPixelPresentationPlan } from './mirrorPixelPresentation';
import { FILM_PRISM_SPECTRUM } from '../../effects/analog/filmPrismLimits';
import { createLegacyCrtScreenGraph } from './legacyCrtScreenGraph';
import { analogDisplayPortLabels } from './analogDisplayResolveGraph';
import { acuarelaPresentationPlan } from './acuarelaPresentation';
import { linesLookPresentationPlan } from './linesLookPresentation';
import { rom1PresentationPlan } from './rom1Presentation';
import { msg } from '../../i18n';

export interface EffectPresentationPlan {
  labels: Record<string, string>;
  stage: (node: BoundOperatorNode) => string;
  /** What a node's output carries, by node id (its value output) or `id:port`: the output port is
   * named so, and folder ports it feeds read "Sigma" instead of "Maximum: Value". */
  portLabels?: Record<string, string>;
  /** What an input receives, by `id:port`, where the operator's own names (X, Y, Z) say nothing. */
  inputLabels?: Record<string, string>;
  /** Port labels apply only to graphs this accepts (an effect id can carry more than one recipe). */
  portLabelsApply?: (graph: Pick<EffectOperatorGraph, 'nodes'>) => boolean;
  /** Stages that get their folder even with a single card (a lone control still sits in Parameters). */
  singleCardStages?: readonly string[];
}
const includes = (list: string, id: string) => list.split(' ').includes(id);
/** A clamped parameter's output carries the parameter, not "Clamp: Value". */
const clampLabels = (labels: Record<string, string>) => Object.fromEntries(Object.entries(labels).map(([id, label]) => [`${id}-clamped`, label]));
export const GLYPH_PRESENTATION_EFFECTS = new Set(['ascii', 'number-field', 'grid-glyph', 'pixel-code', 'word-mosaic',
  'glyph-matrix', 'data-hatch', 'brand-generator', 'stitch-poster', 'dither-text', 'symbol-matrix', 'pixel-dither',
  'retro-matrix', 'capsule-cloud', 'ui-collage', 'matrix', 'ascii-ghost', 'inscribe', 'contour-type']);
/** Glyph looks that move with the playhead (Speed, Roll). */
const GLYPH_MOVING_EFFECTS = new Set(['glyph-matrix', 'data-hatch', 'dither-text', 'symbol-matrix', 'pixel-dither', 'retro-matrix',
  'capsule-cloud', 'ui-collage', 'matrix', 'ascii-ghost']);
/** Pointwise color effects whose graphs predate the 2026-10 recipes (and the saved original color graphs). */
const COLORS = new Set(['brightness', 'contrast', 'saturation', 'exposure', 'levels', 'temperature', 'vibrance', 'threshold', 'posterize', 'invert']);
const COLOR_RECIPES = new Set(['brightness', 'contrast', 'saturation', 'exposure', 'levels', 'hue-shift', 'temperature', 'vibrance']);
/** Original color graphs: everything is processing except the final clamp and recombine. */
export const ORIGINAL_COLOR_PRESENTATION: EffectPresentationPlan = {
  labels: { processing: msg('Color Processing'), finish: msg('Clamp & Alpha') },
  stage: ({ id }) => includes('clamp combine image', id) ? 'finish' : 'processing',
};
/** Stages of the rebuilt color recipes (node id prefixes, see colorEffectGraphs.ts); only applied to the unedited recipe. */
const COLOR_STAGES: readonly [RegExp, string, string][] = [
  [/-clamped$/, 'controls', msg('Parameters')], [/^(clamp|combine|image)(-|$)/, 'finish', msg('Clamp & Alpha')],
  [/^input(-|$)/, 'input', msg('Input 0–1')], [/^curve(-|$)/, 'curve', msg('Tone Curve')], [/^light-/, 'light', msg('Linear Light')],
  [/^gain-/, 'gain', msg('White Balance Gains')], [/^tone-|^offset-rgb$/, 'tone', msg('Offset & Gamma')], [/^weight(-|$)/, 'weight', msg('Muted-Colour Weight')],
  [/^measure-/, 'measure', msg('Hue & Saturation')], [/^skin-/, 'skin', msg('Skin Protection')], [/^gamut-/, 'gamut', msg('Gamut-Safe Saturation')], [/^(range|remap)(-|$)|^inputBlack-rgb$/, 'remap', msg('Input Black & White')],
  [/^gamma-/, 'gamma', msg('Gamma')], [/^output-range$|^output(Black|White)-rgb$/, 'output', msg('Output Range')], [/^hue-/, 'hue', msg('Hue Rotation')],
];
/** What the inner values of the color recipes carry (bound parameters name themselves after their clamp). */
const COLOR_PORTS = { input: msg('RGB 0–1'), 'amount-steepness': msg('Steepness'), 'amount-flatten': msg('Flatten'), flatten: msg('Flattened RGB'), 'light-linear': msg('Linear RGB'), 'light-encoded': msg('sRGB'), 'tone-gamma': msg('Toned RGB'),
  'measure-hsv-split:x': msg('Hue (HSV)'), 'measure-hsv-split:y': msg('Saturation'), 'measure-hsv-split:z': msg('Value (HSV)'), 'skin-match': msg('Skin Hue Match'), 'skin-kept': msg('Skin Weight'), 'weight-saturation': msg('Mix Amount'),
  'hue-lch-split:x': msg('Lightness'), 'hue-lch-split:y': msg('Chroma'), 'hue-lch-split:z': msg('Hue'), 'hue-rgb': msg('Rotated RGB'),
  'gain-balanced': msg('Balanced Gains'), 'range-safe': msg('Input Range'), 'remap-clamp': msg('Normalized RGB'), 'gamma-curve': msg('Curved RGB'), 'output-range': msg('Levels RGB') };
const REDUCE = 'reduce weight-vec4 average blurred';
const BLUR_PORTS = { 'source-cache': msg('Premultiplied Source'), 'radius-px': msg('Radius (px)'), 'pixel-scale': msg('Pixel Scale') };
const SEPARABLE_PORTS = { ...BLUR_PORTS, sigma: msg('Sigma'), reach: msg('Reach'), pairs: msg('Pairs'), stride: msg('Stride'), 'tap-count': msg('Tap Count'),
  'horizontal-cache': msg('Horizontal Pass'), 'vertical-image': msg('Vertical Pass'), 'result:image': msg('Blurred Image'),
  'horizontal-sequence:index': msg('Tap Index'), 'vertical-sequence:index': msg('Tap Index'), 'horizontal-sample-uv': msg('Read Position'),
  'vertical-sample-uv': msg('Read Position') };
const DIRECTIONAL_PORTS = { ...BLUR_PORTS, 'amount-positive': msg('Amount ≥ 0'), direction: msg('Direction'), 'half-length': msg('Half Length'), 'range-start': msg('Range Start'),
  'range-length': msg('Range Length'), longest: msg('Longest Range'), 'longest-px': msg('Longest (px)'), center: msg('Centre (px)'), 'center-uv': msg('Centre'),
  'is-spin': msg('Is Spin'), farthest: msg('Farthest (px)'), 'coarse-count': msg('Coarse Taps'), step: msg('Box Length'), 'fine-cache': msg('Short Boxes'),
  'coarse-image': msg('Coarse Average'), 'result:image': msg('Blurred Image'), 'fine-sequence:index': msg('Fine Tap'), 'coarse-sequence:index': msg('Coarse Tap'),
  'taper-t': msg('Position t'), taper: msg('Taper'), 'covered-weight': msg('Box Weight'), 'coarse-weight': msg('Tap Weight'), 'coarse-count-here': msg('Taps Here'),
  'coarse-sample:image': msg('Coarse Sample'), 'radial-log-scale': msg('Zoom Range'), 'radial-longest': msg('Longest Zoom'), 'spin-arc': msg('Spin Arc'),
  'spin-start': msg('Spin Start'), 'zoom-end-scale': msg('End Scale'), 'fine-half-cells': msg('Half Box (cells)'), 'fine-pairs': msg('Tap Pairs'), 'fine-count': msg('Fine Taps'),
  'fine-slot': msg('Slot'), 'fine-ring': msg('Ring'), 'fine-covered': msg('Covered Share'), 'fine-tap-weight': msg('Fine Weight'), 'fine-u': msg('Read Offset') };
const UV_DISTORT_PORTS = { 'source-cache': msg('Premultiplied Source'), 'edge-uv': msg('Sample UV'), 'result:image': msg('Distorted Image'),
  'space-center': msg('Centre'), 'space-scale': msg('Shape Scale'), 'space-p': msg('Offset'), 'space-r': msg('Distance / Radius'), 'one-vec2': '(1, 1)',
  'bulge-scale': msg('Lens Scale'), 'bulge-moved': msg('Moved Offset'), 'twirl-angle': msg('Turn Angle'), 'twirl-moved': msg('Moved Offset'),
  'space-sample-uv': msg('Read Position'), 'wave-sample-uv': msg('Read Position'), phase: msg('Phase') };
// Twirl and Wave read plain words on their folder ports: '(1, 1)' said nothing, 'Distance / Radius' was cut off on the cards.
const PLAIN_UV_DISTORT_PORTS = { ...UV_DISTORT_PORTS, 'space-r': msg('Radius Share'), 'one-vec2': msg('One Vector'), phase: msg('Wave Phase') };

// What the outputs that cross into Chroma Key's Spill folder carry (the docs' Spill recipe shows the same names).
const CHROMA_KEY_PORTS = { 'unmix-color': msg('Color'), 'screen-channel': msg('Screen Channel'), 'screen-other-channels': msg('Other Channels'),
  'screen-found': msg('Screen Found'), 'spill-primary': msg('Screen Level'), 'spill-other': msg('Stronger Other'), 'spill-other-sum': msg('Other Sum'),
  'spill-other-mean': msg('Other Mean'), 'spill-is-gentle': msg('Is Gentle'), 'spill-limit': msg('Limit'), 'spill-strength': msg('Strength'), 'spill-excess': msg('Excess'),
  // What crosses between the keyer's folders, so its overview reads as one path.
  'screen-rgb': msg('Screen Color'), 'screen-key-primary': msg('Screen Level'), 'screen-safe-difference': msg('Difference'), 'screen-purity': msg('Screen Purity'),
  'matte-source-split:alpha': msg('Source Alpha'), 'matte-source-positive': msg('Source Color'), 'matte-source-primary': msg('Source Level'), 'matte-clipped': msg('Matte'),
  'edge-source-alpha': msg('Source Alpha'), 'edge-negative-sharpness': msg('−Sharpness'), 'edge-key-cache': msg('Keyed Matte'), 'edge-shrunk-cache': msg('Shrunk Matte'),
  'edge-matte': msg('Edge Matte'), 'spill-despilled': msg('Despilled Color'), 'spill-alpha': msg('Alpha'),
  // Short enough for the overview cards: the kernel sizes' operator names were cut off.
  'kernel-shrink-sigma': msg('Sigma'), 'kernel-shrink-side': msg('Side Taps'), 'kernel-shrink-stride': msg('Stride'),
  'kernel-shrink-count': msg('Taps'), 'kernel-soften-sigma': msg('Sigma'), 'kernel-soften-side': msg('Side Taps'), 'kernel-soften-stride': msg('Stride'),
  'kernel-soften-count': msg('Taps'), 'kernel-shrink-used': msg('Shrink Used') };
// What crosses between the glyph engine's folders: the cell, its colour and tone, the glyph and its coverage.
const GLYPH_PORTS = { 'safe-cell': msg('Cell Pixels'), 'safe-cell-vec2': msg('Cell Pixels (XY)'), 'safe-cell-frame-scale': msg('Frame Scale'), grid: msg('Cells Across'),
  'scaled-uv': msg('Grid Position'), 'cell-id': msg('Cell Number'), 'local-uv': msg('Position in Cell'), luminance: msg('Luminance'), 'blackLevel-clamped': msg('Black Level'), 'sample-uv': msg('Cell Center'), 'source-split:rgb': msg('Cell Color'),
  'source-split:alpha': msg('Cell Alpha'), tone: msg('Tone'), 'glyph-index': msg('Glyph Index'), 'wrapped-index': msg('Glyph Index'), 'rolled-index': msg('Glyph Index'), 'safe-count': msg('Glyph Count'), 'atlas-split:w': msg('Glyph Coverage'),
  duotone: msg('Duotone'), ink: msg('Ink'), background: msg('Dark Ground'), 'background-lift': msg('Ground'), 'glyph-result': msg('Glyph Cell'), mixed: msg('Faded Color'),
  'mixed-alpha': msg('Faded Alpha'), 'original-premultiplied': msg('Original Premultiplied'), 'look-premultiplied': msg('Glyph Premultiplied'),
  'mixed-premultiplied': msg('Faded Premultiplied'), 'mixed-safe-alpha': msg('Faded Alpha'), 'original-alpha': msg('Original Alpha'), 'cell-alpha': msg('Cell Alpha'), 'original-split:rgb': msg('Original Color'), 'original-split:alpha': msg('Original Alpha') };
/** Grid Glyph: the ruled lines on the cell borders and the coverage they leave for the ink. */
const GRID_LINE_PORTS = { 'grid-line-wanted': msg('Wanted Line'), 'grid-line-cap': msg('Line Cap'), 'grid-line-pixels': msg('Line Pixels'), 'grid-half-width': msg('Half Line'), 'grid-line-reach': msg('Line Reach'), 'grid-line-most': msg('Most Coverage'),
  'grid-local-pixels': msg('Pixel in Cell'), 'grid-from-line-x': msg('From Line'), 'grid-from-line-y': msg('From Line'), 'grid-line-distance-x': msg('Distance Across'), 'grid-line-distance-y': msg('Distance Down'), 'grid-cover-x': msg('Column Line'), 'grid-cover-y': msg('Row Line'),
  'grid-line': msg('Line Coverage'), 'grid-alpha': msg('Ruled Coverage') };
/** Number Field: the colour step of every cell (Steps) and the flat colour it gives. */
const NUMBER_FIELD_PORTS = { 'tone-steps-rounded': msg('Whole Steps'), 'steps-clamped': msg('Step Count'), 'tone-steps-last': msg('Last Step'), 'quantized-tone-scaled': msg('Tone × Steps'),
  'quantized-tone-floor': msg('Band'), 'quantized-tone-band': msg('Step Number'), 'quantized-tone': msg('Step Tone'), 'number-ink': msg('Step Color'), 'background-coverage': msg('Coverage'), 'number-mark': msg('Glyph Cell') };
/** Pixel Code: the random draw inside each cell's Scramble window, and its Shadow-to-Highlight ink. */
const PIXEL_CODE_PORTS = { 'glyph-index': msg('Tone Glyph'), 'index-cell-random': msg('Cell Random'), 'index-draw': msg('Random × Window'), 'index-offset': msg('Draw'),
  'index-window': msg('Window'), 'index-window-start': msg('Window Start'), 'shifted-index': msg('Step'), 'index-window-wrapped': msg('Place in Window'), 'rolled-index': msg('Glyph Index'),
  'index-roll-lit': msg('Lit'), 'index-roll-levelled': msg('Black Level Set'), 'index-roll-dark': msg('Dark Scramble'), 'index-roll-cell': msg('Cell Scramble'),
  'code-shadow-rgb': msg('Shadow'), 'code-highlight-rgb': msg('Highlight'), 'code-color': msg('Code Color'), 'background-coverage': msg('Coverage'), 'code-mark': msg('Glyph Cell') };
/** Retro Matrix: its scroll, text, Phosphor ink and scanlines. */
const RETRO_PORTS = { 'scroll-rows': msg('Scroll'), 'scroll-turns': msg('Turns'), 'scroll-wrapped': msg('Wrapped Scroll'), 'scroll-vector': msg('Scroll Offset'), 'scrolled-uv': msg('Scrolled Grid'),
  'index-text-turns': msg('Text Turns'), 'index-text-line': msg('Text Line'), 'index-text-cell': msg('Text Cell'), 'index-text-random': msg('Text Random'),
  'retro-scan-scroll': msg('Scroll Lines'), 'retro-scan-scroll-phase': msg('Scroll Phase'), 'retro-scan-phase': msg('Line Phase'),
  'retro-phosphor-rgb': msg('Phosphor'), 'background-coverage': msg('Coverage'), 'retro-ink': msg('Ink'), 'retro-tone-amount': msg('Brightness'), 'retro-lit': msg('Lit Ink'), 'retro-scan-ratio': msg('Lines per Row'),
  'retro-scan-pitch': msg('Line Pitch'), 'retro-scan-lines': msg('Lines'), 'retro-scan-dip': msg('Line Dip'), 'retro-scan-fade': msg('Line Fade'), 'retro-scan-faded': msg('Faded Dip'),
  'retro-scan': msg('Scanline'), 'retro-scanned': msg('Glyph Cell') };
/** Matrix Rain: its falling drops (Rain) and the lit rain ink. */
const MATRIX_RAIN_PORTS = { 'rain-ground-tone': msg('Glow'), 'background-tone': msg('Background Glow'), 'ground-a-centre': msg('Tap'),
  'ground-stretched': msg('Stretched'), 'rain-smooth-fade': msg('Smooth Fade'), 'rain-smooth-behind': msg('Smooth Behind'), 'rain-pixel-row': msg('Pixel Row'), 'ground-a-offset': msg('Tap Offset'), 'black-span': msg('Black Span'), 'half-vec2': msg('Half Cell'), 'rain-tone-curve': msg('Tone²'), 'rain-head-flash': msg('Head Light'), 'rain-head-shown': msg('Head Shown'), 'rain-head-light': msg('Lit Head'),
  'rain-lit-trail': msg('Trail Light'), 'ground-luminance': msg('Soft Luminance'), 'ground-tone': msg('Soft Tone'), 'ground-upper': msg('Upper Pair'), 'ground-lower': msg('Lower Pair'), 'rain-pace-random': msg('Pace Random'), 'rain-gap-random': msg('Gap Random'), 'rain-phase-random': msg('Phase Random'),
  'rain-rate': msg('Fall Rate'), 'rain-spacing': msg('Drop Spacing'), 'rain-fallen': msg('Fallen'), 'rain-ahead': msg('Ahead'), 'rain-drops': msg('Drop Phase'),
  'rain-drop-place': msg('Drop Place'), 'rain-behind': msg('Behind'), 'rain-trail-rows': msg('Trail Rows'), 'rain-tail': msg('Tail'), 'rain-fade': msg('Fade'), 'rain-head': msg('Head'),
  'rain-rgb': msg('Rain Color'), 'rain-white-rgb': msg('White'), 'rain-head-color': msg('Head Color'), 'rain-tone-light': msg('Brightness'), 'rain-light': msg('Light'), 'rain-glyph': msg('Lit Glyph'),
  'rain-ground-light': msg('Ground Light'), 'rain-ground': msg('Ground'), 'rain-lit': msg('Glyph Cell') };
/** Effects whose folders come from their own graph (no presentation plan) can still name what outputs carry. */
const GRAPH_PORT_LABELS: Record<string, Record<string, string>> = {
  // Analog Signal Lab: the stage folders of its default display island (prefix "display").
  'analog-signal-lab': analogDisplayPortLabels('display'),
  'slit-scan': { 'smooth-or-banded': msg('Time Map'), 'subject-protected': msg('Protection'), 'safe-delay': msg('Delay (s)'),
    'masked-delay': msg('Protected Time'), 'sample-delay': msg('Delay per Pixel'), 'centered-uv': msg('Offset from Center'),
    coordinate: msg('Scan Position'), linear: msg('Linear Scan'), 'out-from-center': msg('Out from Center'), 'radius-distance': msg('Distance'),
    'spatial-profile': msg('Profile Time'), 'protection-mask': msg('Center Protection'), 'time-map-mix-0': msg('Field Time'),
    'time-map-mix-1': msg('Field Time'), 'subject-clamp': msg('Subject Mask'), 'rgb-time-preview': msg('Time Map Preview') },
  'time-stack': { 'decay-clamped': msg('Decay'), opacity: msg('Opacity'), delay: msg('Delay'), history: msg('Past Frame') },
  // Fisheye Lens: what its folders hand on, so the overview reads as one path (fisheyeGraphPresentation.ts).
  fisheye: { 'sample-uv': msg('Sample Position'), 'lens-direction': msg('Direction'), 'sample-radius': msg('Read Distance'),
    'radius-half-safe': msg('Lens Half Size'), 'rotation-radians': msg('Lens Rotation (rad)'), 'frame-aspect': msg('Frame Aspect'),
    center: msg('Lens Centre'), 'lens-position-radius': msg('Distance from Centre'), 'edge-mode-select': msg('Frame with Edges'),
    'source-premultiplied': msg('Premultiplied Source'), 'chroma-select': msg('Lens Colour'), result: msg('Fisheye Image') },
};

/** Names of what outputs carry (node id or `id:port`) for an effect's graph: card outputs and folder ports show them. */
export function effectPortLabels(type: string): Record<string, string> | undefined {
  return effectPresentationPlan(type)?.portLabels ?? GRAPH_PORT_LABELS[type];
}

const GLOW_PORTS: Record<string, string> = { 'source-split:rgb': msg('Source Color'), 'source-alpha': msg('Source Alpha'), 'bright-cache': msg('Bright Light'),
  'tap-weight': msg('Tap Weight'), 'up-uv': msg('Up Read Position'), 'down-uv': msg('Down Read Position'), 'level-weight': msg('Level Weight'),
  'top-level-weight': msg('Top Level Weight'), 'level-short-side': msg('Short Side'), 'level-radius': msg('Radius (> 0)'), 'glow-core-weight': msg('Level 0 Weight'), 'glow-light': msg('Glow Light'), 'glow-amount': msg('Glow Amount'), 'glow-tinted': msg('Tinted Glow'), 'color-rgb': msg('Glow Color'), 'glow-scaled': msg('Glow'),
  'resolve-premultiplied': msg('Premultiplied Source'), 'glow-negative': msg('−Glow'), 'euler-rgb': 'e', 'one-rgb': msg('One'), 'resolve-falloff': msg('exp(−Glow)'),
  'resolve-room': msg('Room (1 − Picture)'), 'resolve-remaining': msg('Room × exp(−Glow)'), 'resolve-result': msg('Picture screened with Glow'),
  'bright-peak': msg('Brightest Channel'), 'bright-threshold': msg('Threshold (≥ 0)'), 'bright-knee': msg('Softness × Headroom'), 'bright-ramp-start': msg('Ramp Start'),
  'bright-ramp-end': msg('Ramp End'), 'bright-contribution': msg('Glow Share'), 'level-reach-px': msg('Radius × Short Side'), 'level-fineness': msg('Fineness'),
  'level-fine-fade': msg('Fine Fade'), 'level-position-shifted': msg('Octaves + 1'), 'glow-light-sum': msg('Light Sum'), 'glow-weight-safe': msg('Weight Sum (≥ 1)'), 'zero-rgb': msg('Zero'),
  ...Object.fromEntries(Array.from({ length: 10 }, (_, index) => [[`down-${index + 1}-cache`, `Level ${index + 1} (1/${2 ** (index + 1)} size)`],
    [`up-${index + 1}-cache`, `Levels ${index + 1}+ Added`], [`up-${index + 1}-level-split:rgb`, `Level ${index + 1} Light`],
    [`up-${index + 1}-weights`, msg('Weight Sum')], [`up-${index + 1}-alpha`, msg('Weight Sum')], [`up-${index + 1}-weight-sum`, msg('Smaller Levels Weight')]]).flat()) };
// Threshold and Posterize: the hard step and the soft ramp that Softness blends in.
const POINTWISE_PORTS = { compare: msg('Above Level'), hard: msg('Hard Step'), ramp: msg('Soft Ramp'), soft: msg('Softness On'), smooth: msg('Soft Steps'), steps: msg('Steps') };
/** Invert has no clamp (1 − x stays within 0 to 1), so its folders name what they do, and its three
 * Subtract outputs say which channel they carry instead of reading "Subtract: Value" three times. */
/** The Invert recipe's White Level and its three Subtract cards, under their recipe ids and operators. */
function isInvertRecipeNodes(nodes: Pick<EffectOperatorGraph, 'nodes'>['nodes']): boolean {
  const byId = new Map(nodes.map(node => [node.id, node]));
  const one = byId.get('one');
  return one?.operator === 'values.number' && one.constants?.value === 1
    && ['invert-r', 'invert-g', 'invert-b'].every(id => byId.get(id)?.operator === 'math.subtract.scalar');
}
const INVERT_PRESENTATION: EffectPresentationPlan = {
  labels: { processing: msg('Invert RGB'), finish: msg('Alpha & Image') },
  stage: ORIGINAL_COLOR_PRESENTATION.stage,
  portLabels: { one: msg('White Level'), 'invert-r': msg('Inverted R'), 'invert-g': msg('Inverted G'), 'invert-b': msg('Inverted B') },
  // Free Node Graphs share the 'invert' type and take node ids the agent picks: label only the recipe's own cards.
  portLabelsApply: graph => isInvertRecipeNodes(graph.nodes),
};

/** Posterize (v2 recipe): its 30-odd cards read as a path of stages instead of one Color Processing
 * folder: the Levels/Softness/Brightness Only guards sit with their controls, then what gets stepped,
 * the hard staircase, the Softness ramp, the spread back to 0-1 and the colour kept by Brightness Only. */
const POSTERIZE_STAGES: readonly [RegExp, string][] = [
  [/^(effective-levels|ramp-width|brightness-only-share)$/, 'controls'], [/^(brightness|brightness-rgb|posterize-input)$/, 'input'],
  [/^(scaled|hard)$/, 'hard'], [/^(denominator|divide|clamped)$/, 'spread'],
  [/^(posterized-brightness|brightness-safe|brightness-gain|kept-colour(-raw)?|result-rgb|combine)$/, 'finish'],
];
const POSTERIZE_PRESENTATION: EffectPresentationPlan = {
  labels: { input: msg('Step Input'), hard: msg('Hard Steps'), soft: msg('Soft Steps'), spread: msg('Spread to 0–1'), finish: msg('Colour & Alpha') },
  stage: ({ id }) => POSTERIZE_STAGES.find(([pattern]) => pattern.test(id))?.[1] ?? 'soft',
  portLabels: { ...POINTWISE_PORTS, 'effective-levels': msg('Levels'), 'ramp-width': msg('Ramp Width'), 'brightness-only-share': msg('Brightness Only'),
    brightness: msg('Brightness'), 'posterize-input': msg('Step Input'), scaled: msg('Scaled'), clamped: msg('Posterized RGB'), 'brightness-gain': msg('Brightness Gain'),
    'kept-colour': msg('Kept Colour'), 'half-rgb': msg('Half'), 'two-rgb': msg('Two'), 'three-rgb': msg('Three'), base: msg('Lower Step'), within: msg('Within Step'), 'ramp-clamped': msg('Ramp Position') },
};

/** Threshold (v2 recipe): instead of one Color Processing folder and a "Clamp & Alpha" it has no Clamp
 * for, its cards read as stages: the brightness, the hard cut at Level, the Softness ramp around it,
 * and the pick between them turned back into a black-and-white picture with the transparency. */
const THRESHOLD_STAGES: readonly [RegExp, string][] = [
  [/^ramp-width$/, 'controls'], [/^luma$/, 'brightness'], [/^(compare|hard)$/, 'hard'],
  [/^(value|result-rgb|combine)$/, 'finish'],
];
const THRESHOLD_PRESENTATION: EffectPresentationPlan = {
  labels: { brightness: msg('Brightness'), hard: msg('Hard Edge'), soft: msg('Soft Edge'), finish: msg('Black & White') },
  stage: ({ id }) => THRESHOLD_STAGES.find(([pattern]) => pattern.test(id))?.[1] ?? 'soft',
  // The brightness is one card, but it is the stage both edges read.
  singleCardStages: ['brightness'],
  portLabels: { ...POINTWISE_PORTS, luma: msg('Brightness'), 'ramp-width': msg('Ramp Width'), 'ramp-distance': msg('Distance'),
    'ramp-clamped': msg('Ramp Position'), value: msg('Black & White'), 'result-rgb': msg('Threshold RGB') },
};

/** The CRT Screen graph saved before the 2026-10 rebuild keeps the stage folders it opened with. */
const LEGACY_CRT_PLAN: EffectPresentationPlan = {
  labels: { curvature: msg('Screen Curvature'), sampling: msg('Clamped Image Sampling'), scan: msg('Scanlines'),
    mask: msg('RGB Phosphor Mask'), flicker: msg('Timeline Flicker'), finish: msg('Color Mix & Sampled Alpha') },
  stage: ({ id }) => includes('uv-split resolution-split', id) ? 'sources'
    : /^(scan-|scan$)/.test(id) ? 'scan'
      : /^(time-speed$|flicker(?:-|$))/.test(id) ? 'flicker'
        : /^(safe-scale$|pixel-x$|mask(?:-|$)|is-|above-half$|below-one-half$)/.test(id) ? 'mask'
          : includes('min-vec2 max-vec2 clamped-uv curved-sample color', id) ? 'sampling'
            : /^(masked-color|scanned-color|flickered-color|mixed-color|combine)$/.test(id) ? 'finish' : 'curvature',
};

/** Earlier recipes of a type that saved effects may still run, each with the folders it opened with. */
export function legacyEffectPresentationPlans(type: string): Array<{ create: () => EffectOperatorGraph; plan: EffectPresentationPlan }> {
  return type === 'crt-screen' ? [{ create: createLegacyCrtScreenGraph, plan: LEGACY_CRT_PLAN }] : [];
}

/** Riso's folders (createRisoPrintGraph), shared by Riso Glow's print. */
const RISO_PLAN: EffectPresentationPlan = {
  labels: { inks: msg('Paper & Inks'), screen: msg('Screens (Dot Size, Registration)'), filter: msg('Cell Filter'), cell: msg('Cell Colour'), separation: msg('Separation'),
    tone: msg('Tone'), dot: msg('Dots'), finish: msg('Print & Mix (Amount)') },
  portLabels: { 'scale-clamped': msg('Registration'), 'scale-clamped-frame-pixels': msg('Registration (px)'), 'dotSize-clamped': msg('Dot Size'), slip: msg('Slip (px)'), 'dark-layer': msg('Dark Drum (px)'), 'warm-layer': msg('Warm Drum (px)'),
    'frame-center': msg('Frame Centre (px)'), 'paper-linear': msg('Paper Light'), 'paper-luma': msg('Paper Brightness'), 'dark-ink-linear': msg('Dark Ink Light'),
    'warm-ink-linear': msg('Warm Ink Light'), 'dark-ink-absorbs': msg('Dark Ink Takes'), 'warm-ink-absorbs': msg('Warm Ink Takes'),
    'dark-ink-absorbed': msg('Dark Ink Takes (brightness)'), 'warm-ink-absorbed': msg('Warm Ink Takes (brightness)'), 'both-absorbed': msg('Both Inks Take (brightness)'),
    'fit-dark-dark': msg('Dark · Dark'), 'fit-warm-warm': msg('Warm · Warm'), 'fit-dark-warm': msg('Dark · Warm'), 'fit-determinant': msg('Determinant'),
    'dotSize-clamped-pixels': msg('Dot Size (px)'), 'edge-width': msg('Half Edge (cells)'), 'tap-reach': msg('Quarter Cell (px)'), 'half-vec2': msg('Half (0.5, 0.5)'),
    'dark-cells': msg('Dark Position in Cells'), 'warm-cells': msg('Warm Position in Cells'), 'dark-place': msg('Dark Place in Cell'), 'warm-place': msg('Warm Place in Cell'),
    'dark-cell-center': msg('Dark Cell Centre (px)'), 'warm-cell-center': msg('Warm Cell Centre (px)'), 'dark-cell-colour': msg('Dark Cell Colour'), 'warm-cell-colour': msg('Warm Cell Colour'),
    'dark-cell-absorbs': msg('Dark Cell Takes'), 'warm-cell-absorbs': msg('Warm Cell Takes'), 'dark-towards-dark': msg('Cell · Dark Ink'), 'dark-towards-warm': msg('Cell · Warm Ink'),
    'warm-towards-dark': msg('Cell · Dark Ink'), 'warm-towards-warm': msg('Cell · Warm Ink'), 'dark-free': msg('Free Dark Share'), 'warm-free': msg('Free Warm Share'),
    'dark-first': msg('First Dark Share'), 'warm-first': msg('First Warm Share'),
    'dark-share': msg('Dark Share'), 'dark-other-share': msg('Warm Share (Dark Cell)'), 'warm-share': msg('Warm Share'), 'warm-other-share': msg('Dark Share (Warm Cell)'),
    'dark-tone-scale': msg('Dark Tone Scale'), 'warm-tone-scale': msg('Warm Tone Scale'), 'dark-other-coverage': msg('Warm Coverage (Dark Cell)'),
    'warm-other-coverage': msg('Dark Coverage (Warm Cell)'), 'dark-coverage': msg('Dark Coverage'), 'warm-coverage': msg('Warm Coverage'),
    'dark-mark': msg('Dark Dots'), 'warm-mark': msg('Warm Dots'), printed: msg('Print'), 'sample-split:rgb': msg('Pixel RGB'), 'sample-split:alpha': msg('Pixel Alpha'),
    'min-uv': msg('Lowest UV'), 'max-uv': msg('Highest UV'), 'one-rgb': msg('One (RGB)'), 'zero-rgb': msg('Zero (RGB)'), 'dark-radians': msg('Dark Angle (rad)'), 'warm-radians': msg('Warm Angle (rad)'),
    'dark-ink-absorbed-rgb': msg('Dark Ink Takes from Paper'), 'warm-ink-absorbed-rgb': msg('Warm Ink Takes from Paper'), 'cell-filter': msg('Cell Filter (cached)'), 'cell-filter-rows': msg('Row Average (cached)'), 'cell-filter-width': msg('Box Width (px)'), 'cell-filter-taps': msg('Reads per Row'), 'cell-filter-srgb': msg('Average Colour') },
  portLabelsApply: graph => graph.nodes.some(node => node.id === 'dark-share'),
  stage: ({ id }) => /^cell-filter/.test(id) ? 'filter'
    : /^(paper|paper-vector|paper-linear|paper-luma|paper-dark-absorbs|one-rgb|zero-rgb|color-[ab]-rgb)$|^both-absorbed|^(dark|warm)-ink-/.test(id) ? 'inks'
      : /^fit-|^(dark|warm)-(paper-ratio|cell-absorbs|towards-|free|first$|other-share|share)/.test(id) ? 'separation'
        : /^(dark|warm)-(cell-luma$|tone-|other-coverage|other-takes$|other-overlap$|coverage$|coverage-(raw|left|reach)$)/.test(id) ? 'tone'
          : /^(dark|warm)-(dot-|paper-left$|paper-root$|paper-gap$|dots-touch$|radius|coverage-(twice|signed)$|edge|distance$|mark$)/.test(id) ? 'dot'
            : /^tap-reach$|^(dark|warm)-(back-radians|cell-center|cell-index|tap-|paper-light|cell-colour)/.test(id) ? 'cell'
              : /^(dark-filter|warm-filter|paper-dark|printed-linear|printed|mixed-color|combine|sample|sample-split|clamped-uv)$/.test(id) ? 'finish' : 'screen',
};

/** Presentation stages name existing computations; they never replace an operator or route a signal. */
export function effectPresentationPlan(type: string): EffectPresentationPlan | undefined {
  if (type === 'crt-screen') return {
    labels: { premultiply: msg('Linear Light Source (cached)'), screen: msg('Tube Shape & Rim'), scan: msg('Scanline Beams'),
      mask: msg('Phosphor Mask'), flicker: msg('Hum Bar & Flutter'), finish: msg('Light Out & Alpha') },
    portLabels: { 'screen-uv': msg('Tube Position'), 'screen-tube': msg('Tube Coverage'), 'screen-vignette': msg('Rim Shade'), 'scan-linear': msg('Beam Light'),
      'scan-depth': msg('Beam Depth'), 'mask-factor:rgb': msg('Mask'), 'flicker-gain': msg('Flicker Gain'), 'flat-alpha': msg('Coverage'), 'zero-rgb': msg('Black'), 'line0-linear': msg('Line Light'), 'line1-linear': msg('Next Line Light'),
      'scan-d0': msg('Distance to Line'), 'scan-d1': msg('Distance to Next Line'), 'scan-w0-weight': msg('Beam Weight'), 'scan-w1-weight': msg('Next Beam Weight'),
      'scan-sigma-floor': msg('Half-Pixel Floor'), 'scan-line-height': msg('Line Height'), 'scan-w0-brightness': msg('Line Brightness'),
      'line-box': msg('Line Box (cached)'), 'line-box-width': msg('Box Height'), 'scan-line-reach': msg('Line Reach'),
      'source-cache': msg('Linear Light Source'), ...clampLabels({ amount: msg('Mix'), curvature: msg('Curvature'), 'line-count': msg('Line Count'), 'scanline-depth': msg('Line Depth'),
        'mask-strength': msg('Mask Strength'), 'mask-size': msg('Mask Size'), flicker: msg('Flicker') }) },
    // Only the parameter clamps are controls: the beams' own luma clamps belong to Scanline Beams.
    stage: ({ id }) => /-clamped$/.test(id) && !/^scan-/.test(id) ? 'controls' : /^(source-|zero-rgb$|gamma-rgb$)/.test(id) ? 'premultiply'
      : /^(screen-|one-vec2$|half-vec2$)/.test(id) ? 'screen'
        : /^(scan-|flat-|line[01]-|line-box)/.test(id) ? 'scan'
          : /^mask-/.test(id) ? 'mask' : /^flicker-/.test(id) ? 'flicker'
            : id === 'resolution-split' ? 'sources' : 'finish',
  };
  if (type === 'glitch') return {
    labels: { state: msg('Burst Clock'), tear: msg('Torn Rows'), block: msg('Block Copies'), read: msg('Read Position & RGB Split'),
      channels: msg('Channel Reads & Swap'), finish: msg('Colour & Alpha') },
    portLabels: { 'state-tick': msg('Glitch State'), 'state-seed': msg('Seed Key'), 'state-level': msg('Burst Level'), 'tear-shift': msg('Tear Shift'),
      'tear-active': msg('Row Torn'), 'block-offset': msg('Block Offset'), 'block-active': msg('Block Moved'), 'block-rotate': msg('Swap Channels'),
      'read-uv': msg('Read Position'), 'state-seed-key': msg('Seed Key Offset'), 'state-strength': msg('Burst Strength'), 'state-burst': msg('Glitching'), 'split-shift': msg('Split Shift'), 'red-read-uv': msg('Red Read Position'), 'blue-read-uv': msg('Blue Read Position'),
      'red-alpha': msg('Red Alpha'), 'green-alpha': msg('Green Alpha'), 'blue-alpha': msg('Blue Alpha'),
      'red-premultiplied': msg('Red'), 'green-premultiplied': msg('Green'), 'blue-premultiplied': msg('Blue'), 'finish-rotated': msg('Swapped Colour'),
      ...clampLabels({ amount: msg('Intensity'), density: msg('Density'), bands: msg('Bands'), split: msg('RGB Split'), seed: msg('Seed') }) },
    stage: ({ id }) => /^(amount|density|bands|split|seed)-clamped$/.test(id) ? 'controls'
      : /^(uv-split|resolution-split|half-vec2)$/.test(id) ? 'sources' : /^state-/.test(id) ? 'state' : /^tear-/.test(id) ? 'tear'
        : /^block-/.test(id) ? 'block' : /^(read-|split-|red-read-uv$|blue-read-uv$)/.test(id) ? 'read'
          : /^(red|green|blue)-|^finish-(r|g|b|rotated|rotated-vector)$/.test(id) ? 'channels' : 'finish',
  };
  if (type === 'film-prism') return {
    labels: { premultiply: msg('Premultiplied Source (cached)'), spread: msg('Fringe Spread & Direction'), positions: msg('Tap Positions'),
      spectrum: msg('Spectrum Reads & Sum'), sharpen: msg('Sharp Brightness'), noise: msg('Grain Noise'), grain: msg('Grain Strength'), finish: msg('Add Grain & Alpha') },
    portLabels: { 'source-cache': msg('Premultiplied Source'), 'fringe-reach': msg('Reach'), 'fringe-jitter': msg('Jitter'), 'fringe-direction': msg('Direction'),
      'fringe-centred': msg('From Centre'), 'fringe-is-prism': msg('Is Prism'), 'grain-noise': msg('Grain Noise'), 'grain-rgb': msg('Grain'),
      'finish-spread': msg('Fringed Colour'), 'finish-straight': msg('Sharp Fringed Colour'), 'finish-luma': msg('Brightness'), 'sharp-rgb': msg('Pixel Colour'),
      'sharp-alpha': msg('Pixel Coverage'), 'finish-alpha': msg('Coverage'),
      ...Object.fromEntries(FILM_PRISM_SPECTRUM.flatMap((_, index) => (['Red', 'Green', 'Blue'] as const)
        .map(colour => [`fringe-tap${index}-${colour.toLowerCase()}`, `${colour} Share`]))),
      'grain-midtones': msg('Mid-tone Weight'), 'grain-amplitude': msg('Grain Amount'), 'grain-luma': msg('Brightness'),
      ...Object.fromEntries(FILM_PRISM_SPECTRUM.map((_, index) => [`fringe-tap${index}-uv`, `Tap ${index + 1} Position`])),
      ...clampLabels({ amount: msg('Fringe'), grain: msg('Grain'), 'grain-size': msg('Grain Size') }) },
    stage: ({ id }) => /^(amount|grain|grain-size)-clamped$/.test(id) ? 'controls'
      : /^(resolution-split|half-vec2)$/.test(id) ? 'sources' : /^source-/.test(id) ? 'premultiply'
        : /^fringe-tap\d+-(t|position|reach|scale|lens|lens-offset|shift|prism|prism-offset|uv)$/.test(id) ? 'positions'
          : /^fringe-(tap|red|green|blue)|^finish-(alpha-rg|alpha|safe-alpha|premultiplied-vector|premultiplied|spread)$/.test(id) ? 'spectrum'
            : /^sharp-|^finish-(spread-luma|sharp-luma|sharp-coverage|luma|luma-difference|luma-shift|straight)$/.test(id) ? 'sharpen'
            : /^fringe-/.test(id) ? 'spread'
              : /^grain-(luma|midtone|floor|amplitude|strength|scale|offset|rgb)/.test(id) ? 'grain'
                : /^grain-/.test(id) ? 'noise' : 'finish',
  };
  if (type === 'chroma-key') return {
    portLabels: CHROMA_KEY_PORTS,
    labels: { channel: msg('Screen Channel'), grid: msg('Screen Grid (64 px cache)'), average: msg('Screen Average (1 px cache)'), screen: msg('Screen Color'),
      matte: msg('Screen Matte & Clip'), kernel: msg('Edge Sizes'), cache: msg('Matte Cache'), shrink: msg('Shrink / Grow (soft min/max)'),
      soften: msg('Edge Softness (blur)'), edge: msg('Edge Result'), unmix: msg('Screen Subtraction'), spill: msg('Spill Suppression'), view: msg('View & Output') },
    stage: ({ id }) => /^screen-(cell-|grid)/.test(id) ? 'grid' : /^screen-(average-|color-estimate|centre-uv)/.test(id) ? 'average'
      : /^screen-(is-|picked-|green-channel|blue-channel|preset-channel|channel$|other-channels|all-channels)/.test(id) ? 'channel'
        : /^matte-/.test(id) ? 'matte' : /^kernel-/.test(id) ? 'kernel' : /^edge-(key-|keyed-alpha|source-alpha|negative-sharpness)/.test(id) ? 'cache'
          : /^edge-(shrink-|erode|grow|shrunk)/.test(id) ? 'shrink' : /^edge-soften-/.test(id) ? 'soften' : /^edge-/.test(id) ? 'edge'
            : /^unmix-/.test(id) ? 'unmix' : /^spill-/.test(id) ? 'spill' : /^(view-|result$)/.test(id) ? 'view' : 'screen',
  };
  if (type === 'gaussian-blur' || type === 'box-blur') return {
    labels: { premultiply: msg('Premultiplied Source (cached)'), size: msg('Radius & Tap Count'), horizontal: msg('Horizontal Pass'), vertical: msg('Vertical Pass'), finish: msg('Straight Alpha Output') },
    portLabels: SEPARABLE_PORTS,
    stage: ({ id }) => /^source-/.test(id) ? 'premultiply' : /^horizontal-/.test(id) ? 'horizontal' : /^vertical-/.test(id) ? 'vertical'
      : /^(result|coverage-floor)/.test(id) ? 'finish' : 'size',
  };
  if (['motion-blur', 'radial-blur', 'zoom-blur'].includes(type)) return {
    labels: { premultiply: msg('Premultiplied Source (cached)'), range: msg('Blur Range'), count: msg('Tap Counts & Box Length'), fine: msg('Stage A: Short Box (cached)'),
      coarse: msg('Stage B: Coarse Taps'), finish: msg('Straight Alpha Output') },
    portLabels: DIRECTIONAL_PORTS,
    stage: ({ id }) => /^source-/.test(id) ? 'premultiply' : /^fine-/.test(id) ? 'fine'
      : /^(coarse-(?!needed$|count$|limit$|root$)|range-span|range-direction|boxes|covered|along|taper)/.test(id) ? 'coarse'
        : /^(coarse-|longest-px|step)/.test(id) ? 'count'
          : /^(result|coverage-floor)/.test(id) ? 'finish' : 'range',
  };
  if (type === 'sharpen-earlier') return {
    labels: { sampling: msg('Kernel Sampling'), weight: msg('Gaussian Weight'), average: msg('Weighted Average'), finish: msg('Sharpen & Alpha') },
    stage: ({ id }) => includes(REDUCE, id) ? 'average'
      : /^(sigma|two-sigma|distance-squared|negative-distance|exponent|weight$|radius-half)/.test(id) ? 'weight'
        : /^(frame|uv|resolution|index|one-vec2|texel-size|offset|radius-vec2|scaled-offset|sample)/.test(id) ? 'sampling' : 'finish',
  };
  if (type === 'sharpen') return {
    // The source brightness feeds the rows, the window, the mask and the limit: its own folder, so
    // the Unsharp Mask folder (after the vertical pass) does not close a loop and fall apart.
    labels: { size: msg('Radius & Window Size'), source: msg('Source Brightness'), premultiply: msg('Premultiplied Source (cached)'), horizontal: msg('Horizontal Blur Pass'), rows: msg('Row Darkest & Brightest'),
      vertical: msg('Vertical Blur Pass'), window: msg('Window Darkest & Brightest'), detail: msg('Unsharp Mask (brightness)'), halo: msg('Halo Limit'), finish: msg('Apply to Color & Alpha') },
    portLabels: { ...SEPARABLE_PORTS, 'sharpened-luma': msg('Sharpened Brightness'), 'window-darkest': msg('Darkest Nearby'), 'window-brightest': msg('Brightest Nearby'),
      detail: msg('Detail'), 'row-max': msg('Row Brightest'), 'row-min': msg('Row Darkest'), 'row-cache': msg('Rows (blur, darkest, brightest)'), 'row-tap-luma': msg('Tap Brightness'),
      'window-range': msg('Range'), 'halo-margin-raw': msg('Range × Overshoot'), 'halo-margin': msg('Margin'), 'halo-ceiling-raw': msg('Brightest + Margin'), 'halo-ceiling': msg('Ceiling'),
      'halo-floor-raw': msg('Darkest − Margin'), 'halo-floor': msg('Floor'), 'roll-off-scale': msg('Roll-off Scale'), 'excess-above-raw': msg('Sharpened − Ceiling'), 'excess-above': msg('Excess Above'),
      'excess-below': msg('Excess Below'), 'inside-range': msg('Within Floor…Ceiling'), 'roll-off-above-share': msg('Excess / Scale'), 'roll-off-above-ratio': msg('1 + Excess / Scale'),
      'roll-off-above-log': msg('ln(1 + Excess / Scale)'), 'roll-off-above': msg('Rolled-off Excess'), 'roll-off-below': msg('Rolled-off Excess Below'),
      'limited-luma-up': msg('Within + Rolled-off Excess'), 'limited-luma': msg('Limited Brightness'), 'limited-change': msg('Limited Change'),
      overshoot: msg('Overshoot'), 'margin-floor': msg('Margin Floor'), 'roll-off': msg('Roll Off'), 'window-reach-steps': msg('Reach in Taps'),
      'window-x-coverage': msg('Row Tap Share'), 'window-y-coverage': msg('Column Tap Share'), 'row-tap-covered': msg('Covered Tap Brightness'), 'row-tap-weight': msg('Tap Weight'),
      'column-tap-brightest': msg('Covered Row Brightest'), 'column-tap-darkest': msg('Covered Row Darkest'), 'window-count': msg('Window Taps'),
      'window-x-px': msg('Row Offset (px)'), 'window-y-px': msg('Column Offset (px)'), 'source-split:rgb': msg('Source RGB'), 'source-split:alpha': msg('Source Alpha'),
      'source-luma': msg('Source Brightness'), 'horizontal-split:rgb': msg('Row-Blurred RGB'), 'horizontal-split:alpha': msg('Row-Blurred Alpha'),
      'vertical-split:x': msg('Blurred Brightness'), 'vertical-split:y': msg('Blurred Alpha') },
    stage: ({ id }) => /^(source-premultiplied|source-cache)/.test(id) ? 'premultiply' : /^horizontal-/.test(id) ? 'horizontal'
      : /^(row-|empty-row-)/.test(id) ? 'rows' : /^vertical-/.test(id) ? 'vertical'
        : /^(column-|window-(brightest|darkest|bright-total|dark-total))/.test(id) ? 'window'
          : /^(window-range|halo-|overshoot|margin-floor|roll-off|excess-|inside-range|limited-luma)/.test(id) ? 'halo'
            : /^(source-split|source-luma)$/.test(id) ? 'source'
              : /^(blur-|detail|scaled-detail|sharpened-luma)/.test(id) ? 'detail'
              : /^(limited-change|luma-change|result-|combine)/.test(id) ? 'finish' : 'size',
  };
  // Drift Lines (createDriftLinesGraph): band index across the turned bands, the wave that shifts each band, the line shading.
  const linesLook = linesLookPresentationPlan(type);
  if (linesLook) return linesLook;
  if (type === 'drift-lines') return {
    labels: { bands: msg('Bands (Band Size, Angle)'), drift: msg('Drift Wave (Drift, Speed)'), sampling: msg('Shifted Sample'), lines: msg('Line Shading & Alpha') },
    portLabels: { 'row-height': msg('Band Height (px)'), across: msg('Across the Bands (px)'), row: msg('Band Index'), shift: msg('Shift (px)'), radians: msg('Angle (rad)'),
      'sample-uv': msg('Shifted Position'), line: msg('Line Shade') },
    stage: ({ id }) => /^(sample|clamped-uv|min-uv|max-uv)$/.test(id) ? 'sampling'
      : /^(line|sample-split|darkened|combine)(-|$)/.test(id) ? 'lines'
        : /^(time-|row-phase$|shift|resolution-split$|along$|offset|back-radians$|sample-uv$)/.test(id) ? 'drift' : 'bands',
  };
  // Halftone (createDefaultHalftoneGraph): the turned dot screen, the light of each cell, the round dot, ink and paper.
  if (type === 'halftone') return {
    labels: { screen: msg('Screen (Dot Size, Angle)'), filter: msg('Cell Filter'), tone: msg('Cell Tone'), dot: msg('Dot'), finish: msg('Ink & Paper (Amount)') },
    portLabels: { 'screen-pixel': msg('Screen Position (px)'), cell: msg('Place in Cell'), 'edge-width': msg('Half Edge (cells)'), 'cell-center-uv': msg('Cell Centre'),
      'tap-diagonal': msg('Quarter Diagonal'), 'tap-anti-diagonal': msg('Quarter Anti-diagonal'), tone: msg('Cell Light'), darkness: msg('Ink Share'), radius: msg('Radius'),
      'dot-radius': msg('Dot Radius'), mark: msg('Dot Mask'), 'ink-color': msg('Print'), 'safe-scale-pixels': msg('Dot Size (px)'), 'angle-radians': msg('Angle (rad)'),
      'half-vec2': msg('Half (0.5, 0.5)'), 'frame-center': msg('Frame Centre (px)'), 'cell-divided': msg('Position in Cells'), 'sample-split:rgb': msg('Pixel RGB'), 'sample-split:alpha': msg('Pixel Alpha'),
      'cell-filter': msg('Cell Filter (cached)'), 'cell-filter-rows': msg('Row Average (cached)'), 'cell-filter-width': msg('Box Width (px)'), 'cell-filter-taps': msg('Reads per Row'), 'cell-filter-srgb': msg('Average Colour') },
    stage: ({ id }) => /^cell-filter/.test(id) ? 'filter' : /^(cell-index|cell-center|back-radians|tap-|own-|cell-alpha$|tone$|sample$|sample-split$|clamped-uv$|min-uv$|max-uv$|shared-)/.test(id) ? 'tone'
      : /^(darkness|inverse-tone|dot-|paper-|dots-touch$|radius|edge-low$|edge-high$|distance$|edge$|mark$)/.test(id) ? 'dot'
        : /^(color-a-rgb|color-b-rgb|ink-color|mixed-color|combine)$/.test(id) ? 'finish' : 'screen',
  };
  // Riso (createRisoPrintGraph): paper and inks, each ink's slipped and turned dot screen, the colour of its cells, the
  // split between the inks, the tone that keeps the brightness, the round dots and the print. Each folder holds the dark
  // ink's nodes and the warm ink's; stages only feed later ones.
  if (type === 'riso') return RISO_PLAN;
  // Riso Glow (createRisoGlowGraph): Riso's six print folders, then the print cached with the glow ink's share, that share
  // gathered from the window around each pixel, the pulse, and the glow screened onto the print.
  if (type === 'riso-glow') return {
    labels: { ...RISO_PLAN.labels, print: msg('Print & Glow Share'), spill: msg('Glow Spill'), pulse: msg('Pulse (Glow, Speed)'), finish: msg('Glow & Mix (Amount)') },
    // Its inks are the Shadow Ink and the Glow Ink (Riso's Dark and Warm Ink).
    portLabels: { ...Object.fromEntries(Object.entries(RISO_PLAN.portLabels ?? {}).map(([id, label]) => [id, label.replace(/\bDark\b/gu, 'Shadow').replace(/\bWarm\b/gu, 'Glow')])),
      pixel: msg('Pixel (px)'), 'glow-visible': msg('Glow Share'), 'glow-share': msg('Glowing Part'), 'glow-cache': msg('Print + Glow Share (cached)'), 'glow-cached-split:rgb': msg('Print'),
      'glow-tap': msg('Tap (taps)'), 'glow-tap-weight': msg('Tap Weight'), 'glow-step': msg('Tap Step (px)'), 'glow-tap-pixels': msg('Tap Position (px)'),
      'glow-field': msg('Gathered Share'), 'glow-light': msg('Glow Light'), pulse: msg('Pulse'), 'glow-strength': msg('Strength'), 'glow-keep': msg('Dark Kept'),
      'glowing-linear': msg('Glowing Print'), ...clampLabels({ glow: msg('Glow') }) },
    portLabelsApply: graph => graph.nodes.some(node => node.id === 'glow-cache'),
    stage: node => /^(dark-filter|warm-filter|paper-dark|printed-linear|glow-visible|glow-uncovered|glow-visible-alpha|glow-print|glow-cache|glow-share|glow-paper-share|glow-own-alpha|glow-open|sample|sample-split|clamped-uv)$/.test(node.id) ? 'print'
      : /^(glow-window|glow-centre-tap|glow-index|glow-kernel|glow-tap|glow-step|glow-last-centre|glow-gather|glow-sums|glow-field|glow-light)/.test(node.id) ? 'spill'
        : /^(time|speed|pulse|glow|glow-clamped|glow-strength|glow-pulse-gain|glow-gain)$|^pulse-/.test(node.id) ? 'pulse'
          : /^(glow-cached|glow-fade|glow-negative|glow-keep|glow-print-dark|glow-dark-kept|glowing-linear)/.test(node.id) ? 'finish'
            : RISO_PLAN.stage(node),
  };
  // Dithering (createDefaultDitheringGraph): the big pixels, each cell's colour, its two nearest steps, the Bayer step, the mix.
  if (type === 'dither') return {
    labels: { grid: msg('Pixel Grid (Pixel Size)'), filter: msg('Cell Filter'), cell: msg('Cell Colour'), levels: msg('Levels'), dither: msg('Dither'), finish: msg('Mix (Amount)') },
    portLabels: { cells: msg('Cell Position'), 'cell-center-pixels': msg('Cell Centre (px)'), 'tap-reach': msg('Reach (px)'), 'safe-scale-pixels': msg('Pixel Size (px)'),
      'tap-diagonal': msg('Diagonal'), 'tap-anti-diagonal': msg('Anti-diagonal'), 'cell-light': msg('Cell Light'), 'sample-split:rgb': msg('Pixel RGB'),
      'sample-split:alpha': msg('Pixel Alpha'), 'levels-clamped': msg('Levels'), steps: msg('Steps'), 'level-lower': msg('Lower Step'), 'step-lower': msg('Lower Step (sRGB)'),
      'step-upper': msg('Upper Step (sRGB)'), 'step-lower-linear': msg('Lower Light'), 'step-upper-linear': msg('Upper Light'), 'step-span': msg('Step Span'),
      share: msg('Upper Share'), threshold: msg('Bayer Threshold'), 'step-up': msg('Step Up'), 'level-index': msg('Step'), dithered: msg('Dithered RGB'),
      'tap-4-alpha-sum': msg('Alpha of All Points'), 'tap-4-light-sum': msg('Light of All Points'), 'cell-average': msg('Average Light'), 'no-reads': msg('All Transparent'),
      'cell-filter': msg('Cell Filter (cached)'), 'cell-filter-rows': msg('Row Average (cached)'), 'cell-filter-width': msg('Box Width (px)'), 'cell-filter-taps': msg('Reads per Row'), 'cell-filter-srgb': msg('Average Colour') },
    portLabelsApply: graph => graph.nodes.some(node => node.id === 'share'),
    stage: ({ id }) => /^cell-filter/.test(id) ? 'filter' : /^(sample|sample-split|clamped-uv|min-uv|max-uv|cell-size-less-one|cell-average|cell-alpha|no-reads|own-linear|cell-picked|cell-light)$|^tap-/.test(id) ? 'cell'
      : /^(levels-clamped|steps|cell-srgb|level-position|level-lower|level-upper|one-rgb|span-floor|above-lower|share)$|^step-(lower|upper|span)/.test(id) ? 'levels'
        : /^(threshold|threshold-rgb|share-raised|step-up|level-index|dithered-raw|dithered)$/.test(id) ? 'dither'
          : /^(mixed-color|combine)$/.test(id) ? 'finish' : 'grid',
  };
  // Paper Print (createDefaultPaperPrintGraph): the turned grain, evened out to a threshold, each pixel's share of ink,
  // the paper's surface, the width of the ink's soft edge, ink over paper where the share beats the threshold, the mix.
  if (type === 'paper-print') return {
    labels: { grain: msg('Grain (Grain Size)'), even: msg('Even Out'), share: msg('Ink Share'), surface: msg('Paper Surface (Texture)'), edge: msg('Ink Edge'), print: msg('Print'),
      finish: msg('Mix (Amount)') },
    portLabels: { pixel: msg('Pixel (px)'), 'frame-scale': msg('Frame Scale'), 'scale-clamped-pixels': msg('Grain Size (px)'), 'grain-turned': msg('Turned Pixel (px)'), 'grain-position': msg('Position in Grains'),
      'grain-noise': msg('Grain Noise'), 'grain-centred': msg('Noise − 0.5'), threshold: msg('Threshold'), 'sample-split:rgb': msg('Pixel RGB'), 'sample-split:alpha': msg('Pixel Alpha'),
      'min-uv': msg('Lowest UV'), 'max-uv': msg('Highest UV'), 'ink-rgb': msg('Ink RGB'), 'paper-rgb': msg('Paper RGB'), 'ink-linear': msg('Ink Light'), 'paper-linear': msg('Paper Light'),
      'picture-light': msg('Picture Brightness'), 'ink-light': msg('Ink Brightness'), 'paper-light': msg('Paper Brightness'), 'light-span': msg('Paper − Ink'),
      'safe-span': msg('Safe Span'), 'ink-share': msg('Ink Share'), 'texture-size-frame-pixels': msg('Bump Size (px)'), 'surface-noise': msg('Paper Height'),
      'surface-centred': msg('Height − 0.5'), 'valley-depth': msg('Valley Depth'), 'valley-lift': msg('Valley Lift'), 'surface-shade': msg('Paper Shade'),
      'threshold-lifted': msg('Lifted Threshold'), 'edge-width': msg('One Pixel (threshold)'), 'edge-fitted': msg('Edge Width'), 'ink-coverage': msg('Ink Coverage'),
      'printed-linear': msg('Print Light'), printed: msg('Print'), ...clampLabels({ texture: msg('Texture') }) },
    portLabelsApply: graph => graph.nodes.some(node => node.id === 'ink-coverage'),
    stage: ({ id }) => /^(grain-centred|grain-square|grain-cube|threshold)$|^even-/.test(id) ? 'even'
      : /^(sample|sample-split|clamped-uv|min-uv|max-uv|ink-rgb|paper-rgb|ink-linear|paper-linear|picture-linear|picture-light|ink-light|paper-light|safe-span|paper-brighter|light-missing)$|^(light-span|span-|ink-share)/.test(id) ? 'share'
        : /^(texture-|surface-|valley-)/.test(id) ? 'surface'
          : /^(share-rest|share-nearest-end)$|^edge-/.test(id) ? 'edge'
            : /^(threshold-lifted|share-over-threshold|share-above|ink-centred|ink-coverage)$|^printed/.test(id) ? 'print'
            : /^(mixed|combine)$/.test(id) ? 'finish' : 'grain',
  };
  if (type === 'vignette') return {
    labels: { shape: msg('Distance & Roundness'), falloff: msg('Falloff (Size, Softness, Amount)'), dither: msg('Anti-Banding Dither'), finish: msg('Darken & Alpha') },
    portLabels: { distance: msg('Distance (corners = 1)'), falloff: msg('Falloff'), gain: msg('Brightness Gain'), dither: msg('Dither'),
      'half-diagonal': msg('Half Diagonal (px)'), 'gain-change': msg('Darkening Depth'), shaded: msg('Darkened Color'),
      'circle-scale': msg('Circle Scale'), 'frame-scale': msg('Frame Scale (√2)'), center: msg('Centre (0.5, 0.5)'), 'corner-distance': msg('Corner Distance'),
      'minimum-feather': msg('Minimum Feather'), pixel: msg('Pixel Position'), 'dither-b-pixel': msg('Shifted Pixel') },
    stage: ({ id }) => /^(minimum-feather|feather|falloff|outer-edge|gain|darkening)/.test(id) ? 'falloff' : /^(pixel$|dither)/.test(id) ? 'dither'
      : /^(source-split|shaded|dithered|clamped|combine)$/.test(id) ? 'finish' : 'shape',
  };
  if (type === 'grain') return {
    labels: { cells: msg('Grain Cells (Size)'), pattern: msg('Pattern per Frame (Speed, Seed)'), noise: msg('Smooth Noise'), mix: msg('Layers & Color Grain'),
      response: msg('Film Response (midtones)'), finish: msg('Add Grain & Alpha') },
    portLabels: { 'grain-uv': msg('Grain Position'), 'pattern-offset': msg('Pattern Offset'), 'grain-mono': msg('Monochrome Grain'), 'grain-rgb': msg('Grain'), response: msg('Response'), strength: msg('Strength') },
    stage: ({ id }) => /^(size-safe|pixel-scale|short-side|cell-px|pixel$|grain-uv)/.test(id) ? 'cells' : /^(pattern-|seed-)/.test(id) ? 'pattern'
      : /^(corner-|grain-(layer-\d|red-noise|green-noise|blue-noise))/.test(id) ? 'noise' : /^grain-(?!scaled)/.test(id) ? 'mix'
        : /^(response|source-luma|strength)/.test(id) ? 'response' : 'finish',
  };
  if (type === 'scanlines') return {
    labels: { lines: msg('Line Pattern (Density, Scroll)'), fade: msg('Fade Dense Lines'), finish: msg('Darken & Alpha') },
    portLabels: { wave: msg('Line Wave'), 'line-visibility': msg('Line Visibility'), pattern: msg('Pattern'), gain: msg('Brightness Gain') },
    stage: ({ id }) => /^(resolution-split|line-|frame-turns|frequency-safe|frequency-magnitude|pattern|half-wave)/.test(id) ? 'fade'
      : /^(opacity-limited|gain|darkening|gap|source-split|shaded|combine)$/.test(id) ? 'finish' : 'lines',
  };
  if (type === 'glow') return {
    labels: { bright: msg('Bright Pass (ramp to white)'), kernel: msg('Tap Kernel & Level Weight'), down: msg('Pyramid Down (halve the light)'),
      up: msg('Pyramid Up (add levels back)'), finish: msg('Glow Resolve & Alpha') },
    portLabels: GLOW_PORTS,
    stage: ({ id }) => /^(bright-|source-)/.test(id) ? 'bright'
      : /^(tap-|texel$|one-vec2$|up-offset$|up-uv$|down-offset$|down-uv$|level-|top-level-|finest-)/.test(id) ? 'kernel'
        : /^down-/.test(id) ? 'down' : /^up-/.test(id) ? 'up' : 'finish',
  };
  if (type === 'glow-earlier') return {
    labels: { count: msg('Ring & Sample Counts'), spacing: msg('Sample Spacing & Prefilter Size'), taps: msg('Horizontal Prefilter Taps'),
      bright: msg('Bright Pass'), horizontal: msg('Horizontal Prefilter'), vertical: msg('Vertical Prefilter'), sampling: msg('Ring Sampling'),
      weight: msg('Ring Weight'), finish: msg('Glow Resolve & Alpha') },
    stage: ({ id }) => /^(rings-|samples-|ring-circumference|sample-share$)/.test(id) ? 'count'
      : /^(ring-step|outer-arc-ratio|spacing-ratio|sample-spacing|prefilter-)/.test(id) ? 'spacing'
        : /^horizontal-(index|tap|offset|sample-uv|weight$)/.test(id) ? 'taps'
          : /^(threshold-|sample$|sample-luma|sample-bright|bright-sample|sample-split|sample-alpha|light-sample)/.test(id) ? 'bright'
            : /^horizontal-/.test(id) ? 'horizontal'
              : /^(vertical-|prefiltered-cache$)/.test(id) ? 'vertical'
                : /^(ring-progress|gaussian-sigma|ring-weight|sample-weight)/.test(id) ? 'weight'
                  : /^(index-components|ring$|ring-stagger|angle|direction|ring-radius|ring-offset|ring-sample)/.test(id) ? 'sampling' : 'finish',
  };
  if (type === 'edge-detect-earlier') return {
    labels: { sampling: msg('Neighbor Luminance'), gradient: msg('Sobel Gradient'), finish: msg('Edge Output') },
    stage: ({ id }) => /^(negative-tl|two-[lrtb]$|g[xy]|gradient|magnitude)/.test(id) ? 'gradient'
      : includes('strength scaled clamped inverse invert selected rgba image', id) ? 'finish' : 'sampling',
  };
  if (type === 'edge-detect') return {
    // The 3.2.7 recipe (one 2D window, `tap-*`) shares this plan: its taps sit in Window Taps.
    labels: { scale: msg('Line Width (sigma & window)'), horizontal: msg('Horizontal Pass (row brightness & x slope)'), vertical: msg('Vertical Pass (window sums)'),
      window: msg('Window Taps (premultiplied brightness)'), gradient: msg('Gradient & Edge Strength'), finish: msg('Line Color & Alpha') },
    portLabels: { sigma: msg('Sigma (px)'), reach: msg('Reach (taps)'), 'window-size': msg('Window Size'), 'tap-moment': msg('Moments'), edge: msg('Edge'), 'line-color': msg('Line Color'),
      'two-sigma': msg('2 Sigma (px)'), 'reach-needed': msg('Whole Taps'), 'reach-covered': msg('Covered Reach (taps)'), 'tap-spacing': msg('Tap Spacing (px)'), 'tap-spacing-wide': msg('2 Sigma, at least 64 (px)'),
      'tap-weight': msg('Gaussian Weight'), 'window-reduce:sum': msg('Window Sums'), 'vertical-reduce:sum': msg('Window Sums'),
      'horizontal-offset-px': msg('Tap X (px)'), 'vertical-offset-px': msg('Tap Y (px)'), 'horizontal-weight': msg('Tap Weight'), 'vertical-weight': msg('Tap Weight'),
      'horizontal-coverage': msg('Tap Share'), 'vertical-coverage': msg('Tap Share'), 'horizontal-luma': msg('Premultiplied Brightness'),
      'horizontal-moment': msg('Row Moments'), 'horizontal-average': msg('Row Moments / Weight'), 'horizontal-cache': msg('Row Moments (cached)'),
      'vertical-row': msg('Cached Row'), 'vertical-moment': msg('Window Moments'),
      'gradient-sums': msg('Gradient (x, y)'), vivid: msg('Picture Colour (full brightness)'), 'edge-premultiplied': msg('Premultiplied Line + Background') },
    stage: ({ id }) => /^(pixel-scale|short-side|width-safe|sigma|two-sigma|reach|window-size|tap-spacing)/.test(id) ? 'scale'
      : /^horizontal-/.test(id) ? 'horizontal' : /^vertical-/.test(id) ? 'vertical'
        : /^(tap-|window-reduce|window-index)/.test(id) ? 'window'
          : /^(window-|gradient-(sums|length|normalized)|edge-contrast|edge-raw|edge-falloff|edge-negative|strength-safe|edge$)/.test(id) ? 'gradient' : 'finish',
  };
  if (['wave', 'twirl', 'bulge'].includes(type)) return {
    labels: { premultiply: msg('Premultiplied Source (cached)'), space: msg('Centre, Shape & Radius'), phase: msg('Phase & Speed'), edges: msg('Frame Edges & Sampling'),
      coordinates: type === 'wave' ? msg('Wave Displacement') : type === 'twirl' ? msg('Twirl Angle') : msg('Bulge & Pinch Curve'), finish: msg('Straight Alpha Output') },
    portLabels: type === 'bulge' ? UV_DISTORT_PORTS : PLAIN_UV_DISTORT_PORTS,
    stage: ({ id }) => /^source-/.test(id) ? 'premultiply' : /^(result|coverage-floor)/.test(id) ? 'finish'
      : id === 'sample' || /^edge-/.test(id) ? 'edges'
      : id === 'one-vec2' ? (type === 'wave' ? 'edges' : 'space')
        : /^space-(moved-delta|sample-uv)$/.test(id) ? 'coordinates' : /^space-/.test(id) ? 'space'
          : /^phase(-|$)/.test(id) ? 'phase' : 'coordinates',
  };
  const mirrorPixel = mirrorPixelPresentationPlan(type) ?? acuarelaPresentationPlan(type) ?? rom1PresentationPlan(type);
  if (mirrorPixel) return mirrorPixel;
  if (COLOR_RECIPES.has(type)) return {
    labels: { processing: msg('Color Processing'), ...Object.fromEntries(COLOR_STAGES.map(([, stage, label]) => [stage, label])) },
    portLabels: COLOR_PORTS,
    inputLabels: { 'hue-lch-combine:x': msg('Lightness'), 'hue-lch-combine:y': msg('Chroma'), 'hue-lch-combine:z': msg('Hue') },
    // Hue Shift's only control (it wraps instead of clamping) sits in Parameters like every colour recipe's.
    singleCardStages: ['controls'],
    stage: ({ id }) => COLOR_STAGES.find(([pattern]) => pattern.test(id))?.[1] ?? 'processing',
  };
  // Threshold and Posterize (Softness, 2026-10-21) have stage folders; Invert names its own.
  if (type === 'invert') return INVERT_PRESENTATION;
  if (type === 'posterize') return POSTERIZE_PRESENTATION;
  if (type === 'threshold') return THRESHOLD_PRESENTATION;
  if (COLORS.has(type)) return ORIGINAL_COLOR_PRESENTATION;
  // The moving looks split the glyph choice into Glyph Offset (how far each cell has moved on through
  // the ramp right now) and Roll Window (the part of the ramp it may move through, Roll); Symbol Matrix's
  // brightness pulse has a folder of its own (Pulse).
  if (GLYPH_PRESENTATION_EFFECTS.has(type) && GLYPH_MOVING_EFFECTS.has(type)) {
    const glyph = glyphPresentation();
    return { ...glyph, labels: { ...glyph.labels, offset: msg('Glyph Offset'), roll: msg('Roll Window'), pulse: msg('Pulse'), scroll: msg('Scroll'), scanlines: msg('Scanlines'), rain: msg('Rain'), glow: msg('Glow') },
      portLabels: { ...GLYPH_PORTS, 'glyph-index': msg('Tone Glyph'), 'index-offset': msg('Glyph Offset'), 'index-time-speed': msg('Clock'), 'index-time-phase': msg('Ticks'),
        'index-sweep': msg('Sweep'), 'index-window': msg('Window'), 'index-window-start': msg('Window Start'), 'shifted-index': msg('Step'), 'index-window-wrapped': msg('Place in Window'),
        'index-cell-random': msg('Cell Random'), 'index-tick': msg('Cell Tick'), 'index-jitter': msg('Draw'), 'symbol-pulse': msg('Pulse'), 'symbol-alpha': msg('Pulsed Coverage'),
        'index-roll-lit': msg('Lit'), 'index-roll-levelled': msg('Black Level Set'), 'index-roll-dark': msg('Dark Roll'), 'index-roll-cell': msg('Cell Roll'),
        'symbol-pulse-scale': msg('Half Twinkle'), 'symbol-pulse-base': msg('Pulse Base'),
        ...(type === 'retro-matrix' ? RETRO_PORTS : {}), ...(type === 'matrix' ? MATRIX_RAIN_PORTS : {}) },
      stage: (node) => type === 'retro-matrix' && /^(index-(time-rate|speed-travel|travel-|time-speed)|scroll-)/.test(node.id) ? 'scroll'
        // Matrix Rain: the clock and the drops of each column (Rain); the rain's colour and light stay in Ink & Appearance.
        : type === 'matrix' && /^(index-(time-rate|speed-travel|travel-|time-speed)|trail-clamped$|rain-(cell|pace|gap|phase|rate|spacing|fallen|ahead|lag|drops|drop-place|behind|trail|tail|fade|head$|head-left|pixel|smooth))/.test(node.id) ? 'rain'
        // Matrix Rain: the smooth glow of the picture behind the code (Background) has a folder of its own, Glow; it hands its
        // strength to Ink & Appearance, which colours it (Ground), so no cable runs back between the two folders.
        : type === 'matrix' && /^(ground-|rain-ground-|background-(tone|clamped)$)/.test(node.id) ? 'glow'
        : type === 'retro-matrix' && /^(scrolled-uv|sample-unscrolled)$/.test(node.id) ? 'grid'
        : /^(scanlines-clamped$|retro-scan(?!ned))/.test(node.id) ? 'scanlines'
        : /^(roll-clamped$|rolled-index$|shifted-index$|index-(roll|window|in-window|ratio|cycles|wrap))/.test(node.id) ? 'roll'
        : /^(index-|cell-id-split$)/.test(node.id) ? 'offset' : /^(symbol-|twinkle-clamped$)/.test(node.id) ? 'pulse' : glyph.stage(node) };
  }
  // Grid Glyph: its ruled lines (Line Width, Line Glow) have a folder of their own, Grid Lines.
  if (type === 'grid-glyph') {
    const glyph = glyphPresentation();
    return { ...glyph, labels: { ...glyph.labels, lines: msg('Grid Lines') }, portLabels: { ...GLYPH_PORTS, ...GRID_LINE_PORTS },
      stage: (node) => /^(grid-|lineWidth-clamped$|lineGlow-clamped$)/.test(node.id) ? 'lines' : glyph.stage(node) };
  }
  // Number Field: its colour steps (Steps) have a folder of their own, Color Steps.
  if (type === 'number-field') {
    const glyph = glyphPresentation();
    return { ...glyph, labels: { ...glyph.labels, steps: msg('Color Steps') }, portLabels: { ...GLYPH_PORTS, ...NUMBER_FIELD_PORTS },
      stage: (node) => /^(tone-steps|steps-clamped$|quantized-tone)/.test(node.id) ? 'steps' : glyph.stage(node) };
  }
  // Pixel Code: the random draw inside each cell's window (Scramble) has a folder of its own, Scramble.
  if (type === 'pixel-code') {
    const glyph = glyphPresentation();
    return { ...glyph, labels: { ...glyph.labels, scramble: msg('Scramble') }, portLabels: { ...GLYPH_PORTS, ...PIXEL_CODE_PORTS },
      stage: (node) => /^(scramble-clamped$|rolled-index$|shifted-index$|index-)/.test(node.id) ? 'scramble' : glyph.stage(node) };
  }
  if (GLYPH_PRESENTATION_EFFECTS.has(type)) return glyphPresentation();
  return undefined;
}

function glyphPresentation(): EffectPresentationPlan {
  return {
    labels: { grid: msg('Cell Grid'), source: msg('Cell Sampling & Tone'), index: msg('Glyph Selection'), atlas: msg('Atlas Sampling'), appearance: msg('Ink & Appearance'), feedback: msg('Feedback Resolve') },
    portLabels: GLYPH_PORTS,
    stage: ({ id }) => /^(tiny-vec2|almost-vec2)$/.test(id) ? 'sources'
      : /^(ghost-current|ghost-history|ghost-resolved|ghost-faded|ghost-max|ghost-image|ghost-decay)/.test(id) ? 'feedback'
      : /^(cellSize-clamped$|safe-cell|grid$|scaled-uv|cell-id$|local-uv|half-vec2|sample-pixel|sample-uv$)/.test(id) ? 'grid'
        : /^(clamped-source|source-sample|source-split|tone$|luminance$|black-|blackLevel-clamped$)/.test(id) ? 'source'
          : /^(inverse-tone|mapped-tone|clamped-tone|safe-count|glyph-scaled|glyph-index|index-|shifted-index|wrapped-index|rolled-index$|roll-clamped$|cell-id-split|word-phase|word-index|brand-centered|brand-radius|brand-index|uv-split|contour-current|contour-index)/.test(id) ? 'index'
            : /^(safe-columns|safe-rows|column-ratio|atlas-|row-width|clamped-local)/.test(id) ? 'atlas' : 'appearance',
  };
}
