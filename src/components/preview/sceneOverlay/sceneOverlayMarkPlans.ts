import type { SceneCamera, SceneVector3 } from '../../../engine/scene/types';
import type { PreviewOverlayFlags } from '../../../services/previewOverlayCatalog';
import { useTimelineStore } from '../../../stores/timeline';
import type { LightClipSettings } from '../../../types/light';
import type { TimelineClip } from '../../../types/timeline';
import { projectWorldToCanvas, type PreviewSceneObject, type SceneObjectCategory } from '../sceneObjectOverlayMath';
import { projectWorldLine } from './sceneOverlayProjectionPlans';

const LIGHT_CIRCLE_SEGMENTS = 48;

const BADGE_OVERLAY: Record<SceneObjectCategory, keyof PreviewOverlayFlags> = {
  camera: 'cameras',
  effector: 'effectors',
  light: 'lights',
  model: 'models',
  null: 'nulls',
  plane: 'planes',
  splat: 'splats',
};

export type SceneOverlayMark =
  | { type: 'world-origin' | 'origin'; key: string; x: number; y: number }
  | { type: 'name'; key: string; x: number; y: number; text: string }
  | { type: 'light'; key: string; d: string; color: string };

export function isSceneObjectBadgeVisible(object: PreviewSceneObject, overlays: PreviewOverlayFlags): boolean {
  return overlays[BADGE_OVERLAY[object.category]];
}

function offset(origin: SceneVector3, u: SceneVector3, uScale: number, v: SceneVector3, vScale: number): SceneVector3 {
  return {
    x: origin.x + u.x * uScale + v.x * vScale,
    y: origin.y + u.y * uScale + v.y * vScale,
    z: origin.z + u.z * uScale + v.z * vScale,
  };
}

/**
 * World lines that show how big a light is, matching the path tracer's light sources: a point light
 * is a sphere of its diameter (drawn as a circle facing the view), a panel a square of that size,
 * scaled with the clip, that shines along its local -Z.
 */
export function buildLightShapeLines(
  object: PreviewSceneObject,
  settings: LightClipSettings,
  camera: SceneCamera,
): Array<[SceneVector3, SceneVector3]> {
  const center = object.worldPosition;
  const radius = settings.diameter / 2;
  if (settings.kind === 'environment') return [];
  if (settings.kind === 'panel') {
    const { x, y, z } = object.axisBasis;
    const halfX = radius * (object.axisScale?.x ?? 1);
    const halfY = radius * (object.axisScale?.y ?? 1);
    const corners = ([[-1, -1], [1, -1], [1, 1], [-1, 1]] as const)
      .map(([sx, sy]) => offset(center, x, sx * halfX, y, sy * halfY));
    return [
      ...corners.map((corner, index): [SceneVector3, SceneVector3] => [corner, corners[(index + 1) % corners.length]]),
      [center, offset(center, z, -settings.diameter, x, 0)],
    ];
  }
  // Rows 0 and 1 of the view matrix are the camera's right and up vectors.
  const view = camera.viewMatrix;
  const right = { x: view[0], y: view[4], z: view[8] };
  const up = { x: view[1], y: view[5], z: view[9] };
  const points = Array.from({ length: LIGHT_CIRCLE_SEGMENTS }, (_, index) => {
    const angle = (index / LIGHT_CIRCLE_SEGMENTS) * Math.PI * 2;
    return offset(center, right, Math.cos(angle) * radius, up, Math.sin(angle) * radius);
  });
  return points.map((point, index) => [point, points[(index + 1) % points.length]]);
}

export function buildSceneOverlayMarks(
  objects: PreviewSceneObject[],
  camera: SceneCamera,
  canvasSize: { width: number; height: number },
  overlays: PreviewOverlayFlags,
  clips: TimelineClip[],
): SceneOverlayMark[] {
  const marks: SceneOverlayMark[] = [];
  if (overlays.worldOrigin) {
    const point = projectWorldToCanvas({ x: 0, y: 0, z: 0 }, camera, canvasSize);
    if (point.visible) marks.push({ type: 'world-origin', key: 'world-origin', x: point.x, y: point.y });
  }
  for (const object of objects) {
    if (object.category === 'light' && overlays.lightShapes) {
      const clip = clips.find((candidate) => candidate.id === object.clipId);
      const timeline = useTimelineStore.getState();
      const settings = clip
        ? timeline.getInterpolatedLightSettings(clip.id, timeline.playheadPosition - clip.startTime)
        : null;
      const d = settings && buildLightShapeLines(object, settings, camera)
        .map(([from, to]) => projectWorldLine(from, to, camera, canvasSize))
        .filter(Boolean)
        .join(' ');
      if (settings && d) marks.push({ type: 'light', key: `light-${object.clipId}`, d, color: settings.color });
    }
    if (!object.screen.visible) continue;
    const { x, y } = object.screen;
    if (overlays.origins) marks.push({ type: 'origin', key: `origin-${object.clipId}`, x, y });
    if (overlays.names) marks.push({ type: 'name', key: `name-${object.clipId}`, x, y, text: object.name });
  }
  return marks;
}
