import type { EffectPresentationPlan } from './effectPresentationPlans';
import { msg } from '../../i18n';

/** Lines & Engraving looks of the pattern engine (geometryFragmentEffectGraphs.ts): their stage folders in the Nodes tab. */
export function linesLookPresentationPlan(type: string): EffectPresentationPlan | undefined {
  // Crosshatch: the three line grids, the picture and its tone, how wide each line is drawn, which layers the tone lets through, ink and paper.
  if (type === 'crosshatch') return {
    labels: { grid: msg('Line Grid (Line Spacing)'), source: msg('Picture & Tone'), width: msg('Line Width (Line Weight)'), layers: msg('Tone Layers'), finish: msg('Ink & Paper (Amount)') },
    portLabels: { 'pattern-pixel': msg('Position in Lines'), 'first-distance': msg('Distance to Line'), 'second-distance': msg('Distance to Line'),
      'third-distance': msg('Distance to Line'), first: msg('Line'), second: msg('Line'), third: msg('Line'), 'first-width': msg('Half Width'), 'second-width': msg('Half Width'),
      'third-width': msg('Half Width'), 'first-gated': msg('Layer 1'), 'second-gated': msg('Layer 2'), 'third-gated': msg('Layer 3'), 'dark-hatch': msg('Layers 2 + 3'), hatch: msg('Hatch'),
      'source-tone': msg('Tone'), 'source-color:rgb': msg('Picture RGB'), 'source-color:alpha': msg('Picture Alpha'), styled: msg('Drawing') },
    stage: ({ id }) => /^(color-[ab]-rgb|styled|mixed|combined)$/.test(id) ? 'finish'
      : /^(source|source-color|source-tone|clamped-uv|clamp-m(in|ax)-vec2)$/.test(id) ? 'source'
      : /^(hatch|dark-hatch)$|-gate(d)?$/.test(id) ? 'layers'
        : /^(weight|(first|second|third)(-(below-limit|darkness|heavy|width|low|high|smooth|soft|edge-pixels))?$)/.test(id) ? 'width' : 'grid',
  };
  // Vector Engraving: the turned line grid, the picture and its averaged tone, the wave, the line width, ink and paper.
  if (type === 'vector-tiling') return {
    labels: { grid: msg('Line Grid (Line Spacing, Angle)'), source: msg('Picture & Tone'), filter: msg('Cell Filter'), wave: msg('Wave'), width: msg('Line Width (Line Weight)'),
      finish: msg('Ink & Paper (Amount)') },
    portLabels: { rotated: msg('Turned Pixel'), 'safe-scale-pixels': msg('Line Spacing (px)'), 'line-position': msg('Position in Lines'), 'line-components:x': msg('Along'), 'line-components:y': msg('Across'),
      'tap-0-sample': msg('Averaged Picture'), tone: msg('Tone'), darkness: msg('Darkness'), wave: msg('Wave'), 'wave-depth': msg('Wave Depth'), 'waved-across': msg('Across, Waved'),
      'engraving-distance': msg('Distance to Line'), 'heavy-width': msg('Heavy Width'), 'line-width': msg('Half Width'), engraving: msg('Line'),
      'source-color:rgb': msg('Picture RGB'), 'source-color:alpha': msg('Picture Alpha'), styled: msg('Drawing'),
      'cell-filter': msg('Cell Filter (cached)'), 'cell-filter-rows': msg('Row Average (cached)'), 'cell-filter-width': msg('Box Width (px)'), 'cell-filter-taps': msg('Reads per Row'),
      'cell-filter-srgb': msg('Average Colour') },
    stage: ({ id }) => /^cell-filter/.test(id) ? 'filter'
      : /^(color-[ab]-rgb|styled|mixed|combined)$/.test(id) ? 'finish'
      : /^(source|source-color|clamped-uv|clamp-m(in|ax)-vec2|tap-0-sample(-clamped-uv)?|tone|darkness)$/.test(id) ? 'source'
      : /^(wave(-phase|-depth|-offset)?|waved-across|engraving-(fraction|offset|distance))$/.test(id) ? 'wave'
      : /^(weight(-clamped)?|darkness-width|heavy-width|line-width|hairline(-share|-width|-pixels)?|edge-(soft|pixels)|engraving(-low|-high|-smooth)?)$/.test(id) ? 'width' : 'grid',
  };
  // Contour Map: the averaged picture (Smoothing), its height and slope, the band colours (Band Density, Fill), the lines on
  // the band edges (Line Width), ink and paper.
  if (type === 'contour-map') return {
    labels: { source: msg('Picture & Tone'), filter: msg('Smoothing'), height: msg('Height & Slope (Band Density)'), bands: msg('Bands (Fill, Ink, Paper)'),
      lines: msg('Lines (Line Width)'), finish: msg('Drawing (Amount)') },
    portLabels: { levels: msg('Bands'), 'tap-0-tone': msg('Tone'), 'tap-1-tone': msg('Tone Right'), 'tap-2-tone': msg('Tone Left'), 'tap-3-tone': msg('Tone Below'),
      'tap-4-tone': msg('Tone Above'), height: msg('Height'), 'safe-slope': msg('Slope (bands/px)'), 'nearest-edge': msg('Nearest Edge'), 'edge-distance': msg('Distance to Edge (px)'),
      'line-coverage': msg('Line Cover'), 'inner-edge': msg('Inner Edge'), line: msg('Line'), quantized: msg('Band Position'), 'band-color': msg('Band Colour'),
      'filled-band': msg('Filled Band'), 'source-color:rgb': msg('Picture RGB'), 'source-color:alpha': msg('Picture Alpha'), styled: msg('Drawing'),
      'cell-filter': msg('Smoothed Picture (cached)'), 'cell-filter-rows': msg('Row Average (cached)'), 'cell-filter-width': msg('Box Width (px)'),
      'cell-filter-taps': msg('Reads per Row'), 'cell-filter-srgb': msg('Average Colour') },
    // The 1080p frame scale sits with Smoothing (it also feeds Line Width), and Ink and Paper enter with the bands they
    // tint, so no folder feeds one that feeds it back.
    stage: ({ id }) => /^(cell-filter|smoothing|frame-)/.test(id) ? 'filter'
      : /^(styled|mixed|combined)$/.test(id) ? 'finish'
      : /^(source|source-color|clamped-uv|clamp-m(in|ax)-vec2|pixel-(step|left|up)(-components)?|one-vec2)$|^tap-\d/.test(id) ? 'source'
      : /^(line|lineWidth)|^(edge-above-black|edge-below-white|half-edge|last-edge|half-step|inner-edge)$/.test(id) ? 'lines'
      : /^(color-[ab]-rgb|band-(index|position|color|count|steps)|bands-minus-one|quantized|fill(-clamped)?|filled-band)$/.test(id) ? 'bands'
        : 'height',
  };
  return undefined;
}
