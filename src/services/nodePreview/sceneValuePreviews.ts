import { readTimelineRuntimeState } from '../timeline/timelineRuntimeCoordinator';
import type { TimelineClip } from '../../types/timeline';
import { useTimelineStore } from '../../stores/timeline';
import { resolveSceneClipCameraSettings, resolveSceneClipTransform } from '../../engine/scene/SceneTimelineUtils';
import { getInterpolatedClipLightSettings } from '../../utils/keyframeInterpolation';
import { mergeLightClipSettings } from '../../types/light';
import { nodePreviewTextureTap } from './NodePreviewTextureTap';
import { withoutPicturePreview } from './sourcePreview';
import type { PreviewFrame, PreviewRequest } from './previewTypes';
import { msg, msgx, t } from '../../i18n';

export function sceneValuePreview(request: PreviewRequest, clip: TimelineClip): PreviewFrame | Promise<PreviewFrame> {
  const base = { key: request.key, revision: request.revision, time: request.time };
  const binding = request.node.binding;
  const state = readTimelineRuntimeState(useTimelineStore);
  const target = binding?.kind === 'scene-node' ? state.clips.find(value => value.id === binding.clipId) ?? clip : clip;
  const localTime = Math.max(0, request.time - target.startTime);
  const role = binding?.kind === 'scene-node' ? binding.role : 'transform';
  if (role === 'render') return withoutPicturePreview(request, target) ?? nodePreviewTextureTap.request(`scene:${target.id}`, request);
  const transform = resolveSceneClipTransform(target, localTime, request.time, state);
  const vector = (value: { x: number; y: number; z?: number }) => [value.x, value.y, value.z ?? 0].map(n => n.toFixed(2)).join(', ');
  let lines = [t('Position {value}', { value: vector(transform.position) }), t('Rotation {value}', { value: vector(transform.rotation) }), t('Scale {value}', { value: vector(transform.scale) })];
  if (role === 'camera') {
    const camera = resolveSceneClipCameraSettings(target, localTime, state);
    lines = [`FOV ${camera.fov.toFixed(1)}°`, t('Near {near} / Far {far}', { near: camera.near, far: camera.far }), `${camera.resolutionWidth} × ${camera.resolutionHeight}`, ...lines];
  } else if (role === 'light') {
    const light = getInterpolatedClipLightSettings(state.clipKeyframes.get(target.id) ?? [], localTime, mergeLightClipSettings(target.source?.lightSettings));
    lines = [`${light.kind} · ${light.color}`, t('Intensity {value}', { value: light.intensity.toFixed(2) }), t('Diameter {value}', { value: light.diameter.toFixed(2) }), light.castsShadows ? t('Shadows {strength}', { strength: light.shadowStrength.toFixed(2) }) : t('Shadows off'), ...lines];
  } else if (role === 'geometry') lines = [target.source?.type ?? t('Geometry'), ...lines];
  return { ...base, status: 'live', label: role === 'camera' ? msg('Camera') : role === 'light' ? msgx('node', 'Light') : msg('Scene values'), drawing: { kind: 'text', lines } };
}
