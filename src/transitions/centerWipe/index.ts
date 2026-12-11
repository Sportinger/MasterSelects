// Center Wipe Transition
// Reveals the incoming clip from the center outward.

import type { TransitionDefinition } from '../types';
import { msg } from '../../i18n';

export const centerWipe: TransitionDefinition = {
  id: 'center-wipe',
  name: msg('Center Wipe'),
  category: 'wipe',
  defaultDuration: 2,
  minDuration: 0.1,
  maxDuration: 5,
  description: msg('Center reveals incoming from the center outward'),
  recipe: [
    {
      kind: 'mask',
      target: 'incoming',
      mask: 'center',
      axis: 'x',
    },
  ],
};
