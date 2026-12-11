import { msg } from '../../i18n';
/** Block Silhouette recipe limits shared by the effect definition (inspector, tool notes) and its graph. */
export const BLOCK_SILHOUETTE_SIZE_RANGE = [2, 200] as const;
export const BLOCK_SILHOUETTE_GRID_RANGE = [4, 400] as const;
export const BLOCK_SILHOUETTE_MARK_RANGE = [1, 24] as const;
/** Where marks may sit: where the outline passes, on Ink, on Paper, or everywhere. */
export const BLOCK_SILHOUETTE_AREA_OPTIONS = [
  { value: 'edges', label: msg('Edges') },
  { value: 'ink', label: msg('Ink') },
  { value: 'paper', label: msg('Paper') },
  { value: 'everywhere', label: msg('Everywhere') },
] as const;
export const BLOCK_SILHOUETTE_MARK_OPTIONS = [
  { value: 'none', label: msg('None') },
  { value: 'dots', label: msg('Dots') },
  { value: 'crosses', label: msg('Crosses') },
] as const;
/** What decides Ink: the block's brightness against Threshold, or how far its colour differs from the frame
 * edge in the same row (a render on a studio backdrop or gradient, where the object is as bright as the background). */
export const BLOCK_SILHOUETTE_MEASURE_OPTIONS = [
  { value: 'brightness', label: msg('Brightness') },
  { value: 'edge', label: msg('Differs from edge') },
] as const;
