import type { BlendMode } from '../../../types';
import { t, tx } from '../../../i18n';

// EQ band parameter names
export const EQ_BAND_PARAMS = ['band31', 'band62', 'band125', 'band250', 'band500', 'band1k', 'band2k', 'band4k', 'band8k', 'band16k'];

// Organized by category like After Effects
export const BLEND_MODE_GROUPS: { label: string; modes: BlendMode[] }[] = [
  { label: t('Normal'), modes: ['normal', 'dissolve', 'dancing-dissolve'] },
  { label: t('Darken'), modes: ['darken', 'multiply', 'color-burn', 'classic-color-burn', 'linear-burn', 'darker-color'] },
  { label: t('Lighten'), modes: ['add', 'lighten', 'screen', 'color-dodge', 'classic-color-dodge', 'linear-dodge', 'lighter-color'] },
  { label: t('Contrast'), modes: ['overlay', 'soft-light', 'hard-light', 'linear-light', 'vivid-light', 'pin-light', 'hard-mix'] },
  { label: t('Inversion'), modes: ['difference', 'classic-difference', 'exclusion', 'subtract', 'divide'] },
  { label: t('Component'), modes: ['hue', 'saturation', 'color', 'luminosity'] },
  { label: t('Stencil'), modes: ['stencil-alpha', 'stencil-luma', 'silhouette-alpha', 'silhouette-luma', 'alpha-add'] },
];

// Blend mode names in the interface language; the mode ids stay the stored data.
const BLEND_MODE_NAMES: Record<BlendMode, () => string> = {
  normal: () => tx('blend mode', 'Normal'),
  dissolve: () => tx('blend mode', 'Dissolve'),
  'dancing-dissolve': () => tx('blend mode', 'Dancing Dissolve'),
  darken: () => tx('blend mode', 'Darken'),
  multiply: () => tx('blend mode', 'Multiply'),
  'color-burn': () => tx('blend mode', 'Color Burn'),
  'classic-color-burn': () => tx('blend mode', 'Classic Color Burn'),
  'linear-burn': () => tx('blend mode', 'Linear Burn'),
  'darker-color': () => tx('blend mode', 'Darker Color'),
  add: () => tx('blend mode', 'Add'),
  lighten: () => tx('blend mode', 'Lighten'),
  screen: () => tx('blend mode', 'Screen'),
  'color-dodge': () => tx('blend mode', 'Color Dodge'),
  'classic-color-dodge': () => tx('blend mode', 'Classic Color Dodge'),
  'linear-dodge': () => tx('blend mode', 'Linear Dodge'),
  'lighter-color': () => tx('blend mode', 'Lighter Color'),
  overlay: () => tx('blend mode', 'Overlay'),
  'soft-light': () => tx('blend mode', 'Soft Light'),
  'hard-light': () => tx('blend mode', 'Hard Light'),
  'linear-light': () => tx('blend mode', 'Linear Light'),
  'vivid-light': () => tx('blend mode', 'Vivid Light'),
  'pin-light': () => tx('blend mode', 'Pin Light'),
  'hard-mix': () => tx('blend mode', 'Hard Mix'),
  difference: () => tx('blend mode', 'Difference'),
  'classic-difference': () => tx('blend mode', 'Classic Difference'),
  exclusion: () => tx('blend mode', 'Exclusion'),
  subtract: () => tx('blend mode', 'Subtract'),
  divide: () => tx('blend mode', 'Divide'),
  hue: () => tx('blend mode', 'Hue'),
  saturation: () => tx('blend mode', 'Saturation'),
  color: () => tx('blend mode', 'Color'),
  luminosity: () => tx('blend mode', 'Luminosity'),
  'stencil-alpha': () => tx('blend mode', 'Stencil Alpha'),
  'stencil-luma': () => tx('blend mode', 'Stencil Luma'),
  'silhouette-alpha': () => tx('blend mode', 'Silhouette Alpha'),
  'silhouette-luma': () => tx('blend mode', 'Silhouette Luma'),
  'alpha-add': () => tx('blend mode', 'Alpha Add'),
  plus: () => tx('blend mode', 'Plus'),
};

export const formatBlendModeName = (mode: BlendMode): string => {
  const name = BLEND_MODE_NAMES[mode];
  return name ? name() : mode.split('-').map(word => word.charAt(0).toUpperCase() + word.slice(1)).join(' ');
};
