// Flocking: a boids swarm simulated next to the clip. The graph lives on `clip.flock`;
// this entry places and toggles it. The 2D stack skips it (see layerEffectStack).

import shader from './shader.wgsl?raw';
import type { EffectDefinition } from '../../types';
import { msg } from '../../../i18n';

export const flocking: EffectDefinition = {
  id: 'flocking',
  name: msg('Flocking'),
  category: 'generate',
  shader,
  entryPoint: 'flockingFragment',
  uniformSize: 0,
  params: {},
  extraControls: () => import('../../../components/panels/properties/flock/FlockEffectControls'),
  packUniforms: () => null,
  // The swarm is simulated along the timeline: it moves with the playhead and holds still while paused.
  timelineAnimated: true,
};
