import type { EffectPresentationPlan } from './effectPresentationPlans';
import { msg } from '../../i18n';

/** Folder names and port labels of the Kaleidoscope, Mirror, RGB Split, Pixelate, Blockify, Block Mosaic, Quadtree Zoom and Voronoi recipes. */
const READ = /-(mirrored-uv|clamped-uv|edge-uv|sample|low-px|high-uv|high-px|low-min|high-min|inside-px|inside-centered|coverage|weight|read)$/;
const STRAIGHT = /^cell-(split|alpha|alpha-floor|safe-alpha|rgb)$/;
const COMMON_PORTS = { 'source-cache': msg('Premultiplied Source'), 'result:image': msg('Result'), 'one-vec2': '(1, 1)' };
const SPACE_PORTS = { 'space-center': msg('Centre'), 'space-scale': msg('Shape Scale'), 'space-p': msg('Offset'), 'space-p-split:x': msg('Offset X'), 'space-p-split:y': msg('Offset Y') };
const CELL_PORTS = { 'pixel-scale': msg('Pixel Scale'), 'cell-px': msg('Cell (px)'), 'tile-px': msg('Tile (px)'), 'tile-size': msg('Tile Size'), pixel: msg('Pixel'), origin: msg('Grid Origin'),
  'from-origin': msg('From Origin'), 'grid-start': msg('Cell Start'), 'grid-end': msg('Cell End'), 'grid-low': msg('Cell Start (in frame)'), 'grid-high': msg('Cell End (in frame)'),
  'row-count': msg('Cell Width'), 'column-count': msg('Cell Height'), 'row-taps': msg('Taps'), 'column-taps': msg('Taps'), 'row-position': msg('Read Pixel'), 'column-position': msg('Read Pixel'),
  'row-weight': msg('Texels Read'), 'column-weight': msg('Texels Read'), 'row-cache': msg('Row Averages'), 'column-image': msg('Cell Average'), 'cell-rgb': msg('Cell Colour'),
  'row-sequence:index': msg('Tap Index'), 'column-sequence:index': msg('Tap Index'), poster: msg('Posterized'), 'levels-count': msg('Levels'), 'mix-amount': msg('Amount (0–1)'),
  'is-large': msg('Large Tile'), 'large-px': msg('Large Tile (px)'), hash: msg('Random'), 'time-step': msg('Shuffle Step'), 'grout-px': msg('Grout (px)'), 'edge-distance': msg('Distance to Edge'),
  'tile-coverage': msg('Tile Coverage'), mosaic: msg('Tiles & Grout'), 'mixed-image': msg('Mixed'), 'large-position': msg('Large Grid Position'), 'large-index': msg('Large Tile Index'),
  'hash-input': msg('Shuffled Key'), 'group-hash': msg('Group Random'), 'shuffle-seed': msg('Shuffle Seed'), 'large-cell': msg('Large Tile Size'), 'time-step-vec2': msg('Shuffle Step'),
  'shuffle-rate': msg('Shuffle Rate'), 'shuffle-scaled': msg('Scaled Step'), 'group-key': msg('Group Key'), bayer: msg('Bayer Threshold'),
  'bayer-cell': msg('Bayer Cell'), 'dither-amount': msg('Dither (0–1)'), 'poster-step': msg('Level Step'), 'dither-shadow-guard': msg('Shadow Guard'), 'dither-guarded': msg('Guarded Dither'),
  'poster-centred': msg('Scaled + 0.5'), 'grid-index': msg('Cell Index'), 'grid-low-split:x': msg('Cell Start X'), 'grid-high-split:x': msg('Cell End X'), 'grid-low-split:y': msg('Cell Start Y'),
  'grid-high-split:y': msg('Cell End Y'), 'resolution-split:x': msg('Frame Width'), 'resolution-split:y': msg('Frame Height'), 'uv-split:x': msg('UV X'), 'uv-split:y': msg('UV Y') };

export function mirrorPixelPresentationPlan(type: string): EffectPresentationPlan | undefined {
  const finish = (id: string) => /^(result|coverage-floor)/.test(id);
  // Kaleidoscope's folder ports read 'One Vector' instead of '(1, 1)' (not 'One', which sits beside the scalar 'one'), as on Twirl and Wave, and the two
  // patterns it crossfades (A: the whole Segments count below, B: the next one) carry their letter.
  if (type === 'kaleidoscope') return {
    labels: { premultiply: msg('Premultiplied Source (cached)'), space: msg('Centre & Shape'), fold: msg('Wedge Fold'), reads: msg('Frame Edges & Reads'), finish: msg('Crossfade & Straight Alpha') },
    portLabels: { ...COMMON_PORTS, ...SPACE_PORTS, 'base-angle': msg('Angle'), angle: msg('Turned Angle'), 'source-angle': msg('Source Angle'), radius: msg('Radius'),
      'read-radius': msg('Read Radius'), 'segment-count': msg('Segments'), 'segments-low': msg('Count A'), 'segments-high': msg('Count B'), 'segments-blend': msg('Crossfade'),
      'fold-low-folded': msg('Folded Angle'), 'fold-high-folded': msg('Folded Angle'), 'fold-low-position-uv': msg('Read Position A'), 'fold-high-position-uv': msg('Read Position B'),
      'fold-low-read': msg('Pattern A'), 'fold-high-read': msg('Pattern B'),
      'fold-mix': msg('Crossfaded'), 'fold-low-wedge': msg('Wedge'), 'fold-high-wedge': msg('Wedge'), 'fold-low-turned': msg('Read Angle'), 'fold-high-turned': msg('Read Angle'),
      'fold-low-moved': msg('Read Offset'), 'fold-high-moved': msg('Read Offset'), 'one-vec2': msg('One Vector') },
    stage: ({ id }) => /^source-/.test(id) ? 'premultiply' : finish(id) || /^fold-(mix|image|low-vec4|high-vec4)$/.test(id) ? 'finish'
      : /^edge-/.test(id) || /^fold-(low|high)/.test(id) && READ.test(id) ? 'reads'
        : /^space-/.test(id) || id === 'one-vec2' ? 'space' : 'fold',
  };
  // Mirror's folder ports read 'One Vector' instead of '(1, 1)' (not 'One', which sits beside the scalar 'one'), as on Kaleidoscope, Twirl and Wave.
  if (type === 'mirror') return {
    labels: { premultiply: msg('Premultiplied Source (cached)'), space: msg('Centre'), reflect: msg('Mirror Lines'), reads: msg('Frame Edges & Read'), finish: msg('Straight Alpha Output') },
    portLabels: { ...COMMON_PORTS, ...SPACE_PORTS, local: msg('Turned Offset'), 'keep-sign': msg('Kept Side'), reflected: msg('Reflected Offset'), moved: msg('Turned Back'),
      'mirror-position-uv': msg('Read Position'), 'one-vec2': msg('One Vector') },
    stage: ({ id }) => /^source-/.test(id) ? 'premultiply' : finish(id) ? 'finish'
      : /^edge-/.test(id) || /^mirror-/.test(id) && READ.test(id) ? 'reads' : /^space-/.test(id) || id === 'one-vec2' ? 'space' : 'reflect',
  };
  // RGB Split's folder ports read 'One Vector' instead of '(1, 1)' (not 'One', which sits beside the scalar 'one'), as on Mirror and Kaleidoscope.
  if (type === 'rgb-split') return {
    labels: { premultiply: msg('Premultiplied Source (cached)'), offset: msg('Split Offset'), reads: msg('Channel Reads & Frame Edges'), finish: msg('Channel Merge & Straight Alpha') },
    portLabels: { ...COMMON_PORTS, direction: msg('Direction'), 'length-px': msg('Length (px)'), 'linear-offset': msg('Offset'), 'lens-offset': msg('Lens Offset'), offset: msg('Split Offset'),
      'red-uv': msg('Red Read'), 'blue-uv': msg('Blue Read'), 'red-vec4': msg('Red Plate'), 'green-vec4': msg('Green Plate'), 'blue-vec4': msg('Blue Plate'),
      'red-read': msg('Red Plate'), 'green-read': msg('Green Plate'), 'blue-read': msg('Blue Plate'),
      alpha: msg('Union Alpha'), combined: msg('Merged Channels'), 'one-vec2': msg('One Vector') },
    stage: ({ id }) => /^source-/.test(id) ? 'premultiply' : finish(id) || /^(red|green|blue)-(vec4|split)$|^alpha|^combined/.test(id) ? 'finish'
      : /^edge-|^green-read$/.test(id) || /^(red|blue)-/.test(id) && READ.test(id) ? 'reads' : 'offset',
  };
  if (['pixelate', 'blockify', 'block-mosaic'].includes(type)) return {
    labels: { premultiply: msg('Premultiplied Source (cached)'), size: msg('Cell Size'), position: msg('Pixel Position'), grid: msg('Centred Cell Grid'), tiles: msg('Large Tiles'), row: msg('Row Average (cached)'),
      column: msg('Column Average'), poster: msg('Posterize'), grout: msg('Grout'), mix: msg('Mix with Original'), finish: msg('Straight Alpha Output') },
    portLabels: { ...COMMON_PORTS, ...CELL_PORTS },
    stage: ({ id }) => /^source-/.test(id) ? 'premultiply' : finish(id) ? 'finish'
      : /^row-/.test(id) || id === 'pairs-limit' ? 'row' : /^column-/.test(id) ? 'column'
        : /^(cell-px|tile-px|short-side|pixel-scale)/.test(id) ? 'size'
          : /^(levels|poster|bayer|dither)/.test(id) || type === 'blockify' && STRAIGHT.test(id) ? 'poster'
            : /^(grout|edge-|tile-inside|tile-coverage|mosaic$)/.test(id) || STRAIGHT.test(id) ? 'grout'
              : /^(effect-|original|mix-|mixed)/.test(id) ? 'mix'
                : /^(large-|time-|hash|is-large|tile-size|group-|shuffle-)/.test(id) ? 'tiles'
                  : /^(pixel|origin-raw|origin|from-origin|zero-vec2|half-vec2)$/.test(id) ? 'position' : 'grid',
  };
  // Quadtree Zoom (quadtreeEffectGraph.ts): size in 1080p pixels, the adaptive split, the tile colour, then edges and mix.
  if (type === 'quadtree-zoom') return {
    labels: { split: msg('Cell Size & Split'), colour: msg('Cell Colour'), shade: msg('Tile Edges'), mix: msg('Mix with Original') },
    portLabels: { 'pixel-scale': msg('Pixel Scale'), 'minimum-px': msg('Minimum (px)'), 'partition:origin': msg('Cell Origin'), 'partition:size': msg('Cell Size (px)'),
      pixel: msg('Pixel'), 'half-size': msg('Half Cell'), center: msg('Cell Centre'), 'center-alpha': msg('Centre Alpha'), 'cell-color': msg('Cell Colour'),
      'edge-distance': msg('Distance to Edge'), style: msg('Shade'), 'original-color:rgb': msg('Original'), 'original-color:alpha': msg('Alpha'), styled: msg('Shaded Tile'), mixed: msg('Mixed'), 'amount-clamped': msg('Amount (0–1)') },
    stage: ({ id }) => /^(short-side|pixel-scale|minimum-px|pixel-unfloored|pixel|partition)$/.test(id) ? 'split'
      : /^(half-size|half-vector|center|sampled-color|original-sample|original-color|cell-color)/.test(id) ? 'colour'
        : /^(amount-clamped|mixed|combined)$/.test(id) ? 'mix' : 'shade',
  };
  // Voronoi (voronoiEffectGraph.ts): seeds and their distance field, the nearest seed's colour, the cell edges, then the mix.
  if (type === 'voronoi') return {
    labels: { seeds: msg('Seeds & Distance Field'), colour: msg('Cell Colour'), edges: msg('Cell Edges'), mix: msg('Mix with Original') },
    portLabels: { seeds: msg('Seed Field'), 'jump-flood': msg('Nearest Seed Field'), pixel: msg('Pixel'), 'current-seed': msg('Seed Record'), 'current-seed-pixel': msg('Seed Pixel'), 'current-components:x': msg('Seed X'), 'current-components:y': msg('Seed Y'),
      valid: msg('Has Seed'), 'source-pixel': msg('Read Pixel'), 'nearest-color:rgb': msg('Seed Colour'), 'nearest-color:alpha': msg('Seed Alpha'), 'seed-alpha': msg('Seed Alpha'),
      'original-color:rgb': msg('Original'), 'original-color:alpha': msg('Alpha'), 'cell-color': msg('Cell Colour'), 'right-pixel': msg('Right Pixel'), 'down-pixel': msg('Pixel Below'),
      'right-seed': msg('Right Seed'), 'down-seed': msg('Seed Below'), 'neighbor-distance': msg('Seed Distance'), border: msg('Edge'), 'style-scale': msg('Shade'),
      styled: msg('Shaded Cell'), mixed: msg('Mixed'), 'amount-clamped': msg('Amount (0–1)') },
    stage: ({ id }) => /^(seeds|jump-flood)$/.test(id) ? 'seeds'
      : /^(amount-clamped|mixed|combined)$/.test(id) ? 'mix'
        : /^(pixel|current-seed|current-components|current-seed-pixel|valid|source-pixel|nearest-sample|nearest-color|original-sample|original-color|seed-alpha|cell-color)$/.test(id)
          ? 'colour' : 'edges',
  };
  return undefined;
}
