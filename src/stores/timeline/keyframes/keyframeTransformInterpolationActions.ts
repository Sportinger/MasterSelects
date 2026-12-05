import type { ClipTransform, KeyframeActions, SliceCreator } from '../types';
import { DEFAULT_SCENE_CAMERA_SETTINGS, type SceneCameraSettings } from '../../mediaStore/types';
import { DEFAULT_TRANSFORM } from '../constants';
import { DEFAULT_LIGHT_CLIP_SETTINGS, mergeLightClipSettings } from '../../../types/light';
import {
  getInterpolatedClipCameraSettings,
  getInterpolatedClipLightSettings,
  getInterpolatedClipTransform,
} from '../../../utils/keyframeInterpolation';
import { calculateSourceTime, getSpeedAtTime } from '../../../utils/speedIntegration';
import { composeTransforms, resolveClipParentPositionFrame } from '../../../utils/transformComposition';
import { getActiveCompositionPixelSize } from '../helpers/activeCompositionSize';
import {
  applyVideoInspectorSpeedBypass,
  applyVideoInspectorTransformBypass,
  isVideoInspectorSectionEnabled,
} from '../../../services/videoInspector/sectionBypass';
import { findClipById } from './keyframeClipLookup';
import { slitScanPlaybackFactor } from '../../../effects/time/slit-scan/timeFactor';
import { applyParameterSourcesToTransform } from '../../../services/parameterSources/parameterSourceRendering';
import { applySceneCameraNavDraftToTransform } from '../../../services/sceneCameraNavDraft';
import { applyMIDILiveValuesToTransform } from '../../../services/midi/midiLiveValues';

type KeyframeTransformInterpolationActions = Pick<
  KeyframeActions,
  | 'getInterpolatedTransform'
  | 'getInterpolatedCameraSettings'
  | 'getInterpolatedLightSettings'
  | 'getInterpolatedSpeed'
  | 'getSourceTimeForClip'
>;

// Hoisted because composition/parameter-source services can initialize the timeline while this module loads.
export function createKeyframeTransformInterpolationActions(
  ...[_set, get]: Parameters<SliceCreator<KeyframeTransformInterpolationActions>>
): KeyframeTransformInterpolationActions {
  return {
  getInterpolatedTransform: (clipId, clipLocalTime) => {
    const { clips, clipKeyframes, isExporting } = get();
    const clip = clips.find(c => c.id === clipId);
    if (!clip) {
      return { ...DEFAULT_TRANSFORM };
    }

    const storedTransform: ClipTransform = {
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

    // Live MIDI values stand in for stored static values (midiLiveValues.ts); an export renders the project.
    const baseTransform = isExporting ? storedTransform : applyMIDILiveValuesToTransform(clip.id, storedTransform);

    const keyframes = clipKeyframes.get(clipId) || [];
    const interpolatedTransform = keyframes.length === 0
      ? baseTransform
      : getInterpolatedClipTransform(keyframes, clipLocalTime, baseTransform, {
          rotationMode: clip.source?.type === 'camera' ? 'shortest' : 'linear',
          stabilizationEnabled: clip.videoInspectorSections?.stabilization,
        });
    const authoredTransform = applyVideoInspectorTransformBypass(clip,
      applyParameterSourcesToTransform(clip, keyframes, clipLocalTime, interpolatedTransform));
    // A running scene-navigation gesture stages the camera pose outside the store.
    const ownTransform = clip.source?.type === 'camera'
      ? applySceneCameraNavDraftToTransform(clip.id, clipLocalTime, authoredTransform)
      : authoredTransform;

    if (clip.parentClipId) {
      const parentClip = clips.find(c => c.id === clip.parentClipId);
      if (parentClip) {
        // The caller's local time is the authoritative requested frame. Using
        // the live store playhead here makes Target/RAM/Export evaluation drift
        // whenever they render a frame other than the editor playhead.
        const requestedTimelineTime = clip.startTime + clipLocalTime;
        const parentLocalTime = requestedTimelineTime - parentClip.startTime;
        const parentTransform = get().getInterpolatedTransform(clip.parentClipId, parentLocalTime);
        return composeTransforms(
          parentTransform,
          ownTransform,
          resolveClipParentPositionFrame(clip, getActiveCompositionPixelSize()),
        );
      }
    }

    return ownTransform;
  },

  getInterpolatedCameraSettings: (clipId, clipLocalTime) => {
    const { clips, clipKeyframes } = get();
    const clip = findClipById(clips, clipId);
    if (clip?.source?.type !== 'camera') {
      return { ...DEFAULT_SCENE_CAMERA_SETTINGS };
    }

    const baseSettings: SceneCameraSettings = {
      ...DEFAULT_SCENE_CAMERA_SETTINGS,
      ...clip.source.cameraSettings,
    };
    const keyframes = clipKeyframes.get(clipId) || [];
    return getInterpolatedClipCameraSettings(keyframes, clipLocalTime, baseSettings);
  },

  getInterpolatedLightSettings: (clipId, clipLocalTime) => {
    const { clips, clipKeyframes } = get();
    const clip = findClipById(clips, clipId);
    if (clip?.source?.type !== 'light') {
      return { ...DEFAULT_LIGHT_CLIP_SETTINGS };
    }

    const baseSettings = mergeLightClipSettings(clip.source.lightSettings);
    const keyframes = clipKeyframes.get(clipId) || [];
    return getInterpolatedClipLightSettings(keyframes, clipLocalTime, baseSettings);
  },

  getInterpolatedSpeed: (clipId, clipLocalTime) => {
    const { clips, clipKeyframes } = get();
    const clip = clips.find(c => c.id === clipId);
    if (!clip) return 1;

    const keyframes = clipKeyframes.get(clipId) || [];
    const defaultSpeed = clip.speed ?? 1;
    const factor = slitScanPlaybackFactor(clip, keyframes, clipLocalTime);
    return applyVideoInspectorSpeedBypass(
      clip,
      getSpeedAtTime(keyframes, clipLocalTime * factor, defaultSpeed),
    ) * factor;
  },

  getSourceTimeForClip: (clipId, clipLocalTime) => {
    const { clips, clipKeyframes } = get();
    const clip = clips.find(c => c.id === clipId);
    if (!clip) return clipLocalTime;

    clipLocalTime *= slitScanPlaybackFactor(clip, clipKeyframes.get(clipId) ?? [], clipLocalTime);

    if (!isVideoInspectorSectionEnabled(clip.videoInspectorSections, 'speedChange')) {
      return clipLocalTime;
    }

    const keyframes = clipKeyframes.get(clipId) || [];
    const defaultSpeed = clip.speed ?? 1;
    const speedKeyframes = keyframes.filter(k => k.property === 'speed');
    if (speedKeyframes.length === 0 && defaultSpeed === 1) {
      return clipLocalTime;
    }

    return calculateSourceTime(keyframes, clipLocalTime, defaultSpeed);
  },
  };
}
