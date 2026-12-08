import { captureCameraOrbit } from '../../services/cameraOrbitCapture';
import { useCallback, type MutableRefObject } from 'react';

import { renderHostPort } from '../../services/render/renderHostPort';
import { useEngineStore } from '../../stores/engineStore';
import type { SceneCameraSettings } from '../../stores/mediaStore/types';
import { useTimelineStore } from '../../stores/timeline';
import type { SceneVector3 } from '../../engine/scene/types';
import type { TimelineClip } from '../../types/timeline';
import type { ClipTransform } from '../../types/timelineCore';
import {
  hasSceneCameraNavDrafts,
  isSceneCameraNavGestureActive,
  stageSceneCameraNavDraft,
  type SceneCameraNavDraftCommit,
} from '../../services/sceneCameraNavDraft';
import { commitStagedSceneCameraNav } from '../../services/sceneCameraNavCommit';
import { getSharedSceneDefaultCameraDistance } from './previewSceneCameraMath';
import {
  applySceneCameraLiveOverrideToTransform,
  buildEditCameraOrbitSceneBounds,
  cloneClipTransform,
  type CameraProperty,
  type SceneNavCameraValues,
} from './usePreviewEditCameraConfig';

const SCENE_NAV_CAMERA_PROPERTIES: readonly CameraProperty[] = ['position.x', 'position.y', 'position.z', 'rotation.x', 'rotation.y'];

interface UsePreviewSceneCameraActionsOptions {
  addKeyframe: (clipId: string, property: CameraProperty, value: number, clipLocalTime?: number) => void;
  editCameraClipIdRef: MutableRefObject<string | null>;
  editCameraModeActive: boolean;
  editCameraModeActiveRef: MutableRefObject<boolean>;
  editCameraOrbitCenterRef: MutableRefObject<SceneVector3 | null>;
  editCameraSettingsRef: MutableRefObject<SceneCameraSettings>;
  editCameraTransformRef: MutableRefObject<ClipTransform | null>;
  hasKeyframes: (clipId: string, property: CameraProperty) => boolean;
  isRecording: (clipId: string, property: CameraProperty) => boolean;
  sceneNavNoKeyframes: boolean;
  updateClipTransform: (clipId: string, transform: Partial<ClipTransform>) => void;
}

function readTransformAtPlayhead(clip: TimelineClip): ClipTransform {
  const { playheadPosition, getInterpolatedTransform } = useTimelineStore.getState();
  return getInterpolatedTransform(clip.id, playheadPosition - clip.startTime);
}

export function usePreviewSceneCameraActions({
  addKeyframe,
  editCameraClipIdRef,
  editCameraModeActive,
  editCameraModeActiveRef,
  editCameraOrbitCenterRef,
  editCameraSettingsRef,
  editCameraTransformRef,
  hasKeyframes,
  isRecording,
  sceneNavNoKeyframes,
  updateClipTransform,
}: UsePreviewSceneCameraActionsOptions) {
  const resolveCameraClipTransformAtPlayhead = useCallback((clip: TimelineClip): ClipTransform => {
    return cloneClipTransform(readTransformAtPlayhead(clip));
  }, []);

  const getFreshSceneNavTransform = useCallback((clip: TimelineClip | null) => {
    if (!clip) return null;
    if (editCameraModeActive && editCameraTransformRef.current && clip.id === editCameraClipIdRef.current) {
      return cloneClipTransform(editCameraTransformRef.current);
    }
    const transform = readTransformAtPlayhead(clip);
    return sceneNavNoKeyframes
      ? applySceneCameraLiveOverrideToTransform(transform, useEngineStore.getState().sceneCameraLiveOverrides[clip.id])
      : transform;
  }, [editCameraClipIdRef, editCameraModeActive, editCameraTransformRef, sceneNavNoKeyframes]);

  /** Writes navigation values into the clip: keyframes when its pose is keyed, otherwise its transform. */
  const writeSceneCameraValues = useCallback((clipId: string, values: SceneNavCameraValues, clipLocalTime?: number) => {
    const propertyUpdates: Array<readonly [CameraProperty, number]> = [];
    if (values.positionX !== undefined) propertyUpdates.push(['position.x', values.positionX]);
    if (values.positionY !== undefined) propertyUpdates.push(['position.y', values.positionY]);
    if (values.positionZ !== undefined) propertyUpdates.push(['position.z', values.positionZ]);
    if (values.rotationX !== undefined) propertyUpdates.push(['rotation.x', values.rotationX]);
    if (values.rotationY !== undefined) propertyUpdates.push(['rotation.y', values.rotationY]);
    if (propertyUpdates.length === 0) return;

    if (propertyUpdates.some(([property]) => hasKeyframes(clipId, property) || isRecording(clipId, property))) {
      for (const [property, value] of propertyUpdates) addKeyframe(clipId, property, value, clipLocalTime);
    } else {
      const currentTransform = useTimelineStore.getState().clips.find((candidate) => candidate.id === clipId)?.transform;
      updateClipTransform(clipId, {
        ...(values.positionX !== undefined || values.positionY !== undefined || values.positionZ !== undefined
          ? {
              position: {
                x: values.positionX ?? currentTransform?.position.x ?? 0,
                y: values.positionY ?? currentTransform?.position.y ?? 0,
                z: values.positionZ ?? currentTransform?.position.z ?? 0,
              },
            }
          : {}),
        ...(values.rotationX !== undefined || values.rotationY !== undefined
          ? {
              rotation: {
                x: values.rotationX ?? currentTransform?.rotation.x ?? 0,
                y: values.rotationY ?? currentTransform?.rotation.y ?? 0,
                z: currentTransform?.rotation.z ?? 0,
              },
            }
          : {}),
      });
    }
  }, [addKeyframe, hasKeyframes, isRecording, updateClipTransform]);

  const commitSceneCameraDraft = useCallback<SceneCameraNavDraftCommit>((clipId, values, clipLocalTime) => {
    const clip = useTimelineStore.getState().clips.find((candidate) => candidate.id === clipId);
    if (clip?.source?.type !== 'camera') return;
    writeSceneCameraValues(clipId, values, clipLocalTime ?? undefined);
    // The picture already shows this pose (it was staged); composition frames stay valid.
    renderHostPort.requestCameraRender?.();
  }, [writeSceneCameraValues]);

  const applySceneCameraValues = useCallback((clipId: string, values: SceneNavCameraValues) => {
    const engineState = useEngineStore.getState();
    const timelineState = useTimelineStore.getState();
    const clip = timelineState.clips.find((candidate) => candidate.id === clipId);
    if (clip?.source?.type === 'camera') captureCameraOrbit(clipId, timelineState.playheadPosition - clip.startTime, values.orbitPivot);
    // A temporary reference view must yield when the user navigates the
    // scene camera; otherwise its fixed pose hides every orbit/pan update.
    if (clip?.source?.type === 'camera' && engineState.previewCameraOverride) {
      engineState.setPreviewCameraOverride(null);
    }
    if (!engineState.sceneNavNoKeyframes && clip?.source?.type === 'camera' && isSceneCameraNavGestureActive()) {
      // During a gesture only the render follows the pointer; the store gets the pose at release.
      // A keyed pose belongs to the playhead time; an unkeyed one holds at every time, so playback
      // during the gesture neither commits every sample nor shows the stored pose between samples.
      const keyed = SCENE_NAV_CAMERA_PROPERTIES.some((property) => hasKeyframes(clipId, property) || isRecording(clipId, property));
      stageSceneCameraNavDraft(clipId, keyed ? timelineState.playheadPosition - clip.startTime : null, values, commitSceneCameraDraft);
      renderHostPort.requestCameraRender?.();
      return;
    }
    if (engineState.sceneNavNoKeyframes && clip?.source?.type === 'camera') {
      const baseTransform = timelineState.getInterpolatedTransform(clipId, timelineState.playheadPosition - clip.startTime);
      engineState.setSceneCameraLiveOverride(clipId, {
        ...(values.positionX !== undefined || values.positionY !== undefined || values.positionZ !== undefined
          ? {
              position: {
                ...(values.positionX !== undefined ? { x: values.positionX - baseTransform.position.x } : {}),
                ...(values.positionY !== undefined ? { y: values.positionY - baseTransform.position.y } : {}),
                ...(values.positionZ !== undefined ? { z: values.positionZ - baseTransform.position.z } : {}),
              },
            }
          : {}),
        ...(values.rotationX !== undefined || values.rotationY !== undefined
          ? {
              rotation: {
                ...(values.rotationX !== undefined ? { x: values.rotationX - baseTransform.rotation.x } : {}),
                ...(values.rotationY !== undefined ? { y: values.rotationY - baseTransform.rotation.y } : {}),
              },
            }
          : {}),
      });
      // The live override moves only the camera; composition planes keep their frames.
      renderHostPort.requestCameraRender?.();
      return;
    }

    // A pose still waiting for its pause write goes first; it would hide this write and then overwrite it.
    if (hasSceneCameraNavDrafts()) commitStagedSceneCameraNav();
    writeSceneCameraValues(clipId, values);
    renderHostPort.requestRender();
  }, [commitSceneCameraDraft, hasKeyframes, isRecording, writeSceneCameraValues]);

  const getSceneNavSolveSettings = useCallback((clip: TimelineClip | null) => {
    if (clip?.source?.type !== 'camera') return null;
    const timelineState = useTimelineStore.getState();
    const cameraSettings = editCameraModeActiveRef.current && clip.id === editCameraClipIdRef.current
      ? editCameraSettingsRef.current
      : timelineState.getInterpolatedCameraSettings(clip.id, timelineState.playheadPosition - clip.startTime);
    return {
      settings: {
        nearPlane: cameraSettings.near,
        farPlane: cameraSettings.far,
        fov: cameraSettings.fov,
        minimumDistance: getSharedSceneDefaultCameraDistance(cameraSettings.fov),
      },
      sceneBounds: editCameraModeActiveRef.current && clip.id === editCameraClipIdRef.current
        ? buildEditCameraOrbitSceneBounds(editCameraOrbitCenterRef.current)
        : undefined,
    };
  }, [editCameraClipIdRef, editCameraModeActiveRef, editCameraOrbitCenterRef, editCameraSettingsRef]);

  return {
    applySceneCameraValues,
    getFreshSceneNavTransform,
    getSceneNavSolveSettings,
    resolveCameraClipTransformAtPlayhead,
  };
}
