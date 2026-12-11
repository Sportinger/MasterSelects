import type { EffectDefinition } from '../types';
import { CABLE_UNIFORM_SIZE, packFaceCableUniforms } from './faceCableUniforms';
import shader from './faceCables.wgsl?raw';
import { defaultCableOperatorGraph } from '../../services/faceCables/cableOperatorGraph';
import { msg } from '../../i18n';

/** Authored alongside precise face tracking; all cable geometry is portable project data. */
export const faceCables: EffectDefinition = {
  id: 'face-cables', name: msg('Face Cables'), category: 'tracking', shader,
  entryPoint: 'faceCablesFragment', uniformSize: CABLE_UNIFORM_SIZE,
  params: {
    operatorGraph: { type: 'text', label: msg('Operator graph'), default: JSON.stringify(defaultCableOperatorGraph()), hidden: true, animatable: false },
    trackingSmoothing: { type: 'number', label: msg('Landmark smoothing'), default: 0, min: 0, max: 1, step: 0.01, hidden: true, animatable: false },
    scene3D: { type: 'boolean', label: msg('Native 3D scene'), default: false, hidden: true, animatable: false },
    sceneDepth: { type: 'boolean', label: msg('Scene depth'), default: false, hidden: true, animatable: false },
    sceneDepthCollision: { type: 'boolean', label: msg('Scene depth collision'), default: true, hidden: true, animatable: false },
    sceneDepthStrength: { type: 'number', label: msg('Scene depth strength'), default: 1, min: 0.1, max: 2, step: 0.05, hidden: true, animatable: false },
    surfaceBlendWidth: { type: 'number', label: msg('Surface seam blend'), default: 0.05, min: 0, max: 0.2, step: 0.01, hidden: true, animatable: false },
    surfaceSubdivisions: { type: 'number', label: msg('Surface subdivisions'), default: 4, min: 0, max: 5, step: 1, hidden: true, animatable: false },
    sceneData: { type: 'text', label: msg('Baked 3D geometry'), default: '', hidden: true, animatable: false },
    faceShadows: { type: 'boolean', label: msg('Face shadows'), default: false, hidden: true, animatable: false },
    lightHorizontal: { type: 'number', label: msg('Light horizontal'), default: -30, min: -75, max: 75, step: 1, hidden: true, animatable: false },
    lightVertical: { type: 'number', label: msg('Light vertical'), default: -35, min: -75, max: 75, step: 1, hidden: true, animatable: false },
    shadowStrength: { type: 'number', label: msg('Shadow strength'), default: 0.65, min: 0, max: 1, step: 0.01, hidden: true, animatable: false },
    shadowSoftness: { type: 'number', label: msg('Shadow softness'), default: 0.04, min: 0, max: 0.3, step: 0.01, hidden: true, animatable: false },
    sharedWind: { type: 'boolean', label: msg('Shared wind'), default: false, hidden: true, animatable: false },
    faceCollision: { type: 'boolean', label: msg('Face collision'), default: false, hidden: true, animatable: false },
    globalWindStrength: { type: 'number', label: msg('Shared wind strength'), default: 5, min: 0, max: 30, step: 0.1, hidden: true, animatable: true },
    globalWindYaw: { type: 'number', label: msg('Shared wind direction'), default: 0, min: -180, max: 180, step: 0.1, hidden: true, animatable: true },
    globalWindPitch: { type: 'number', label: msg('Shared wind elevation'), default: 0, min: -90, max: 90, step: 0.1, hidden: true, animatable: true },
    globalWindGusts: { type: 'number', label: msg('Shared wind gusts'), default: 0.25, min: 0, max: 1, step: 0.05, hidden: true, animatable: true },
    bakedData: { type: 'text', label: msg('Baked cables'), default: '', hidden: true, animatable: false },
    settings: { type: 'text', label: msg('Cable settings'), default: '[]', hidden: true, animatable: false },
    // Renderer-owned clip-local time, not an authored slider or keyframe value.
    cableTime: { type: 'number', label: msg('Cable time'), default: 0, hidden: true, animatable: false },
  },
  extraControls: () => import('../../components/panels/properties/FaceCableControls'),
  packUniforms: packFaceCableUniforms,
};
