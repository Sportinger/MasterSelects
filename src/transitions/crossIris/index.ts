// Cross Iris Transition
// Reveals the incoming clip from the center with a cross-shaped iris mask.

import type { TransitionDefinition } from '../types';
import { msg } from '../../i18n';

export const crossIris: TransitionDefinition = {
  id: 'cross-iris',
  name: msg('Cross Iris'),
  category: 'wipe',
  defaultDuration: 2,
  minDuration: 0.1,
  maxDuration: 5,
  description: msg('Reveal the incoming clip from the center using a cross iris shape'),
  recipe: [
    {
      kind: 'mask',
      target: 'incoming',
      mask: 'shape',
      shape: 'cross',
    },
  ],
};
