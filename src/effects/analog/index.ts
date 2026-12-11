import shader from './shader.wgsl?raw';
import { createCatalogEffect } from '../_shared/catalogEffect';
import type { EffectParam } from '../types';
import { clampedValueNotes } from './analogParamWarnings';
import { RIBBON_SCAN_EDGE_OPTIONS, RIBBON_SCAN_MIN_RIBBONS } from './ribbonScanLimits';
import { msg } from '../../i18n';

export { analogSignalLab } from './signal-lab';
export { crtScreen } from './crtScreen';
export { glitch } from './glitch';
export { blockDissolve } from './blockDissolve';
export { dataHud } from './dataHud';
export { blockSilhouette } from './blockSilhouette';
export { pixelSortBands } from './pixelSortBands';
export { blockCloud } from './blockCloud';
export { flowMosh } from './flowMosh';
export { filmPrism } from './filmPrism';

const NO_ANGLE = (name: string) => `${name} has no angle; the value is ignored.`;
const NO_COLORS = (name: string) => ({ colorA: `${name} has no ink color; the value is ignored.`, colorB: `${name} has no paper color; the value is ignored.` });
/** A count or size whose recipe has a floor: values below it render as the floor (said, not silent). */
const floorNote = (label: string, floor: number) => (values: Record<string, number | boolean | string>) =>
  typeof values.scale === 'number' && values.scale < floor ? [`${label} ${values.scale} is below ${floor} and renders as ${floor}.`] : [];

export const crystal = createCatalogEffect({
  id: 'crystal', name: msg('Crystal Glass'), category: 'analog', shader, entryPoint: 'crystalFragment', animated: true,
  params: {
    scale: { type: 'number', label: msg('Facets'), default: 14, min: 4, max: 80, step: 1, group: msg('Pattern'), styleRole: 'facet-count' },
    amount: { type: 'number', label: msg('Refraction'), default: 0.3, min: 0, max: 1, step: 0.01, group: msg('Style'), styleRole: 'refraction' },
    speed: { type: 'number', label: msg('Shimmer Speed'), default: 1, min: 0, max: 5, step: 0.05, group: msg('Motion') },
  },
  retired: { angle: NO_ANGLE('Crystal Glass'), ...NO_COLORS('Crystal Glass') },
  paramWarnings: floorNote('Facets', 4),
  experimental: msg('Facets are squares of the frame (they stretch with its shape) with hard seams, and strong Refraction doubles edges into ghost copies.'),
});
export const glassDispersion = createCatalogEffect({
  id: 'glass-dispersion', name: msg('Glass Dispersion'), category: 'analog', shader, entryPoint: 'glassDispersionFragment', scaleFloor: 4, animated: true,
  params: {
    scale: { type: 'number', label: msg('Cell Size (px)'), default: 14, min: 4, max: 80, step: 1, group: msg('Pattern') },
    amount: { type: 'number', label: msg('Dispersion'), default: 0.3, min: 0, max: 1, step: 0.01, group: msg('Style'), styleRole: 'dispersion' },
    speed: { type: 'number', label: msg('Pulse Speed'), default: 1, min: 0, max: 5, step: 0.05, group: msg('Motion') },
  },
  retired: { angle: NO_ANGLE('Glass Dispersion'), ...NO_COLORS('Glass Dispersion') },
  paramWarnings: floorNote('Cell Size', 4),
  experimental: msg('Each cell splits red and blue its own way, so strong Dispersion reads as blocks of RGB noise.'),
});
const ribbonScanParams: Record<string, EffectParam> = {
  scale: { type: 'number', label: msg('Ribbons'), default: 14, min: RIBBON_SCAN_MIN_RIBBONS, max: 80, step: 1, group: msg('Pattern'), styleRole: 'ribbon-count' },
  amount: { type: 'number', label: msg('Displacement'), default: 0.3, min: 0, max: 1, step: 0.01, group: msg('Style'), styleRole: 'displacement' },
  edges: { type: 'select', label: msg('Edges'), default: 'mirror', options: RIBBON_SCAN_EDGE_OPTIONS, group: msg('Style'), graphOnly: true },
};
export const ribbonScan = createCatalogEffect({
  id: 'ribbon-scan', name: msg('Ribbon Scan'), category: 'analog', shader, entryPoint: 'ribbonScanFragment', animated: true,
  params: ribbonScanParams,
  retired: { angle: NO_ANGLE('Ribbon Scan'), ...NO_COLORS('Ribbon Scan') },
  // Effects without Edges run the original Ribbon Scan graph (saved before the 2026-10 rebuild); it floors Ribbons too.
  paramWarnings: values => [...floorNote('Ribbons', RIBBON_SCAN_MIN_RIBBONS)(values),
    ...(values.edges === undefined ? [] : clampedValueNotes(ribbonScanParams, values, { amount: [0, 1] }))],
});
export const waveLines = createCatalogEffect({
  id: 'wave-lines', name: msg('Wave Lines'), category: 'analog', shader, entryPoint: 'waveLinesFragment', animated: true,
  params: {
    scale: { type: 'number', label: msg('Line Density'), default: 14, min: 3, max: 80, step: 1, group: msg('Pattern'), styleRole: 'line-count' },
    // A graphic line-art look: from about 0.5 the drawing covers most of the picture, so new effects start at 0.3.
    amount: { type: 'number', label: msg('Amount'), default: 0.3, min: 0, max: 1, step: 0.01, group: msg('Style') },
    colorA: { type: 'color', label: msg('Lines'), default: '#111827', group: msg('Color') },
    colorB: { type: 'color', label: msg('Background'), default: '#f8fafc', group: msg('Color') },
  },
  retired: { angle: NO_ANGLE('Wave Lines') },
  paramWarnings: floorNote('Line Density', 3),
});
const holoParams: Record<string, EffectParam> = {
  amount: { type: 'number', label: msg('Amount'), default: 0.35, min: 0, max: 1, step: 0.01, group: msg('Style') },
  stripes: { type: 'number', label: msg('Stripes'), default: 0.6, min: 0, max: 1, step: 0.01, group: msg('Style'), graphOnly: true },
  colorA: { type: 'color', label: msg('Spectrum A'), default: '#22d3ee', group: msg('Color') }, colorB: { type: 'color', label: msg('Spectrum B'), default: '#f472b6', group: msg('Color') },
};
export const holo = createCatalogEffect({
  id: 'holo', name: msg('Holo'), category: 'analog', shader, entryPoint: 'holoFragment', animated: true,
  params: holoParams,
  retired: { scale: 'Holo has no scale; the value is ignored.', angle: NO_ANGLE('Holo') },
  // Effects without Stripes run the original Holo graph (saved before the 2026-10 rebuild).
  paramWarnings: values => values.stripes === undefined ? [] : clampedValueNotes(holoParams, values, { amount: [0, 1], stripes: [0, 1] }),
});
