// Clock Wipe Transition
// Reveals the incoming clip clockwise from 12 o'clock.

import type { TransitionDefinition } from '../types';
import { msg } from '../../i18n';

export const clockWipe: TransitionDefinition = {
  id: 'clock-wipe',
  name: msg('Clock Wipe'),
  category: 'wipe',
  defaultDuration: 2,
  minDuration: 0.1,
  maxDuration: 5,
  description: msg("Clock reveals clockwise from 12 o'clock"),
  recipe: [
    {
      kind: 'mask',
      target: 'incoming',
      mask: 'clock',
      clockwise: true,
      angleOffset: 0,
    },
  ],
};
