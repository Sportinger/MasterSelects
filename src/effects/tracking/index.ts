import { createTrackingEffect } from './trackingEffectFactory';
import { msg } from '../../i18n';
export { surfaceOverlay } from './surfaceOverlay';
export { terrainOverlay } from './terrainOverlay';
export { faceCables } from './faceCables';
// Motion Trails (variant 4) has its own feedback shader and controls; it stays registered with the tracking family.
export { kineticTrace } from '../time/kinetic-trace';

export const subject = createTrackingEffect({ id: 'subject', name: msg('Subject Highlight'), entryPoint: 'subjectFragment', variant: 0,
  retired: { color: 'Subject Highlight brightens the tracked subject and has no overlay color; the value is ignored.' } });
export const trackedScene = createTrackingEffect({ id: 'tracked-scene', name: msg('Tracked Scene'), entryPoint: 'trackedSceneFragment', variant: 1, animated: true,
  retired: { speed: 'Tracked Scene draws the tracked points as they are and has no speed; the value is ignored.' } });
export const hudTracker = createTrackingEffect({ id: 'hud-tracker', name: msg('HUD Tracker'), entryPoint: 'hudTrackerFragment', variant: 2, animated: true });
export const cctv = createTrackingEffect({ id: 'cctv', name: msg('CCTV'), entryPoint: 'cctvFragment', variant: 3, animated: true });
export const rainReveal = createTrackingEffect({ id: 'rain-reveal', name: msg('Rain Reveal'), entryPoint: 'rainRevealFragment', variant: 5, animated: true });
export const stardust = createTrackingEffect({ id: 'stardust', name: msg('Stardust'), entryPoint: 'stardustFragment', variant: 6, animated: true });
export const handParticles = createTrackingEffect({
  id: 'hand-particles', name: msg('Hand Particles'), entryPoint: 'handParticlesFragment', variant: 7, animated: true,
  params: {
    source: {
      type: 'select', label: msg('Particle Source'), default: 'fingertips', group: msg('Tracking'),
      options: [{ value: 'fingertips', label: msg('Fingertips / Joints') }, { value: 'all', label: msg('All Landmarks') }, { value: 'centroid', label: msg('Centroid') }],
    },
  },
});
