// Barn Door Horizontal Transition
// Reveals the incoming clip outward from the vertical center line.

import type { TransitionDefinition } from '../types';
import { msg } from '../../i18n';

export const barnDoorHorizontal: TransitionDefinition = {
  id: 'barn-door-horizontal',
  name: msg('Barn Door Horizontal'),
  category: 'wipe',
  defaultDuration: 1.2,
  minDuration: 0.1,
  maxDuration: 5,
  description: msg('Reveal the incoming clip from the center outward horizontally'),
  recipe: [
    {
      kind: 'mask',
      target: 'incoming',
      mask: 'center',
      axis: 'x',
    },
  ],
};
