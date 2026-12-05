import type { ClipTransform, Keyframe, TimelineClip, TimelineTrack } from '../../types';
import type { SceneCameraConfig } from './types';
import { DEFAULT_TRANSFORM } from '../../stores/timeline/constants';
import { DEFAULT_SCENE_CAMERA_SETTINGS, type SceneCameraSettings } from '../../stores/mediaStore/types';
import { getInterpolatedClipCameraSettings, getInterpolatedClipTransform } from '../../utils/keyframeInterpolation';
import { applyParameterSourcesToTransform } from '../../services/parameterSources/parameterSourceRendering';
import { applySceneCameraNavDraftToTransform } from '../../services/sceneCameraNavDraft';
import { composeTransforms, resolveClipParentPositionFrame } from '../../utils/transformComposition';
import type { CompositionPixelSize } from '../../utils/parentPositionFrame';

export interface SceneTimelineContext {
  clips: TimelineClip[];
  tracks: TimelineTrack[];
  clipKeyframes?: Map<string, Keyframe[]>;
  compositionId?: string | null;
  sceneNavClipId?: string | null;
  previewCameraOverride?: SceneCameraConfig | null;
  /** Owning composition size; only 2D clips parented in a scene need it. */
  compositionSize?: CompositionPixelSize;
}

function buildBaseTransform(clip: TimelineClip): ClipTransform {
  return {
    opacity: clip.transform?.opacity ?? DEFAULT_TRANSFORM.opacity,
    blendMode: clip.transform?.blendMode ?? DEFAULT_TRANSFORM.blendMode,
    position: {
      x: clip.transform?.position?.x ?? DEFAULT_TRANSFORM.position.x,
      y: clip.transform?.position?.y ?? DEFAULT_TRANSFORM.position.y,
      z: clip.transform?.position?.z ?? DEFAULT_TRANSFORM.position.z,
    },
    anchor: {
      x: clip.transform?.anchor?.x ?? DEFAULT_TRANSFORM.anchor?.x ?? 0,
      y: clip.transform?.anchor?.y ?? DEFAULT_TRANSFORM.anchor?.y ?? 0,
      z: clip.transform?.anchor?.z ?? DEFAULT_TRANSFORM.anchor?.z ?? 0,
    },
    scale: {
      ...(clip.transform?.scale?.all !== undefined ? { all: clip.transform.scale.all } : {}),
      x: clip.transform?.scale?.x ?? DEFAULT_TRANSFORM.scale.x,
      y: clip.transform?.scale?.y ?? DEFAULT_TRANSFORM.scale.y,
      ...(clip.transform?.scale?.z !== undefined ? { z: clip.transform.scale.z } : {}),
    },
    rotation: {
      x: clip.transform?.rotation?.x ?? DEFAULT_TRANSFORM.rotation.x,
      y: clip.transform?.rotation?.y ?? DEFAULT_TRANSFORM.rotation.y,
      z: clip.transform?.rotation?.z ?? DEFAULT_TRANSFORM.rotation.z,
    },
  };
}

export function resolveSceneClipTransform(
  clip: TimelineClip,
  clipLocalTime: number,
  timelineTime: number,
  context: Pick<SceneTimelineContext, 'clips' | 'clipKeyframes' | 'compositionSize'>,
): ClipTransform {
  const keyframes = context.clipKeyframes?.get(clip.id) ?? [];
  const baseTransform = buildBaseTransform(clip);
  const authoredTransform = applyParameterSourcesToTransform(clip, keyframes, clipLocalTime, keyframes.length === 0
    ? baseTransform
    : getInterpolatedClipTransform(keyframes, clipLocalTime, baseTransform, {
        rotationMode: clip.source?.type === 'camera' ? 'shortest' : 'linear',
          stabilizationEnabled: clip.videoInspectorSections?.stabilization,
      }));
  // A running scene-navigation gesture stages the camera pose outside the store.
  const ownTransform = clip.source?.type === 'camera'
    ? applySceneCameraNavDraftToTransform(clip.id, clipLocalTime, authoredTransform)
    : authoredTransform;

  if (!clip.parentClipId) {
    return ownTransform;
  }

  const parentClip = context.clips.find((candidate) => candidate.id === clip.parentClipId);
  if (!parentClip) {
    return ownTransform;
  }

  const parentLocalTime = timelineTime - parentClip.startTime;
  const parentTransform = resolveSceneClipTransform(
    parentClip,
    parentLocalTime,
    timelineTime,
    context,
  );
  return composeTransforms(
    parentTransform,
    ownTransform,
    resolveClipParentPositionFrame(clip, context.compositionSize),
  );
}

export function resolveSceneClipCameraSettings(
  clip: TimelineClip,
  clipLocalTime: number,
  context: Pick<SceneTimelineContext, 'clipKeyframes'>,
): SceneCameraSettings {
  if (clip.source?.type !== 'camera') {
    return { ...DEFAULT_SCENE_CAMERA_SETTINGS };
  }

  const baseSettings: SceneCameraSettings = {
    ...DEFAULT_SCENE_CAMERA_SETTINGS,
    ...clip.source.cameraSettings,
  };
  const keyframes = context.clipKeyframes?.get(clip.id) ?? [];
  return getInterpolatedClipCameraSettings(keyframes, clipLocalTime, baseSettings);
}
