// Dip to White Transition
// Fades through a generated white solid between clips.

import type { TransitionDefinition, TransitionPrimitive } from '../types';
import { buildDipRecipe, buildDipRecipeRevision0 } from '../dipThroughColor';
import { msg } from '../../i18n';

const SOLID: Extract<TransitionPrimitive, { kind: 'solid' }> = { kind: 'solid', color: '#ffffff' };

export const dipToWhite: TransitionDefinition = {
  id: 'dip-to-white',
  name: msg('Dip to White'),
  category: 'dissolve',
  defaultDuration: 2,
  minDuration: 0.1,
  maxDuration: 5.0,
  description: msg('Fade out to white, then fade the incoming clip up'),
  recipe: buildDipRecipe(SOLID),
  // 1: the solid fades over the clips, which switch under the full color.
  recipeRevision: 1,
  previousRecipe: buildDipRecipeRevision0(SOLID),
};
