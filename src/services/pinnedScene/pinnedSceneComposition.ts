// What a preview pinned to a 3D composition needs besides the slot rig: the clips the nested
// loader leaves out (camera, light, 3D effector) and the decision which nested compositions
// borrow their picture instead of loading media of their own.

import type { Composition } from '../../stores/mediaStore/types';
import { DEFAULT_SCENE_CAMERA_SETTINGS } from '../../stores/mediaStore/types';
import { generateNestedClipId } from '../../stores/timeline/helpers/idGenerator';
import { applyCommonRestoredClipFields } from '../../stores/timeline/serialization/loadStateCommonClipRestore';
import type { Keyframe } from '../../types/keyframes';
import { mergeLightClipSettings } from '../../types/light';
import { DEFAULT_SPLAT_EFFECTOR_SETTINGS } from '../../types/splatEffector';
import type { SerializableClip, TimelineClip } from '../../types/timeline';

const SCENE_SOURCE_TYPES: ReadonlySet<string> = new Set([
  'camera', 'light', 'model', 'gaussian-splat', 'splat-effector', 'flock',
]);

/** The composition itself holds 3D content (a 3D scene inside a nested composition does not count). */
export function isSceneComposition(composition: Pick<Composition, 'timelineData'> | undefined): boolean {
  return composition?.timelineData?.clips?.some((clip) => (
    clip.is3D === true || SCENE_SOURCE_TYPES.has(clip.sourceType)
  )) ?? false;
}

function createControlSource(clip: SerializableClip): TimelineClip['source'] {
  const common = { mediaFileId: clip.mediaFileId || undefined, naturalDuration: Number.MAX_SAFE_INTEGER };
  if (clip.sourceType === 'camera') {
    return { ...common, type: 'camera', cameraSettings: clip.cameraSettings ?? { ...DEFAULT_SCENE_CAMERA_SETTINGS } };
  }
  if (clip.sourceType === 'light') {
    return { ...common, type: 'light', lightSettings: mergeLightClipSettings(clip.lightSettings) };
  }
  if (clip.sourceType === 'splat-effector') {
    return { ...common, type: 'splat-effector', splatEffectorSettings: clip.splatEffectorSettings ?? { ...DEFAULT_SPLAT_EFFECTOR_SETTINGS } };
  }
  return null;
}

/** Camera, light and 3D effector clips of a composition as clips of the rig `rigId`. */
export function createSceneControlClips(rigId: string, composition: Pick<Composition, 'timelineData'>): TimelineClip[] {
  const result: TimelineClip[] = [];
  for (const clip of composition.timelineData?.clips ?? []) {
    const source = createControlSource(clip);
    if (!source) continue;
    const restored: TimelineClip & { keyframes?: Keyframe[] } = {
      id: generateNestedClipId(rigId, clip.id),
      trackId: clip.trackId,
      name: clip.name,
      file: new File([], 'scene-control.dat'),
      startTime: clip.startTime,
      duration: clip.duration,
      inPoint: clip.inPoint,
      outPoint: clip.outPoint,
      ...applyCommonRestoredClipFields(clip),
      parentClipId: clip.parentClipId ? generateNestedClipId(rigId, clip.parentClipId) : undefined,
      linkedClipId: clip.linkedClipId ? generateNestedClipId(rigId, clip.linkedClipId) : undefined,
      linkedGroupId: clip.linkedGroupId ? `${rigId}:${clip.linkedGroupId}` : undefined,
      source,
      is3D: true,
      isLoading: false,
      ...(clip.keyframes?.length ? { keyframes: clip.keyframes } : {}),
    };
    result.push(restored);
  }
  return result;
}

type NestingClip = Pick<SerializableClip, 'startTime' | 'duration' | 'inPoint' | 'outPoint' | 'compositionId'>
  & Partial<Pick<SerializableClip, 'isComposition' | 'speed' | 'reversed' | 'timeRemap' | 'freeRun' | 'keyframes' | 'transitionSourceMap' | 'transitionIn' | 'transitionOut'>>;

/** The clip shows its composition one to one from its in point, on the timeline's clock. */
function playsStraight(clip: NestingClip): boolean {
  return (clip.speed ?? 1) === 1 && !clip.reversed && !clip.timeRemap && !clip.freeRun
    && !clip.transitionSourceMap && !clip.transitionIn && !clip.transitionOut
    && !clip.keyframes?.some((keyframe) => keyframe.property === 'speed');
}

/**
 * The active composition is nested directly, and every use shows the frame the editor shows (the
 * scheduler maps the editor's playhead through the first use). Its screens then take the editor's
 * live layers, so unsaved edits and live values show at once and its media loads only once.
 */
export function followsActiveComposition(
  composition: Pick<Composition, 'timelineData'>,
  activeCompositionId: string | null,
): boolean {
  if (!activeCompositionId) return false;
  const uses = (composition.timelineData?.clips ?? []).filter((clip) => (
    clip.isComposition && clip.compositionId === activeCompositionId
  ));
  const offset = uses.length > 0 ? uses[0].startTime - (uses[0].inPoint || 0) : 0;
  return uses.length > 0 && uses.every((clip) => (
    playsStraight(clip) && Math.abs(clip.startTime - (clip.inPoint || 0) - offset) < 1e-6
  ));
}

/**
 * Uses of one composition that always show the same frame share a key: eight screens cut from one
 * composition load its media once. Null = the clip needs content of its own.
 */
export function sharedContentKey(clip: NestingClip): string | null {
  return clip.compositionId && playsStraight(clip)
    ? JSON.stringify([clip.compositionId, clip.startTime, clip.duration, clip.inPoint, clip.outPoint])
    : null;
}
