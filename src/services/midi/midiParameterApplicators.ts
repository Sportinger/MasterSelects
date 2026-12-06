import {
  CAMERA_POSE_TRANSFORM_PROPERTIES,
  buildCameraTransformPatchFromUpdates,
  getCameraLookRotationAxis,
  resolveCameraLookAtFixedEyeUpdates,
} from '../../engine/scene/CameraClipControlUtils';
import { DEFAULT_GAUSSIAN_SPLAT_SETTINGS } from '../../engine/gaussian/types';
import { useEngineStore } from '../../stores/engineStore';
import { useMediaStore } from '../../stores/mediaStore';
import { useTimelineStore } from '../../stores/timeline';
import { DEFAULT_TEXT_3D_PROPERTIES } from '../../stores/timeline/constants';
import { DEFAULT_SPLAT_EFFECTOR_SETTINGS } from '../../types/splatEffector';
import type { AnimatableProperty } from '../../types/animationProperties';
import type { Text3DProperties } from '../../types/text';
import type { TimelineClip } from '../../types/timeline';
import type { MIDIParameterBinding } from '../../types/midi';
import { renderHostPort } from '../render/renderHostPort';
import { Logger } from '../logger';
import { roundIntegerParameter } from './midiParameterUtils';
import { hasAudioEffect } from '../../engine/audio/AudioEffectRegistry';
import { endBatch, startBatch } from '../../stores/historyStore';
import { isClipOnLockedTrack } from '../../stores/timeline/keyframes/keyframeClipLookup';
import { isParameterNodeDriven } from '../parameterSources/parameterSourceTargets';
import {
  isMIDILiveTransformProperty,
  parseMIDILiveEffectProperty,
  readMIDILiveTransformBase,
  setMIDILiveValue,
} from './midiLiveValues';
import { applySlotLayerMIDIValue, isSlotLayerMIDIBinding } from './midiSlotLayerTargets';
import { applyLiveSlotClipValue } from './midiSlotClipTargets';
import { isMIDIBindingInEditorTimeline } from './midiSlotScope';

type ClipSource = NonNullable<TimelineClip['source']>;

function updateClipSource(
  clipId: string,
  updater: (source: ClipSource) => ClipSource | null
): boolean {
  const timelineStore = useTimelineStore.getState();
  const clip = timelineStore.clips.find((candidate) => candidate.id === clipId);
  if (!clip?.source) {
    return false;
  }

  const nextSource = updater(clip.source as ClipSource);
  if (!nextSource) {
    return false;
  }

  timelineStore.updateClip(clipId, { source: nextSource });
  timelineStore.invalidateCache();
  return true;
}

function applyCameraParameter(clipId: string, property: string, value: number): boolean {
  if (!property.startsWith('camera.')) {
    return false;
  }

  const key = property.slice('camera.'.length);
  if (key !== 'fov' && key !== 'near' && key !== 'far' && key !== 'resolutionWidth' && key !== 'resolutionHeight') {
    return false;
  }

  const timelineStore = useTimelineStore.getState();
  const clip = timelineStore.clips.find((candidate) => candidate.id === clipId);
  if (clip?.source?.type !== 'camera') {
    return false;
  }

  timelineStore.setPropertyValue(clipId, property as AnimatableProperty, value);
  return true;
}

function applyCameraLookTransformParameter(clip: TimelineClip, property: string, value: number): boolean {
  if (clip.source?.type !== 'camera') {
    return false;
  }

  const rotationAxis = getCameraLookRotationAxis(property);
  if (!rotationAxis) {
    return false;
  }

  const timelineStore = useTimelineStore.getState();
  const engineState = useEngineStore.getState();
  if (engineState.sceneNavNoKeyframes) {
    engineState.setSceneCameraLiveOverride(clip.id, {
      rotation: { [rotationAxis]: value },
    });
    renderHostPort.requestRender();
    return true;
  }

  const mediaStore = useMediaStore.getState();
  const activeComp = mediaStore.getActiveComposition?.()
    ?? (mediaStore.compositions ?? []).find((composition) => composition.id === mediaStore.activeCompositionId);
  const clipLocalTime = timelineStore.playheadPosition - (clip.startTime ?? 0);
  const currentTransform = timelineStore.getInterpolatedTransform(clip.id, clipLocalTime);
  const updates = resolveCameraLookAtFixedEyeUpdates(
    clip,
    currentTransform,
    { [rotationAxis]: value },
    {
      width: activeComp?.width ?? 1920,
      height: activeComp?.height ?? 1080,
    },
  );

  if (!updates) {
    return false;
  }

  const needsKeyframePath = updates.some(({ property: updateProperty }) =>
    timelineStore.hasKeyframes(clip.id, updateProperty) ||
    timelineStore.isRecording(clip.id, updateProperty),
  ) || CAMERA_POSE_TRANSFORM_PROPERTIES.some((poseProperty) =>
    timelineStore.hasKeyframes(clip.id, poseProperty) ||
    timelineStore.isRecording(clip.id, poseProperty),
  );

  if (needsKeyframePath) {
    updates.forEach(({ property: updateProperty, value: updateValue }) => {
      timelineStore.addKeyframe(clip.id, updateProperty, updateValue);
    });
  } else {
    timelineStore.updateClipTransform(
      clip.id,
      buildCameraTransformPatchFromUpdates(currentTransform, updates),
    );
  }

  return true;
}

function applyGaussianSplatParameter(clipId: string, property: string, value: number): boolean {
  if (!property.startsWith('gaussian.render.')) {
    return false;
  }

  const key = property.slice('gaussian.render.'.length);
  if (
    key !== 'splatScale' &&
    key !== 'maxSplats' &&
    key !== 'sortFrequency' &&
    key !== 'nearPlane' &&
    key !== 'farPlane'
  ) {
    return false;
  }

  return updateClipSource(clipId, (source) => {
    if (source.type !== 'gaussian-splat') {
      return null;
    }

    const currentSettings = source.gaussianSplatSettings ?? DEFAULT_GAUSSIAN_SPLAT_SETTINGS;
    return {
      ...source,
      gaussianSplatSettings: {
        ...currentSettings,
        render: {
          ...currentSettings.render,
          [key]: roundIntegerParameter(property, value),
        },
      },
    };
  });
}

function applySplatEffectorParameter(clipId: string, property: string, value: number): boolean {
  if (!property.startsWith('splatEffector.')) {
    return false;
  }

  const key = property.slice('splatEffector.'.length);
  if (key !== 'strength' && key !== 'falloff' && key !== 'speed' && key !== 'seed') {
    return false;
  }

  return updateClipSource(clipId, (source) => {
    if (source.type !== 'splat-effector') {
      return null;
    }

    return {
      ...source,
      splatEffectorSettings: {
        ...(source.splatEffectorSettings ?? DEFAULT_SPLAT_EFFECTOR_SETTINGS),
        [key]: roundIntegerParameter(property, value),
      },
    };
  });
}

function applyText3DParameter(clipId: string, property: string, value: number): boolean {
  if (!property.startsWith('text3d.')) {
    return false;
  }

  const key = property.slice('text3d.'.length) as keyof Text3DProperties;
  const numericKeys = new Set<keyof Text3DProperties>([
    'size',
    'depth',
    'letterSpacing',
    'lineHeight',
    'curveSegments',
    'bevelThickness',
    'bevelSize',
    'bevelSegments',
  ]);

  if (!numericKeys.has(key)) {
    return false;
  }

  const timelineStore = useTimelineStore.getState();
  const clip = timelineStore.clips.find((candidate) => candidate.id === clipId);
  if (!clip) {
    return false;
  }

  const currentText3D = clip.text3DProperties ?? clip.source?.text3DProperties ?? DEFAULT_TEXT_3D_PROPERTIES;
  timelineStore.updateText3DProperties(clipId, {
    [key]: roundIntegerParameter(property, value),
  } as Partial<Text3DProperties>);

  return currentText3D !== null;
}

function applyBlendshapeParameter(clipId: string, property: string, value: number): boolean {
  if (!property.startsWith('blendshape.')) {
    return false;
  }

  const blendshapeName = property.slice('blendshape.'.length);
  if (!blendshapeName) {
    return false;
  }

  return updateClipSource(clipId, (source) => {
    if (source.type !== 'gaussian-avatar') {
      return null;
    }

    const clampedValue = Math.max(0, Math.min(1, value));
    const nextBlendshapes = {
      ...(source.gaussianBlendshapes ?? {}),
      [blendshapeName]: clampedValue,
    };
    if (clampedValue === 0) {
      delete nextBlendshapes[blendshapeName];
    }

    return {
      ...source,
      gaussianBlendshapes: nextBlendshapes,
    };
  });
}

function applyMaskParameter(clipId: string, property: string, value: number): boolean {
  if (!property.startsWith('mask.')) {
    return false;
  }

  const [, maskId, ...keyParts] = property.split('.');
  const key = keyParts.join('.');
  if (!maskId) {
    return false;
  }

  const timelineStore = useTimelineStore.getState();
  const clip = timelineStore.clips.find((candidate) => candidate.id === clipId);
  const mask = clip?.masks?.find((candidate) => candidate.id === maskId);
  if (!mask) {
    return false;
  }

  if (key === 'opacity') {
    timelineStore.updateMask(clipId, maskId, { opacity: value });
    return true;
  }

  if (key === 'feather') {
    timelineStore.updateMask(clipId, maskId, { feather: value });
    return true;
  }

  if (key === 'featherQuality') {
    timelineStore.updateMask(clipId, maskId, { featherQuality: roundIntegerParameter(property, value) });
    return true;
  }

  if (key === 'position.x') {
    timelineStore.updateMask(clipId, maskId, { position: { ...mask.position, x: value } });
    return true;
  }

  if (key === 'position.y') {
    timelineStore.updateMask(clipId, maskId, { position: { ...mask.position, y: value } });
    return true;
  }

  if (key.startsWith('edge.') && key.endsWith('.feather')) {
    timelineStore.setPropertyValue(clipId, property as AnimatableProperty, value);
    return true;
  }

  return false;
}

function applyCustomMIDIParameter(clip: TimelineClip, property: string, value: number): boolean {
  return (
    applyCameraLookTransformParameter(clip, property, value) ||
    applyCameraParameter(clip.id, property, value) ||
    applyGaussianSplatParameter(clip.id, property, value) ||
    applySplatEffectorParameter(clip.id, property, value) ||
    applyText3DParameter(clip.id, property, value) ||
    applyBlendshapeParameter(clip.id, property, value) ||
    applyMaskParameter(clip.id, property, value)
  );
}

const log = Logger.create('MIDI');
const MIDI_WRITE_ERROR_REPORT_INTERVAL_MS = 5000;
let lastWriteErrorReportAt = Number.NEGATIVE_INFINITY;

function reportWriteError(binding: MIDIParameterBinding, property: string, error: unknown): void {
  const now = Date.now();
  if (now - lastWriteErrorReportAt < MIDI_WRITE_ERROR_REPORT_INTERVAL_MS) return;
  lastWriteErrorReportAt = now;
  log.warn('A MIDI parameter value could not be applied', {
    bindingId: binding.id,
    property,
    error: error instanceof Error ? error.message : String(error),
  });
}

export interface MIDIParameterWrite {
  binding: MIDIParameterBinding;
  value: number;
}

type TimelineState = ReturnType<typeof useTimelineStore.getState>;

/** Effect types whose parameters reshape the clip (slit-scan stretches its duration) stay store writes. */
const STRUCTURAL_EFFECT_TYPES = new Set(['slit-scan']);

/**
 * Where a MIDI value for this property goes: a number is the stored base value a live value
 * overrides (midiLiveValues.ts), null means a store write, 'skip' means no change at all.
 *
 * Live: static effect parameters, opacity and transform values. Store writes (unchanged editor
 * semantics, bundled once per frame): keyed or recording properties (MIDI records or edits
 * keyframes there), camera transforms, parameter-source targets, audio effects, shared scene
 * graph effects and every other target (masks, Text 3D, camera settings, splats, blendshapes).
 */
function resolveLiveBase(state: TimelineState, clip: TimelineClip, property: string): number | null | 'skip' {
  let base: number | null = null;
  if (isMIDILiveTransformProperty(property)) {
    if (clip.source?.type === 'camera') return null;
    base = readMIDILiveTransformBase(clip.transform, property);
  } else {
    const target = parseMIDILiveEffectProperty(property);
    const effect = target ? clip.effects?.find((candidate) => candidate.id === target.effectId) : undefined;
    if (!target || !effect || hasAudioEffect(effect.type) || STRUCTURAL_EFFECT_TYPES.has(effect.type)) return null;
    const stored = effect.params[target.paramName];
    if (typeof stored !== 'number' || !Number.isFinite(stored)) return null;
    base = stored;
  }
  if (!Number.isFinite(base)) return null;
  // The same gates as setPropertyValue: a locked track or a node-driven parameter takes no value.
  if (isClipOnLockedTrack(state.clips, state.tracks, clip.id) || isParameterNodeDriven(clip, property)) return 'skip';
  if (clip.nodeGraph?.parameterSources?.targets[property]) return null;
  const animatable = property as AnimatableProperty;
  if (state.hasKeyframes(clip.id, animatable) || state.isRecording(clip.id, animatable)) return null;
  return base;
}

/**
 * Tell the renderer that live values changed: one render request (and a dropped RAM preview or
 * bake cache, which would show the old values) instead of a project mutation.
 */
export function publishMIDILiveValueChange(): void {
  const state = useTimelineStore.getState();
  if (state.cachedFrameTimes?.size || state.isRamPreviewing || state.ramPreviewRange || state.videoBakeRegions?.length) {
    state.invalidateCache();
    return;
  }
  renderHostPort.requestRender();
}

/**
 * Apply the values of one frame for any number of bindings. Live targets update the overlay;
 * the remaining store writes run inside one history batch. Returns the ids of bindings whose clip
 * is neither in the open timeline nor playing on a Slot Grid layer.
 */
export function applyMIDIParameterBindingValues(writes: readonly MIDIParameterWrite[]): string[] {
  if (writes.length === 0) return [];
  const timelineStore = useTimelineStore.getState();
  const clipsById = new Map(timelineStore.clips.map((clip) => [clip.id, clip]));
  const missing: string[] = [];
  const storeWrites: Array<{ binding: MIDIParameterBinding; clip: TimelineClip; property: string; value: number }> = [];
  let liveChanged = false;

  for (const { binding, value } of writes) {
    // Slot Grid layer opacities (midiSlotLayerTargets): no clip behind them.
    if (isSlotLayerMIDIBinding(binding)) {
      if (!applySlotLayerMIDIValue(binding.property, value)) missing.push(binding.id);
      continue;
    }
    const clip = isMIDIBindingInEditorTimeline(binding) ? clipsById.get(binding.clipId) : undefined;
    if (!clip) {
      // Not in the open timeline: a clip of a composition playing on a Slot Grid layer.
      const live = applyLiveSlotClipValue(binding, value);
      if (live === 'missing') missing.push(binding.id);
      else if (live) liveChanged = true;
      continue;
    }
    const properties = binding.properties && binding.properties.length > 0 ? binding.properties : [binding.property];
    for (const property of properties) {
      try {
        const base = resolveLiveBase(timelineStore, clip, property);
        if (base === 'skip') continue;
        if (base === null) {
          storeWrites.push({ binding, clip, property, value });
          continue;
        }
        if (setMIDILiveValue(clip.id, property, value, base, binding.id, binding.slotScope)) liveChanged = true;
      } catch (error) {
        reportWriteError(binding, property, error);
      }
    }
  }

  if (storeWrites.length > 0) {
    const batch = storeWrites.length > 1 ? startBatch('MIDI') : null;
    try {
      for (const { binding, clip, property, value } of storeWrites) {
        try {
          // An earlier write of this frame may have replaced the clip (two camera axes, say).
          const current = useTimelineStore.getState();
          const freshClip = current.clips.find((candidate) => candidate.id === clip.id) ?? clip;
          if (applyCustomMIDIParameter(freshClip, property, value)) continue;
          current.setPropertyValue(clip.id, property as AnimatableProperty, value);
        } catch (error) {
          reportWriteError(binding, property, error);
        }
      }
    } finally {
      if (batch?.opened) endBatch();
    }
  }
  if (liveChanged) publishMIDILiveValueChange();
  return missing;
}
