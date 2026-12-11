import type { EffectPresentationPlan } from './effectPresentationPlans';
import { msg } from '../../i18n';

/** Folders and port labels of the Acuarela watercolour recipe (acuarelaWatercolorGraph.ts), in pipeline order. */
export function acuarelaPresentationPlan(type: string): EffectPresentationPlan | undefined {
  if (type !== 'acuarela') return undefined;
  return {
    labels: { premultiply: msg('Premultiplied Source (cached)'), space: msg('Frame & Paper Coordinates'), bleed: msg('Wet Patches & Bleed'),
      wash: msg('Pigment Wash (edge-aware, cached)'), soften: msg('Second Wash & Wet Bleeding (cached)'), edges: msg('Edge Pooling'),
      simplify: msg('Simplify (tones)'), paper: msg('Paper & Granulation'), blooms: msg('Blooms'), pigment: msg('Pigment Density'),
      shadows: msg('Shadow Pigment'), finish: msg('Paper Light, Lift & Mix') },
    portLabels: { 'source-cache': msg('Premultiplied Source'), 'space-scale': msg('Pixel Scale'), 'space-texel': msg('Texel'), 'space-q': msg('Frame Position'),
      'space-px': msg('Position (1080p px)'), 'space-px-raw': msg('Pixel Position'), 'space-flow-time': msg('Flow Time'), wet: msg('Wet Patches'), 'wet-read-uv': msg('Read Position'),
      'wet-bleed-positive': msg('Bleed (≥ 0)'), 'wet-half-vec2': msg('Half (0.5, 0.5)'), 'wash-size-positive': msg('Wash (≥ 0)'), 'wash-jitter-noise': msg('Tap Jitter'),
      'pool-wash-rgb-split:alpha': msg('Wash Alpha'),
      'wash-sigma': msg('Wash Sigma (px)'), 'wash-range': msg('Colour Tolerance'), 'wash-weight': msg('Tap Weight'), 'wash-first-cache': msg('First Wash'),
      'wash-soft-sigma': msg('Second Sigma (px)'), 'wash-soft-range': msg('Wet Colour Tolerance'), 'wash-cache': msg('Pigment Wash'),
      'pool-wash-rgb': msg('Wash Colour'), 'pool-wash-luma': msg('Wash Luminance'), 'pool-mean-rgb': msg('Neighbourhood Colour'), 'pool-contrast': msg('Local Contrast'), 'pool-density': msg('Edge Pooling'),
      'tone-rgb': msg('Simplified Colour'), 'shade-rgb': msg('Shadow-lifted Colour'),
      'paper-height': msg('Paper Height'), 'paper-light': msg('Paper Relief'), 'paper-visibility': msg('Paper Visibility'), 'paper-granulation': msg('Granulation'),
      'bloom-density': msg('Blooms'), 'density-terms': msg('Pigment Excess'), 'density-more-eased': msg('More Pigment (eased)'),
      'density-less-eased': msg('Less Pigment (eased)'), 'density-excess': msg('Eased Excess'), 'density-colour': msg('Colour C'), 'density-transmission': 'C − C²',
      density: msg('Pigment Density'), 'density-painted': msg('Painted Colour'), 'finish-rgb': msg('Lit & Lifted'), 'result:image': msg('Watercolour'),
      // Inner cards, so recipe pictures and the editor name their cables instead of showing bare "Multiply" or "Add".
      'wet-field': msg('Wet Field Noise'), 'wet-patch': msg('Wet Area'), 'wet-bleed-share-raw': msg('Bleed ÷ 10'), 'wet-bleed-share': msg('Bleed Share'),
      'wet-wobble': msg('Wobble Noise'), 'wet-wobble-centered': msg('Wobble (−0.5 to 0.5)'), 'wet-reach-share': msg('0.25 + 0.5 Wet'), 'wet-reach-raw': msg('Wobble Reach'),
      'wet-reach-1080': msg('Capped Reach'), 'wet-reach-px': msg('Reach (px)'), 'wet-reach-double': msg('2 × Reach (px)'), 'wet-offset-px': msg('Wobble Offset (px)'), 'wet-offset': msg('Wobble Offset'),
      'wash-widening': msg('1 + 0.3 Wet'), 'wash-sigma-1080': msg('Sigma (1080p px)'), 'wash-index-jittered': msg('Jittered Tap'), 'wash-tap': msg('Tap Colour'),
      'wash-colour-distance': msg('Colour Distance²'), 'wash-range-term': msg('Colour Term'), 'wash-spatial-term': msg('Distance Term'), 'wash-exponent-positive': msg('Exponent'),
      'wash-soft-dry': msg('0.6 Wash'), 'wash-soft-bleed': msg('0.25 Bleed'), 'wash-soft-bleed-wet': msg('0.25 Bleed × Wet'), 'wash-soft-sigma-1080': msg('Second Sigma (1080p px)'),
      'wash-soft-tap': msg('Tap Colour'), 'wash-soft-colour-distance': msg('Colour Distance²'), 'wash-soft-range-term': msg('Colour Term'), 'wash-soft-spatial-term': msg('Distance Term'),
      'wash-soft-exponent-positive': msg('Exponent'), 'wash-soft-weight': msg('Tap Weight'),
      'pool-weight': msg('Tap Weight'), 'pool-mean-luma': msg('Neighbourhood Luminance'), 'pool-contrast-negative': msg('− Local Contrast'), 'pool-dark-side': msg('Dark Side'),
      'pool-light-side': msg('Light Side'), 'pool-darkening': msg('Dark Side × 1.5'), 'pool-lightening': msg('Light Side × 0.25'), 'pool-shape': msg('Pooling Shape'),
      'pool-dryness': msg('1 − 0.6 Wet'), 'pool-shape-dry': msg('Pooling (drier)'),
      'paper-position': msg('Paper Position'), 'paper-slope': msg('Paper Slope'), 'paper-relief-raw': msg('Slope × 4'), 'paper-light-raw': msg('0.5 + Slope × 4'),
      'paper-bell': msg('Mid-tone Share'), 'paper-pigment': msg('Pigment Amount'), 'paper-valley': msg('Valley Depth'), 'paper-settling': msg('Settled Pigment'),
      'paper-uneven-share': msg('Uneven Density'), 'paper-granulation-raw': msg('Granulation Shape'), 'paper-granulation-shape': msg('Visible Granulation'),
      'bloom-field-base': msg('Bloom Noise'), 'bloom-fringe-share': msg('Ragged Fringe'), 'bloom-field': msg('Bloom Field'), 'bloom-inside': msg('Bloom Inside'),
      'bloom-rim-exponent': msg('−10000 × Distance²'), 'bloom-rim': msg('Bloom Rim'), 'bloom-rim-share': msg('Rim × 1.1'), 'bloom-inside-share': msg('Inside × 0.5'),
      'bloom-shape': msg('Bloom Shape'), 'bloom-gate-field': msg('Gate Noise'), 'bloom-gate': msg('Bloom Gate'), 'bloom-local-contrast': msg('|Local Contrast|'),
      'bloom-busy': msg('Busy Area'), 'bloom-flat': msg('Flat Area'), 'bloom-place': msg('Bloom Place'), 'bloom-placed': msg('Placed Bloom'),
      'tone-scaled': msg('Luminance × 6'), 'tone-floor': msg('Tone Below'), 'tone-fraction': msg('Between Tones'), 'tone-step': msg('Soft Step'), 'tone-level-scaled': msg('Tone × 6'),
      'tone-level': msg('Tone Level'), 'tone-luma-safe': msg('Luminance (safe)'), 'tone-ratio': msg('Tone ÷ Luminance'), 'tone-quantized': msg('Toned Colour'), 'tone-amount': msg('Simplify (0 to 1)'),
      'density-pool-granulation': msg('Pooling + Granulation'), 'density-more': msg('More Pigment'), 'density-more-decay': msg('e^−More'), 'density-less': msg('Less Pigment'),
      'density-less-decay': msg('e^Less'), 'density-colour-squared': 'C²', 'density-change': msg('Pigment Change'),
      'shade-clamped': msg('Painted (0 to 1)'), 'shade-pigment:rgb': msg('Indigo Pigment'), 'shade-white:rgb': msg('White'), 'shade-paper-share': msg('1 − Indigo'),
      'shade-scaled': msg('Colour × (1 − Indigo)'), 'shade-lifted': msg('Lifted to Indigo'), 'shade-amount': msg('Shadow Pigment (0 to 1)'),
      'finish-light-centered': msg('Relief − 0.5'), 'finish-relief-visible': msg('Visible Relief'), 'finish-relief-amount': msg('Relief × Paper'), 'finish-relief-raw': msg('1 + Relief'),
      'finish-relief': msg('Relief Light'), 'finish-lit': msg('Lit Colour'), 'finish-lift-clamped': msg('Lift (0 to 1)'), 'finish-lift': msg('Lift Share'), 'finish-white:rgb': msg('White'),
      'finish-lifted': msg('Lifted Colour'), 'finish-alpha': msg('Wash Alpha'), 'finish-painted-rgb': msg('Painted × Alpha'), 'finish-painted:image': msg('Painted'),
      'finish-original:image': msg('Original'), 'finish-mix': msg('Mix (0 to 1)'), 'finish-mixed': msg('Mixed'), 'finish-straight': msg('Straight Colour'),
      'finish-original-vec4': msg('Original (RGBA)'), 'finish-painted-vec4': msg('Painted (RGBA)'), 'finish-relief-share': msg('Relief × 0.25'),
      'wet-field-position': msg('Wet Field Position'), 'wet-wobble-x': msg('Wobble Noise X'), 'wet-wobble-y': msg('Wobble Noise Y'),
      'wash-range-denominator': msg('2 × Tolerance²'), 'wash-soft-range-denominator': msg('2 × Tolerance²'), 'wash-tap-uv': msg('Tap Position'), 'wash-soft-tap-uv': msg('Tap Position'),
      'wash-exponent': msg('− Exponent'), 'wash-soft-exponent': msg('− Exponent'),
      'paper-height-position': msg('Grain Position'), 'paper-height-x': msg('Height (right)'), 'paper-height-y': msg('Height (below)'), 'paper-slope-x': msg('Slope Right'),
      'paper-slope-y': msg('Slope Below'), 'paper-valley-gained': msg('Valley × 1.3'), 'paper-pigment-share': msg('0.3 + Pigment'), 'paper-light-gained': msg('Mid-tone Share × 0.8'),
      'paper-uneven': msg('Uneven Noise'), 'paper-uneven-centered': msg('Uneven − 0.5'), 'shade-pigment-vec3': msg('Indigo (0.08, 0.09, 0.14)'),
      'bloom-rim-distance': msg('Field − 0.6'), 'bloom-rim-distance-squared': msg('Distance²'), 'density-more-exponent': msg('− More') },
    // Saved smoke-recipe graphs reuse ids such as `density` and `result` for other values.
    portLabelsApply: graph => !graph.nodes.some(node => node.operator === 'image.frame-history'),
    stage: ({ id }) => /^source-/.test(id) ? 'premultiply' : /^(space-|coverage-floor$|reference-height$)/.test(id) ? 'space'
      : /^wet(-|$)/.test(id) ? 'bleed' : /^(wash-soft-|wash-cache$)/.test(id) ? 'soften' : /^wash-/.test(id) ? 'wash'
        : /^pool(-|$)/.test(id) ? 'edges' : /^tone-/.test(id) ? 'simplify' : /^shade-/.test(id) ? 'shadows' : /^paper-/.test(id) ? 'paper'
          : /^bloom-/.test(id) ? 'blooms' : /^density(-|$)/.test(id) ? 'pigment' : 'finish',
  };
}
