import shader from './shader.wgsl?raw';
import { catalogBaseParam, createCatalogEffect, ignoredBaseParams } from '../_shared/catalogEffect';
import { createGlyphEffect } from '../glyph/glyphEffectFactory';
import { createComputeEffect, VORONOI_CELL_SIZE_PARAM } from './computeEffectFactory';
import { CONTOUR_MAP_PARAMS, CONTOUR_MAP_PRESETS } from './contourMap';
import { CROSSHATCH_PARAMS, CROSSHATCH_PRESETS } from './crosshatch';
import { VECTOR_ENGRAVING_PARAMS, VECTOR_ENGRAVING_PRESETS } from './vectorEngraving';
import type { ComputeEffectDefinition, EffectPreset } from '../types';
import { amountWarnings, cellSizeWarnings } from '../pixel/cellGridParams';
import { msg } from '../../i18n';

/** Voronoi's named starting points (the Preset row of its card; docs/Features/effects/voronoi.md). */
export const VORONOI_PRESETS: readonly EffectPreset[] = [
  { id: 'stained-glass', name: msg('Stained Glass'), params: { scale: 40, amount: 1, speed: 0 } },
  { id: 'fine-crackle', name: msg('Fine Crackle'), params: { scale: 10, amount: 1, speed: 0.5 } },
  { id: 'glass-veil', name: msg('Glass Veil'), params: { scale: 28, amount: 0.5, speed: 0.5 } },
  { id: 'drifting-shards', name: msg('Drifting Shards'), params: { scale: 64, amount: 1, speed: 2 } },
];

export const voronoi: ComputeEffectDefinition = {
  ...createComputeEffect({
    id: 'voronoi',
    name: msg('Voronoi'),
    entryPoint: 'voronoiResolveCompute',
    animated: true,
    computeMode: 'jump-flood',
    params: {
      // 1080p pixels (voronoiSeedCompute), so preview quality, 4K and export show the same cells.
      scale: VORONOI_CELL_SIZE_PARAM,
      // The shared compute schema's Threshold never reached the Voronoi resolve: retired, not shown.
      threshold: { type: 'number', label: msg('Threshold'), default: 0.45, min: 0, max: 1, step: 0.01, group: msg('Style'), hidden: true,
        deprecated: msg('Voronoi has no Threshold; the value is ignored.') },
    },
  }),
  // The seeds drift with timeline time (Speed), so a paused playhead holds still and export matches the preview.
  requiresContinuousRender: false,
  timelineAnimated: true,
  paramWarnings: values => [
    ...(typeof values.scale === 'number' && values.scale < 4
      ? [`scale: ${values.scale} is below 4 px; Voronoi uses cells of 4 px (of a 1080p frame).`] : []),
    ...amountWarnings(values.amount),
  ],
  presets: VORONOI_PRESETS,
};
export const pixelSort: ComputeEffectDefinition = {
  ...createComputeEffect({
    id: 'pixel-sort',
    name: msg('Pixel Sort'),
    entryPoint: 'pixelSortCompute',
    category: 'analog',
    params: {
      scale: { type: 'number', label: msg('Segment Size'), default: 16, min: 4, max: 16, step: 1, group: msg('Structure') },
      amount: { type: 'number', label: msg('Amount'), default: 0.5, min: 0, max: 1, step: 0.01, animatable: true, group: msg('Style') },
    },
  }),
  experimental: msg('Sorts fixed runs of at most 16 pixels instead of brightness intervals, so smooth areas such as sky show a fine stripe texture at the run seams.'),
  // The sort works on fixed runs of at most 16 pixels (image.segment-sort-luma); say what renders.
  paramWarnings: values => [
    ...(typeof values.scale === 'number' && (values.scale < 4 || values.scale > 16)
      ? [`Segment Size ${values.scale} is outside 4 to 16 pixels and renders as ${Math.min(16, Math.max(4, Math.round(values.scale)))}.`] : []),
    ...(typeof values.amount === 'number' && (values.amount < 0 || values.amount > 1)
      ? [`Amount ${values.amount} is outside 0 to 1; values outside push sorted pixels past the original colours.`] : []),
    ...(typeof values.threshold === 'number' && values.threshold >= 1
      ? [`Threshold ${values.threshold} is at or above 1, so only pure white pixels can be replaced and the picture passes through almost unchanged.`] : []),
  ],
};

/** Quadtree Zoom's named starting points (the Preset row of its card; docs/Features/effects/quadtree-zoom.md). */
export const QUADTREE_ZOOM_PRESETS: readonly EffectPreset[] = [
  // Small cells that follow every edge: the picture stays readable, flat areas turn into calm tiles.
  { id: 'fine-print', name: msg('Fine Print'), params: { scale: 4, threshold: 0.005, amount: 1, speed: 0 } },
  // Chunky tiles on the figure and large squares on the stage (the 4 x 4 grid test keeps the figure in large blocks).
  { id: 'big-tiles', name: msg('Big Tiles'), params: { scale: 16, threshold: 0.015, amount: 1, speed: 0 } },
  // Tiles laid half over the original: a soft mosaic veil that keeps faces and lines.
  { id: 'tile-veil', name: msg('Tile Veil'), params: { scale: 8, threshold: 0.02, amount: 0.6, speed: 0.5 } },
  // The split threshold pulses quickly, so cells keep splitting and merging.
  { id: 'breathing-grid', name: msg('Breathing Grid'), params: { scale: 12, threshold: 0.025, amount: 0.9, speed: 3 } },
];

export const quadtreeZoom: ComputeEffectDefinition = {
  ...createComputeEffect({
    id: 'quadtree-zoom',
    name: msg('Quadtree Zoom'),
    entryPoint: 'quadtreeZoomCompute',
    animated: true,
    params: {
      // 1080p pixels (quadtreeEffectGraph: Cell Size folder), so preview quality, 4K and export show the same cells.
      scale: { type: 'number', label: msg('Minimum Cell'), default: 8, min: 2, max: 32, step: 1, unit: ' px', group: msg('Structure') },
      threshold: { type: 'number', label: msg('Detail Threshold'), default: 0.025, min: 0.001, max: 0.2, step: 0.001, group: msg('Structure') },
    },
  }),
  // The split pulses with timeline time (Speed), so a paused playhead holds still and export matches the preview.
  requiresContinuousRender: false,
  timelineAnimated: true,
  paramWarnings: (values, width, height) => [
    ...cellSizeWarnings('scale', values.scale, 2, width, height, 'Quadtree Zoom uses cells of 2 pixels'),
    ...amountWarnings(values.amount),
    ...(typeof values.threshold === 'number' && values.threshold <= 0
      ? [`threshold: ${values.threshold} is 0 or below, so every cell splits down to Minimum Cell.`] : []),
  ],
  presets: QUADTREE_ZOOM_PRESETS,
};
export const contour = createComputeEffect({
  id: 'contour',
  name: msg('Contour'),
  entryPoint: 'marchingSquaresCompute',
  colors: true,
  params: {
    scale: { type: 'number', label: msg('Cell Size'), default: 12, min: 4, max: 48, step: 1, group: msg('Structure') },
    threshold: { type: 'number', label: msg('Iso Level'), default: 0.5, min: 0, max: 1, step: 0.01, group: msg('Structure') },
  },
});
// Scale counts the bands (contourMapFragment: bands = scale x 0.35, from 60/7 = 3 bands as saved projects drew), the reverse of a cell size: its own role.
export const contourMap = createCatalogEffect({ id: 'contour-map', name: msg('Contour Map'), category: 'geometry', shader, entryPoint: 'contourMapFragment',
  params: { scale: catalogBaseParam('scale', { label: msg('Band Density'), styleRole: 'band-count', min: 9, renderMin: 60 / 7 }), ...CONTOUR_MAP_PARAMS },
  variantParam: 'lineWidth', angleSlotParam: 'fill', presets: CONTOUR_MAP_PRESETS, retired: ignoredBaseParams('Contour Map', ['angle']) });
export const contourType = createGlyphEffect({ id: 'contour-type', name: msg('Contour Type'), category: 'geometry', entryPoint: 'contourTypeFragment', defaultRamp: 'numeric', defaultCellSize: 20 });
// Line Spacing starts at 10 px for new cards (a face keeps its lines); saved projects without it read the old 14.
export const vectorTiling = createCatalogEffect({ id: 'vector-tiling', name: msg('Vector Engraving'), category: 'geometry', shader, entryPoint: 'vectorTilingFragment', scaleFloor: 3,
  params: { scale: catalogBaseParam('scale', { label: msg('Line Spacing'), unit: ' px', min: 3, default: 10, legacyDefault: 14 }),
    angle: catalogBaseParam('angle', { unit: '°' }), ...VECTOR_ENGRAVING_PARAMS }, variantParam: 'weight', presets: VECTOR_ENGRAVING_PRESETS });
export const crosshatch = createCatalogEffect({ id: 'crosshatch', name: msg('Crosshatch'), category: 'geometry', shader, entryPoint: 'crosshatchFragment', scaleFloor: 2,
  params: { scale: catalogBaseParam('scale', { label: msg('Line Spacing'), unit: ' px' }), ...CROSSHATCH_PARAMS }, variantParam: 'weight', presets: CROSSHATCH_PRESETS, retired: ignoredBaseParams('Crosshatch', ['angle']) });
export const embroidery = createCatalogEffect({ id: 'embroidery', name: msg('Embroidery'), category: 'geometry', shader, entryPoint: 'embroideryFragment', scaleFloor: 3, animated: true, retired: ignoredBaseParams('Embroidery', ['angle', 'colorB']) });
export const kilim = createCatalogEffect({ id: 'kilim', name: msg('Kilim Carpet'), category: 'geometry', shader, entryPoint: 'kilimFragment', scaleFloor: 4, retired: ignoredBaseParams('Kilim Carpet', ['angle']) });
export const outline = createCatalogEffect({ id: 'outline', name: msg('Outline'), category: 'geometry', shader, entryPoint: 'outlineFragment', animated: true, retired: ignoredBaseParams('Outline', ['scale', 'angle']) });
export const bricks = createCatalogEffect({ id: 'bricks', name: msg('Toy Bricks'), category: 'geometry', shader, entryPoint: 'bricksFragment', scaleFloor: 5, animated: true, retired: ignoredBaseParams('Toy Bricks', ['angle', 'colorA', 'colorB']) });

export { splatExploration } from './splat-exploration';
export { meshMorph } from './meshMorph';
export { projectorLight } from './projectorLight';
