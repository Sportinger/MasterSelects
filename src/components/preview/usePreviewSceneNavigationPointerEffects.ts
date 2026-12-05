import { useEffect, type Dispatch, type MutableRefObject, type SetStateAction } from 'react';

import {
  resolveOrbitCameraFrame,
  resolveOrbitCameraTranslationForFixedEye,
} from '../../engine/gaussian/core/SplatCameraUtils';
import type { SceneVector3 } from '../../engine/scene/types';
import type { TimelineClip } from '../../types/timeline';
import type { ClipTransform } from '../../types/timelineCore';
import { resolveSceneOrbitPosition } from './previewSceneCameraMath';

interface PreviewSize {
  width: number;
  height: number;
}

interface SceneNavCameraValues {
  orbitPivot?: { x: number; y: number; z: number };
  positionX?: number;
  positionY?: number;
  positionZ?: number;
  rotationX?: number;
  rotationY?: number;
}

interface OrbitStart {
  clipId: string | null;
  x: number;
  y: number;
  pitch: number;
  yaw: number;
  roll: number;
  startPosX: number;
  startPosY: number;
  startPosZ: number;
  pivotX: number;
  pivotY: number;
  pivotZ: number;
  radius: number;
  localOffsetX?: number;
  localOffsetY?: number;
  localOffsetZ?: number;
  /** Where the orbit last placed the camera; unset until its first step (the start position counts). */
  placedPosX?: number;
  placedPosY?: number;
  placedPosZ?: number;
}

interface PanStart {
  clipId: string | null;
  x: number;
  y: number;
  panX: number;
  panY: number;
  panZ: number;
}

interface FpsLookStart {
  clipId: string | null;
  x: number;
  y: number;
}

interface SceneNavSolveSettings {
  settings: {
    nearPlane: number;
    farPlane: number;
    fov: number;
    minimumDistance: number;
  };
  sceneBounds?: { min: [number, number, number]; max: [number, number, number] };
}

interface UsePreviewSceneNavigationPointerEffectsOptions {
  applyNavigationCameraValues: (clip: TimelineClip, values: SceneNavCameraValues) => void;
  effectiveResolution: PreviewSize;
  endSceneNavHistoryBatch: (label?: string) => void;
  gaussianFpsLookStart: MutableRefObject<FpsLookStart>;
  gaussianOrbitStart: MutableRefObject<OrbitStart>;
  gaussianPanStart: MutableRefObject<PanStart>;
  getFreshSceneNavTransform: (clip: TimelineClip | null) => ClipTransform | null;
  getSceneNavPointerLockTarget: () => HTMLElement | null;
  getSceneNavSolveSettings: (clip: TimelineClip | null) => SceneNavSolveSettings | null;
  isGaussianFpsLooking: boolean;
  isGaussianOrbiting: boolean;
  isGaussianPanning: boolean;
  navigationSceneNavClip: TimelineClip | null;
  sceneNavEnabled: boolean;
  setIsGaussianOrbiting: Dispatch<SetStateAction<boolean>>;
  setIsGaussianPanning: Dispatch<SetStateAction<boolean>>;
  stopGaussianFpsLook: (exitPointerLock?: boolean) => void;
  stopGaussianKeyboardMovement: () => void;
}

const CAMERA_NAV_FPS_LOOK_SPEED = 0.18;
const CAMERA_NAV_ORBIT_SPEED = 0.25;

/**
 * Orbit drag rotation. Positive pitch raises the eye in the scene-camera basis,
 * carrying the front of the orbited scene downward with a downward pointer drag.
 */
export function resolveSceneOrbitDragRotation(pitch: number, yaw: number, deltaX: number, deltaY: number): { pitch: number; yaw: number } {
  return { pitch: pitch + deltaY * CAMERA_NAV_ORBIT_SPEED, yaw: yaw - deltaX * CAMERA_NAV_ORBIT_SPEED };
}

export function resolveSceneNavigationLookRotation(
  rotation: { x: number; y: number },
  deltaX: number,
  deltaY: number,
): { pitch: number; yaw: number } {
  return {
    pitch: rotation.x + deltaY * CAMERA_NAV_FPS_LOOK_SPEED,
    // Positive camera yaw points the view to the left in the scene-camera
    // basis, so a rightward FPS-look drag must reduce the stored yaw value.
    yaw: rotation.y - deltaX * CAMERA_NAV_FPS_LOOK_SPEED,
  };
}

const ORBIT_DRIFT_EPSILON = 1e-9;

/**
 * Lets the orbit rig follow camera moves made by something else during an orbit drag, typically
 * WASD/QE flying while the left button is held. Each orbit step is computed from the pivot and
 * start pose of the mouse press; without this, every pointer move pulled the camera back onto
 * the orbit sphere around the old pivot and undid the flight. The distance the camera moved
 * since the orbit last placed it is added to the pivot and the start position, so the orbit
 * continues around a pivot that travelled with the camera. Mutates and returns the start.
 */
export function followSceneOrbitCameraDrift<T extends OrbitStart>(start: T, current: SceneVector3 | null): T {
  if (!current) return start;
  const driftX = current.x - (start.placedPosX ?? start.startPosX);
  const driftY = current.y - (start.placedPosY ?? start.startPosY);
  const driftZ = current.z - (start.placedPosZ ?? start.startPosZ);
  if (Math.abs(driftX) <= ORBIT_DRIFT_EPSILON && Math.abs(driftY) <= ORBIT_DRIFT_EPSILON && Math.abs(driftZ) <= ORBIT_DRIFT_EPSILON) {
    return start;
  }
  start.pivotX += driftX; start.pivotY += driftY; start.pivotZ += driftZ;
  start.startPosX += driftX; start.startPosY += driftY; start.startPosZ += driftZ;
  start.placedPosX = current.x; start.placedPosY = current.y; start.placedPosZ = current.z;
  return start;
}

function addSceneVectors(a: SceneVector3, b: SceneVector3): SceneVector3 {
  return { x: a.x + b.x, y: a.y + b.y, z: a.z + b.z };
}

function scaleSceneVector(vector: SceneVector3, scale: number): SceneVector3 {
  return { x: vector.x * scale, y: vector.y * scale, z: vector.z * scale };
}

export function usePreviewSceneNavigationPointerEffects({
  applyNavigationCameraValues,
  effectiveResolution,
  endSceneNavHistoryBatch,
  gaussianFpsLookStart,
  gaussianOrbitStart: gaussianOrbitStartRef,
  gaussianPanStart: gaussianPanStartRef,
  getFreshSceneNavTransform,
  getSceneNavPointerLockTarget,
  getSceneNavSolveSettings,
  isGaussianFpsLooking,
  isGaussianOrbiting,
  isGaussianPanning,
  navigationSceneNavClip,
  sceneNavEnabled,
  setIsGaussianOrbiting,
  setIsGaussianPanning,
  stopGaussianFpsLook,
  stopGaussianKeyboardMovement,
}: UsePreviewSceneNavigationPointerEffectsOptions): void {
  useEffect(() => {
    if (sceneNavEnabled) return;
    stopGaussianFpsLook();
    stopGaussianKeyboardMovement();
    if (isGaussianOrbiting) {
      gaussianOrbitStartRef.current.clipId = null;
      setIsGaussianOrbiting(false);
      endSceneNavHistoryBatch('Scene orbit');
    }
    if (isGaussianPanning) {
      gaussianPanStartRef.current.clipId = null;
      setIsGaussianPanning(false);
      endSceneNavHistoryBatch('Scene pan');
    }
  }, [
    endSceneNavHistoryBatch,
    gaussianOrbitStartRef,
    gaussianPanStartRef,
    isGaussianOrbiting,
    isGaussianPanning,
    sceneNavEnabled,
    setIsGaussianOrbiting,
    setIsGaussianPanning,
    stopGaussianFpsLook,
    stopGaussianKeyboardMovement,
  ]);

  useEffect(() => {
    if (!isGaussianOrbiting) return;

    const handleWindowMouseMove = (event: MouseEvent) => {
      const orbitStart = gaussianOrbitStartRef.current;
      if (!orbitStart.clipId) return;
      if (!navigationSceneNavClip || navigationSceneNavClip.id !== orbitStart.clipId) return;
      // WASD may have flown the camera since the last orbit step: the rig travels along.
      followSceneOrbitCameraDrift(orbitStart, getFreshSceneNavTransform(navigationSceneNavClip)?.position ?? null);
      const {
        x,
        y,
        pitch,
        yaw,
        roll,
        startPosX,
        startPosY,
        startPosZ,
        pivotX,
        pivotY,
        pivotZ,
        radius,
        localOffsetX,
        localOffsetY,
        localOffsetZ,
      } = orbitStart;

      const dx = event.clientX - x;
      const dy = event.clientY - y;
      const { pitch: nextPitch, yaw: nextYaw } = resolveSceneOrbitDragRotation(pitch, yaw, dx, dy);
      const solveSettings = getSceneNavSolveSettings(navigationSceneNavClip);

      let nextPosition = { x: startPosX, y: startPosY, z: startPosZ };
      if (solveSettings && radius > 1e-6) {
        const frame = resolveOrbitCameraFrame(
          {
            position: { x: startPosX, y: startPosY, z: startPosZ },
            scale: { all: 1, x: 1, y: 1 },
            rotation: { x: nextPitch, y: nextYaw, z: roll },
          },
          solveSettings.settings,
          { width: effectiveResolution.width, height: effectiveResolution.height },
          solveSettings.sceneBounds,
        );
        if (
          localOffsetX !== undefined &&
          localOffsetY !== undefined &&
          localOffsetZ !== undefined
        ) {
          nextPosition = resolveSceneOrbitPosition(
            frame,
            { x: pivotX, y: pivotY, z: pivotZ },
            { x: localOffsetX, y: localOffsetY, z: localOffsetZ },
          );
        } else {
          nextPosition = {
            x: pivotX - frame.forward.x * radius,
            y: pivotY - frame.forward.y * radius,
            z: pivotZ - frame.forward.z * radius,
          };
        }
      }

      orbitStart.placedPosX = nextPosition.x;
      orbitStart.placedPosY = nextPosition.y;
      orbitStart.placedPosZ = nextPosition.z;
      applyNavigationCameraValues(navigationSceneNavClip, {
        orbitPivot: { x: pivotX, y: pivotY, z: pivotZ },
        positionX: nextPosition.x,
        positionY: nextPosition.y,
        positionZ: nextPosition.z,
        rotationX: nextPitch,
        rotationY: nextYaw,
      });
    };

    const finishGaussianOrbit = () => {
      gaussianOrbitStartRef.current.clipId = null;
      setIsGaussianOrbiting(false);
      endSceneNavHistoryBatch('Scene orbit');
    };

    window.addEventListener('mousemove', handleWindowMouseMove);
    window.addEventListener('mouseup', finishGaussianOrbit);

    return () => {
      window.removeEventListener('mousemove', handleWindowMouseMove);
      window.removeEventListener('mouseup', finishGaussianOrbit);
    };
  }, [
    applyNavigationCameraValues,
    effectiveResolution.height,
    effectiveResolution.width,
    endSceneNavHistoryBatch,
    gaussianOrbitStartRef,
    getFreshSceneNavTransform,
    getSceneNavSolveSettings,
    isGaussianOrbiting,
    navigationSceneNavClip,
    setIsGaussianOrbiting,
  ]);

  useEffect(() => {
    if (!isGaussianFpsLooking || !navigationSceneNavClip) return;

    const handleWindowMouseMove = (event: MouseEvent) => {
      const { clipId, x, y } = gaussianFpsLookStart.current;
      if (!clipId) return;

      const freshTransform = getFreshSceneNavTransform(navigationSceneNavClip);
      const solveSettings = getSceneNavSolveSettings(navigationSceneNavClip);
      if (!freshTransform || !solveSettings) return;

      const pointerLockTarget = getSceneNavPointerLockTarget();
      const pointerLockActive = pointerLockTarget !== null && document.pointerLockElement === pointerLockTarget;
      const deltaX = pointerLockActive ? event.movementX : event.clientX - x;
      const deltaY = pointerLockActive ? event.movementY : event.clientY - y;

      if (!pointerLockActive) {
        gaussianFpsLookStart.current.x = event.clientX;
        gaussianFpsLookStart.current.y = event.clientY;
      }

      if (deltaX === 0 && deltaY === 0) return;

      const { pitch: nextPitch, yaw: nextYaw } = resolveSceneNavigationLookRotation(
        freshTransform.rotation,
        deltaX,
        deltaY,
      );
      const nextTranslation = resolveOrbitCameraTranslationForFixedEye(
        freshTransform,
        {
          x: nextPitch,
          y: nextYaw,
          z: freshTransform.rotation.z,
        },
        solveSettings.settings,
        { width: effectiveResolution.width, height: effectiveResolution.height },
        solveSettings.sceneBounds,
      );

      applyNavigationCameraValues(navigationSceneNavClip, {
        positionX: nextTranslation.positionX,
        positionY: nextTranslation.positionY,
        positionZ: nextTranslation.positionZ,
        rotationX: nextPitch,
        rotationY: nextYaw,
      });
    };

    const finishGaussianFpsLook = () => {
      stopGaussianFpsLook();
    };

    const handlePointerLockChange = () => {
      const pointerLockTarget = getSceneNavPointerLockTarget();
      const pointerLockActive = pointerLockTarget !== null && document.pointerLockElement === pointerLockTarget;
      if (!pointerLockActive && gaussianFpsLookStart.current.clipId) {
        stopGaussianFpsLook(false);
      }
    };

    window.addEventListener('mousemove', handleWindowMouseMove);
    window.addEventListener('mouseup', finishGaussianFpsLook);
    document.addEventListener('pointerlockchange', handlePointerLockChange);

    return () => {
      window.removeEventListener('mousemove', handleWindowMouseMove);
      window.removeEventListener('mouseup', finishGaussianFpsLook);
      document.removeEventListener('pointerlockchange', handlePointerLockChange);
    };
  }, [
    applyNavigationCameraValues,
    effectiveResolution.height,
    effectiveResolution.width,
    gaussianFpsLookStart,
    getFreshSceneNavTransform,
    getSceneNavPointerLockTarget,
    getSceneNavSolveSettings,
    isGaussianFpsLooking,
    navigationSceneNavClip,
    stopGaussianFpsLook,
  ]);

  useEffect(() => {
    if (!isGaussianPanning) return;

    const handleWindowMouseMove = (event: MouseEvent) => {
      const panStart = gaussianPanStartRef.current;
      if (!panStart.clipId) return;
      if (!navigationSceneNavClip || navigationSceneNavClip.id !== panStart.clipId) return;

      // Incremental from the camera's current pose, like look: a pan computed from the pose of
      // the mouse press undid WASD flying on every pointer move.
      const dx = event.clientX - panStart.x;
      const dy = event.clientY - panStart.y;
      if (dx === 0 && dy === 0) return;
      const freshTransform = getFreshSceneNavTransform(navigationSceneNavClip);
      const solveSettings = getSceneNavSolveSettings(navigationSceneNavClip);
      if (!freshTransform || !solveSettings) return;
      panStart.x = event.clientX;
      panStart.y = event.clientY;
      const { x: panX, y: panY, z: panZ } = freshTransform.position;

      const frame = resolveOrbitCameraFrame(
        freshTransform,
        solveSettings.settings,
        { width: effectiveResolution.width, height: effectiveResolution.height },
        solveSettings.sceneBounds,
      );
      const worldPerPixel = (2 * frame.distance * Math.tan(((frame.fovDegrees * Math.PI) / 180) * 0.5)) /
        Math.max(1, effectiveResolution.height);
      const positionDelta = addSceneVectors(
        scaleSceneVector(frame.right, -dx * worldPerPixel),
        scaleSceneVector(frame.cameraUp, dy * worldPerPixel),
      );

      applyNavigationCameraValues(navigationSceneNavClip, {
        positionX: panX + positionDelta.x,
        positionY: panY + positionDelta.y,
        positionZ: panZ + positionDelta.z,
      });
    };

    const finishGaussianPan = () => {
      gaussianPanStartRef.current.clipId = null;
      setIsGaussianPanning(false);
      endSceneNavHistoryBatch('Scene pan');
    };

    window.addEventListener('mousemove', handleWindowMouseMove);
    window.addEventListener('mouseup', finishGaussianPan);

    return () => {
      window.removeEventListener('mousemove', handleWindowMouseMove);
      window.removeEventListener('mouseup', finishGaussianPan);
    };
  }, [
    applyNavigationCameraValues,
    effectiveResolution.height,
    effectiveResolution.width,
    endSceneNavHistoryBatch,
    gaussianPanStartRef,
    getFreshSceneNavTransform,
    getSceneNavSolveSettings,
    isGaussianPanning,
    navigationSceneNavClip,
    setIsGaussianPanning,
  ]);
}
