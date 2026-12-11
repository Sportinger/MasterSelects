import type { TransitionDefinition } from '../types';
import { msg } from '../../i18n';

export const vignetteBloom: TransitionDefinition = {
  id: 'vignette-bloom',
  name: msg('Vignette Bloom'),
  category: 'light',
  defaultDuration: 1.1,
  minDuration: 0.1,
  maxDuration: 5,
  description: msg('Soft glow and edge vignette hide the cut'),
  recipe: [
    {
      kind: 'opacity',
      target: 'outgoing',
      from: 1,
      to: 0,
      startProgress: 0.2,
      endProgress: 0.78,
      curve: 'ease-in',
    },
    {
      kind: 'opacity',
      target: 'incoming',
      from: 0,
      to: 1,
      startProgress: 0.22,
      endProgress: 0.84,
      curve: 'ease-out',
    },
    {
      kind: 'effect',
      target: 'outgoing',
      effectType: 'glow',
      effectName: 'Glow',
      params: {
        // Bloom units: the bright pass ramps up to white, so Amount 1.4 at Threshold 0.42 gives the
        // flash the ring Glow gave at 2.2. Radius in 1080p pixels (the ring spread about 5x as far per unit).
        amount: { from: 0.1, to: 1.4 },
        threshold: { from: 0.78, to: 0.42 },
        radius: { from: 60, to: 240 },
        softness: 0.65,
      },
      startProgress: 0,
      endProgress: 0.7,
      curve: 'ease-in',
    },
    {
      kind: 'effect',
      target: 'incoming',
      effectType: 'glow',
      effectName: 'Glow',
      params: {
        amount: { from: 1.4, to: 0.1 },
        threshold: { from: 0.42, to: 0.78 },
        radius: { from: 240, to: 60 },
        softness: 0.65,
      },
      startProgress: 0.3,
      endProgress: 1,
      curve: 'ease-out',
    },
    {
      kind: 'effect',
      target: 'outgoing',
      effectType: 'vignette',
      effectName: 'Vignette',
      params: {
        // Roundness 0 follows the frame; Size and Softness are the earlier UV values / sqrt(2), the same falloff as before.
        amount: { from: 0.12, to: 0.72 },
        size: { from: 0.58, to: 0.41 },
        softness: 0.55,
        roundness: 0,
      },
      startProgress: 0,
      endProgress: 0.72,
      curve: 'ease-in',
    },
    {
      kind: 'effect',
      target: 'incoming',
      effectType: 'vignette',
      effectName: 'Vignette',
      params: {
        amount: { from: 0.72, to: 0.12 },
        size: { from: 0.41, to: 0.58 },
        softness: 0.55,
        roundness: 0,
      },
      startProgress: 0.28,
      endProgress: 1,
      curve: 'ease-out',
    },
  ],
};
