// Shared recipe of Dip to Black, Dip to White and Dip to Color.

import type { TransitionPrimitive } from './types';

type SolidPrimitive = Extract<TransitionPrimitive, { kind: 'solid' }>;

/** Share of the transition around its middle in which the clips switch under the full color. */
const SWITCH_WINDOW = 0.01;

/**
 * The color solid lies over both clips and fades in to full cover at the
 * middle, then out again. The clips switch while it covers them completely.
 * So the whole picture dips to the color: full-frame clips, letterbox bars
 * and tracks below a picture-in-picture clip alike, with nothing popping.
 */
export function buildDipRecipe(solid: SolidPrimitive): TransitionPrimitive[] {
  return [
    solid,
    { kind: 'opacity', target: 'solid', from: 0, to: 1, startProgress: 0, endProgress: 0.5, curve: 'linear' },
    { kind: 'opacity', target: 'solid', from: 1, to: 0, startProgress: 0.5, endProgress: 1, curve: 'linear' },
    { kind: 'opacity', target: 'outgoing', from: 1, to: 0, startProgress: 0.5 - SWITCH_WINDOW, endProgress: 0.5, curve: 'linear' },
    { kind: 'opacity', target: 'incoming', from: 0, to: 1, startProgress: 0.5, endProgress: 0.5 + SWITCH_WINDOW, curve: 'linear' },
  ];
}

/**
 * Recipe revision 0: an unanimated solid on top and clips fading under it,
 * which showed only the color for the whole transition (X22).
 */
export function buildDipRecipeRevision0(solid: SolidPrimitive): TransitionPrimitive[] {
  return [
    solid,
    { kind: 'opacity', target: 'outgoing', from: 1, to: 0, startProgress: 0, endProgress: 0.5, curve: 'linear' },
    { kind: 'opacity', target: 'incoming', from: 0, to: 1, startProgress: 0.5, endProgress: 1, curve: 'linear' },
  ];
}
