// Planned transition metadata.
// These definitions are discoverable in dev metadata views, but never runtime-enabled.

import type { TransitionCategory, TransitionDefinition, TransitionType } from './types';
import { msg } from '../i18n';

interface PlannedTransitionInput {
  id: TransitionType;
  name: string;
  category: TransitionCategory;
  description: string;
  defaultDuration?: number;
}

function plannedTransition({
  id,
  name,
  category,
  description,
  defaultDuration = 1.2,
}: PlannedTransitionInput): TransitionDefinition {
  return {
    id,
    name,
    category,
    capability: 'planned',
    defaultDuration,
    minDuration: 0.1,
    maxDuration: 5,
    description,
    recipe: [],
  };
}

export const plannedTransitions: readonly TransitionDefinition[] = [
  plannedTransition({
    id: 'smooth-cut',
    name: msg('Smooth Cut'),
    category: 'dissolve',
    description: msg('Planned optical-flow assisted cut smoothing'),
  }),
  plannedTransition({
    id: 'flow',
    name: msg('Flow'),
    category: 'dissolve',
    description: msg('Planned motion-flow morph between adjacent clips'),
  }),
  plannedTransition({
    id: 'luma-fade',
    name: msg('Luma Fade'),
    category: 'dissolve',
    description: msg('Planned luminance-driven two-participant fade'),
  }),
  plannedTransition({
    id: 'signal-tear',
    name: msg('Signal Tear'),
    category: 'glitch',
    description: msg('Planned two-participant signal tear corruption'),
  }),
  plannedTransition({
    id: 'data-corrupt',
    name: msg('Data Corrupt'),
    category: 'glitch',
    description: msg('Planned animated digital corruption transition'),
  }),
  plannedTransition({
    id: 'vhs-head-switch',
    name: msg('VHS Head Switch'),
    category: 'glitch',
    description: msg('Planned analog head-switch wobble and noise tear'),
  }),
  plannedTransition({
    id: 'liquid-melt',
    name: msg('Liquid Melt'),
    category: 'stylize',
    description: msg('Planned luminance and noise based vertical melt'),
  }),
  plannedTransition({
    id: 'fly-eye',
    name: msg('Fly Eye'),
    category: 'stylize',
    description: msg('Planned honeycomb lens-cell image sampling'),
  }),
  plannedTransition({
    id: 'hex-pixelize',
    name: msg('Hex Pixelize'),
    category: 'pattern',
    description: msg('Planned hexagonal cell resolve pattern'),
  }),
  plannedTransition({
    id: 'ink-bleed',
    name: msg('Ink Bleed'),
    category: 'pattern',
    description: msg('Planned organic ink-flow matte reveal'),
  }),
  plannedTransition({
    id: 'smoke-reveal',
    name: msg('Smoke Reveal'),
    category: 'light',
    description: msg('Planned soft smoke-flow alpha reveal'),
  }),
  plannedTransition({
    id: 'portal-ring',
    name: msg('Portal Ring'),
    category: 'light',
    description: msg('Planned glowing ring reveal with depth-safe overlay'),
  }),
  plannedTransition({
    id: 'thermal-bloom',
    name: msg('Thermal Bloom'),
    category: 'stylize',
    description: msg('Planned heat-map color ramp bloom transition'),
  }),
  plannedTransition({
    id: 'cube-3d',
    name: msg('Cube 3D'),
    category: '3d',
    description: msg('Planned cube-face shared-scene transition'),
  }),
  plannedTransition({
    id: 'door-3d',
    name: msg('Door 3D'),
    category: '3d',
    description: msg('Planned hinged panel door transition'),
  }),
  plannedTransition({
    id: 'fold-3d',
    name: msg('Fold 3D'),
    category: '3d',
    description: msg('Planned hinged fold panel transition'),
  }),
  plannedTransition({
    id: 'page-peel',
    name: msg('Page Peel'),
    category: '3d',
    description: msg('Planned mesh or strip based page peel'),
  }),
  plannedTransition({
    id: 'origami-fold',
    name: msg('Origami Fold'),
    category: '3d',
    description: msg('Planned multi-panel paper-fold transition'),
  }),
  plannedTransition({
    id: 'neural-dream',
    name: msg('Neural Dream'),
    category: 'stylize',
    description: msg('Planned AI-derived cached-frame transition'),
  }),
];
