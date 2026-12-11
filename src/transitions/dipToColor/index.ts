// Dip to Color Transition
// Fades through a generated configurable color solid between clips.

import type { TransitionDefinition, TransitionPrimitive } from '../types';
import { buildDipRecipe, buildDipRecipeRevision0 } from '../dipThroughColor';
import { msg } from '../../i18n';

const SOLID: Extract<TransitionPrimitive, { kind: 'solid' }> = { kind: 'solid', color: '#000000', colorParam: 'color' };

export const dipToColor: TransitionDefinition = {
  id: 'dip-to-color',
  name: msg('Dip to Color'),
  category: 'dissolve',
  defaultDuration: 2,
  minDuration: 0.1,
  maxDuration: 5.0,
  description: msg('Fade out to a custom color, then fade the incoming clip up'),
  params: {
    color: {
      type: 'color',
      label: msg('Color'),
      defaultValue: '#000000',
    },
  },
  recipe: buildDipRecipe(SOLID),
  // 1: the solid fades over the clips, which switch under the full color.
  recipeRevision: 1,
  previousRecipe: buildDipRecipeRevision0(SOLID),
};
