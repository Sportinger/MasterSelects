// Dip to Black Transition
// Fades through a generated black solid between clips.

import type { TransitionDefinition, TransitionPrimitive } from '../types';
import { buildDipRecipe, buildDipRecipeRevision0 } from '../dipThroughColor';
import { msg } from '../../i18n';

const SOLID: Extract<TransitionPrimitive, { kind: 'solid' }> = { kind: 'solid', color: '#000000' };

export const dipToBlack: TransitionDefinition = {
  id: 'dip-to-black',
  name: msg('Dip to Black'),
  category: 'dissolve',
  defaultDuration: 2,
  minDuration: 0.1,
  maxDuration: 5.0,
  description: msg('Fade out to black, then fade the incoming clip up'),
  recipe: buildDipRecipe(SOLID),
  // 1: the solid fades over the clips, which switch under the full color.
  recipeRevision: 1,
  previousRecipe: buildDipRecipeRevision0(SOLID),
};
