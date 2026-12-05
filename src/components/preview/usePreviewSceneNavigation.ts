import { useCallback, useEffect, useRef, type Dispatch, type MutableRefObject, type RefObject, type SetStateAction } from 'react';
import type { FocusEvent as ReactFocusEvent, KeyboardEvent as ReactKeyboardEvent } from 'react';

import {
  resolveOrbitCameraFrame,
} from '../../engine/gaussian/core/SplatCameraUtils';
import type { SceneVector3 } from '../../engine/scene/types';
import type { TimelineClip } from '../../types/timeline';
import type { ClipTransform } from '../../types/timelineCore';
import { useEngineStore } from '../../stores/engineStore';
import { usePreviewSceneNavigationPointerEffects } from './usePreviewSceneNavigationPointerEffects';

type EditCameraViewMode = 'camera' | 'front' | 'side' | 'top';
type CameraNavMoveCode = 'KeyW' | 'KeyA' | 'KeyS' | 'KeyD' | 'KeyQ' | 'KeyE';

interface PreviewSize {
  width: number;
  height: number;
}

interface SceneNavCameraValues {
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

interface UsePreviewSceneNavigationOptions {
  applyNavigationCameraValues: (clip: TimelineClip, values: SceneNavCameraValues) => void;
  containerRef: RefObject<HTMLDivElement | null>;
  editCameraModeActive: boolean;
  effectiveResolution: PreviewSize;
  endSceneNavHistoryBatch: (label?: string) => void;
  finishGaussianKeyboardBatch: () => void;
  gaussianFpsLookStart: MutableRefObject<FpsLookStart>;
  gaussianWheelBatchTimerRef: MutableRefObject<number | null>;
  gaussianKeyboardBatchActiveRef: MutableRefObject<boolean>;
  gaussianKeyboardFrameRef: MutableRefObject<number | null>;
  gaussianKeyboardLastTimeRef: MutableRefObject<number | null>;
  gaussianKeyboardMoveCodesRef: MutableRefObject<Set<CameraNavMoveCode>>;
  gaussianOrbitStart: MutableRefObject<OrbitStart>;
  gaussianPanStart: MutableRefObject<PanStart>;
  getFreshSceneNavTransform: (clip: TimelineClip | null) => ClipTransform | null;
  getSceneNavPointerLockTarget: () => HTMLElement | null;
  getSceneNavSolveSettings: (clip: TimelineClip | null) => SceneNavSolveSettings | null;
  isGaussianFpsLooking: boolean;
  isGaussianOrbiting: boolean;
  isGaussianPanning: boolean;
  isPreviewShortcutTarget: () => boolean;
  navigationSceneNavClip: TimelineClip | null;
  sceneNavEnabled: boolean;
  sceneNavFpsMoveSpeed: number;
  setEditCameraView: (mode: EditCameraViewMode) => void;
  setIsEditCameraOrthoPanning: Dispatch<SetStateAction<boolean>>;
  setIsGaussianOrbiting: Dispatch<SetStateAction<boolean>>;
  setIsGaussianPanning: Dispatch<SetStateAction<boolean>>;
  startSceneNavHistoryBatch: (label: string) => void;
  bindSceneNavGestureCallback: <T extends unknown[]>(action: (...args: T) => void) => (...args: T) => void;
  stopGaussianFpsLook: (exitPointerLock?: boolean) => void;
  stopGaussianKeyboardLoop: () => void;
  stopGaussianKeyboardMovement: () => void;
}

interface PreviewSceneNavigationHandlers {
  handleSceneNavBlur: (event?: ReactFocusEvent<HTMLDivElement>) => void;
  handleSceneNavKeyDown: (event: ReactKeyboardEvent<HTMLDivElement>) => void;
  handleSceneNavKeyUp: (event: ReactKeyboardEvent<HTMLDivElement>) => void;
  handleSceneNavPointerEnter: () => void;
  handleSceneNavPointerLeave: () => void;
}

const CAMERA_NAV_MOVE_CODES = new Set<CameraNavMoveCode>(['KeyW', 'KeyA', 'KeyS', 'KeyD', 'KeyQ', 'KeyE']);
function isCameraNavMoveCode(code: string): code is CameraNavMoveCode {
  return CAMERA_NAV_MOVE_CODES.has(code as CameraNavMoveCode);
}

function addSceneVectors(a: SceneVector3, b: SceneVector3): SceneVector3 {
  return { x: a.x + b.x, y: a.y + b.y, z: a.z + b.z };
}

function scaleSceneVector(vector: SceneVector3, scale: number): SceneVector3 {
  return { x: vector.x * scale, y: vector.y * scale, z: vector.z * scale };
}

interface SceneNavigationMoveBasis {
  right: SceneVector3;
  cameraUp: SceneVector3;
  forward: SceneVector3;
  distance: number;
}

export function resolveSceneNavigationKeyboardDelta(
  frame: SceneNavigationMoveBasis,
  input: { right: number; up: number; forward: number },
  deltaSeconds: number,
  speed: number,
): SceneVector3 {
  const inputMagnitude = Math.hypot(input.right, input.up, input.forward);
  if (inputMagnitude === 0) return { x: 0, y: 0, z: 0 };

  const movementStep = Math.max(0.15, frame.distance * 0.85) * deltaSeconds * speed;
  const normalizedStep = movementStep / Math.max(1, inputMagnitude);
  return addSceneVectors(
    addSceneVectors(
      scaleSceneVector(frame.right, input.right * normalizedStep),
      scaleSceneVector(frame.cameraUp, input.up * normalizedStep),
    ),
    scaleSceneVector(frame.forward, input.forward * normalizedStep),
  );
}

function getEditCameraViewModeFromKey(event: Pick<KeyboardEvent, 'code' | 'key'>): EditCameraViewMode | null {
  if (event.code === 'Digit1' || event.code === 'Numpad1' || event.key === '1') return 'front';
  if (event.code === 'Digit2' || event.code === 'Numpad2' || event.key === '2') return 'side';
  if (event.code === 'Digit3' || event.code === 'Numpad3' || event.key === '3') return 'top';
  if (event.code === 'Digit4' || event.code === 'Numpad4' || event.key === '4') return 'camera';
  return null;
}

function isTextEntryTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  return (
    target instanceof HTMLInputElement ||
    target instanceof HTMLTextAreaElement ||
    target instanceof HTMLSelectElement ||
    target.isContentEditable
  );
}

/**
 * WASD/QE while the pointer is over the preview and the preview itself does not have focus
 * (focus left in the timeline or a panel). The keys used to work only after a click into the
 * canvas, in practice mostly while the right button held the look gesture. A move key is taken
 * unless a text field or a modal dialog has focus.
 */
export function shouldClaimHoveredSceneNavKey(
  event: Pick<KeyboardEvent, 'code' | 'altKey' | 'ctrlKey' | 'metaKey' | 'target'>,
  container: HTMLElement | null,
  pointerOver: boolean,
  activeElement: Element | null,
): boolean {
  if (!container || !pointerOver || !isCameraNavMoveCode(event.code)) return false;
  if (event.altKey || event.ctrlKey || event.metaKey) return false;
  if (activeElement && container.contains(activeElement)) return false;
  if (isTextEntryTarget(event.target) || isTextEntryTarget(activeElement)) return false;
  return !(activeElement instanceof Element && activeElement.closest('[role="dialog"], [aria-modal="true"], dialog'));
}

export function usePreviewSceneNavigation({
  applyNavigationCameraValues,
  bindSceneNavGestureCallback,
  containerRef,
  editCameraModeActive,
  effectiveResolution,
  endSceneNavHistoryBatch,
  finishGaussianKeyboardBatch,
  gaussianFpsLookStart,
  gaussianWheelBatchTimerRef,
  gaussianKeyboardBatchActiveRef,
  gaussianKeyboardFrameRef,
  gaussianKeyboardLastTimeRef,
  gaussianKeyboardMoveCodesRef,
  gaussianOrbitStart,
  gaussianPanStart,
  getFreshSceneNavTransform,
  getSceneNavPointerLockTarget,
  getSceneNavSolveSettings,
  isGaussianFpsLooking,
  isGaussianOrbiting,
  isGaussianPanning,
  isPreviewShortcutTarget,
  navigationSceneNavClip,
  sceneNavEnabled,
  sceneNavFpsMoveSpeed,
  setEditCameraView,
  setIsEditCameraOrthoPanning,
  setIsGaussianOrbiting,
  setIsGaussianPanning,
  startSceneNavHistoryBatch,
  stopGaussianFpsLook,
  stopGaussianKeyboardLoop,
  stopGaussianKeyboardMovement,
}: UsePreviewSceneNavigationOptions): PreviewSceneNavigationHandlers {
  const tickGaussianKeyboardMovementRef = useRef<(timestamp: number) => void>(() => undefined);
  const sceneNavPointerOverRef = useRef(false);
  // Bound to the open navigation gesture, so a key pressed during a right-button look keeps
  // moving. The frame ref is cleared outside the bound callback: a tick whose gesture has ended
  // is skipped, and a ref left set would stop every later key press from restarting the loop.
  const requestGaussianKeyboardTick = useCallback(() => {
    const tick = bindSceneNavGestureCallback((timestamp: number) => tickGaussianKeyboardMovementRef.current(timestamp));
    gaussianKeyboardFrameRef.current = window.requestAnimationFrame((timestamp) => {
      gaussianKeyboardFrameRef.current = null;
      tick(timestamp);
    });
  }, [bindSceneNavGestureCallback, gaussianKeyboardFrameRef]);
  const tickGaussianKeyboardMovement = useCallback((timestamp: number) => {
    gaussianKeyboardFrameRef.current = null;

    const container = containerRef.current;
    const keyboardOwned = container !== null
      && (container.contains(document.activeElement) || sceneNavPointerOverRef.current);
    if (!sceneNavEnabled || !navigationSceneNavClip || !keyboardOwned) {
      stopGaussianKeyboardMovement();
      return;
    }

    const activeCodes = gaussianKeyboardMoveCodesRef.current;
    if (activeCodes.size === 0) {
      stopGaussianKeyboardLoop();
      finishGaussianKeyboardBatch();
      return;
    }

    const dt = gaussianKeyboardLastTimeRef.current === null
      ? 1 / 60
      : Math.min(0.05, (timestamp - gaussianKeyboardLastTimeRef.current) / 1000);
    gaussianKeyboardLastTimeRef.current = timestamp;

    const freshTransform = getFreshSceneNavTransform(navigationSceneNavClip);
    if (!freshTransform) {
      stopGaussianKeyboardMovement();
      return;
    }

    const rightInput = (activeCodes.has('KeyD') ? 1 : 0) - (activeCodes.has('KeyA') ? 1 : 0);
    const upInput = (activeCodes.has('KeyE') ? 1 : 0) - (activeCodes.has('KeyQ') ? 1 : 0);
    const forwardInput = (activeCodes.has('KeyW') ? 1 : 0) - (activeCodes.has('KeyS') ? 1 : 0);

    if (rightInput === 0 && upInput === 0 && forwardInput === 0) {
      stopGaussianKeyboardLoop();
      finishGaussianKeyboardBatch();
      return;
    }

    const clipSource = navigationSceneNavClip.source;
    if (!clipSource || clipSource.type !== 'camera') {
      stopGaussianKeyboardMovement();
      return;
    }
    const solveSettings = getSceneNavSolveSettings(navigationSceneNavClip);
    if (!solveSettings) {
      stopGaussianKeyboardMovement();
      return;
    }
    const frame = resolveOrbitCameraFrame(
      freshTransform,
      solveSettings.settings,
      { width: effectiveResolution.width, height: effectiveResolution.height },
    );
    const positionDelta = resolveSceneNavigationKeyboardDelta(
      frame,
      { right: rightInput, up: upInput, forward: forwardInput },
      dt,
      sceneNavFpsMoveSpeed,
    );

    applyNavigationCameraValues(navigationSceneNavClip, {
      positionX: freshTransform.position.x + positionDelta.x,
      positionY: freshTransform.position.y + positionDelta.y,
      positionZ: freshTransform.position.z + positionDelta.z,
    });

    requestGaussianKeyboardTick();
  }, [
    applyNavigationCameraValues,
    containerRef,
    effectiveResolution.height,
    effectiveResolution.width,
    finishGaussianKeyboardBatch,
    gaussianKeyboardFrameRef,
    gaussianKeyboardLastTimeRef,
    gaussianKeyboardMoveCodesRef,
    getFreshSceneNavTransform,
    getSceneNavSolveSettings,
    navigationSceneNavClip,
    requestGaussianKeyboardTick,
    sceneNavEnabled,
    sceneNavFpsMoveSpeed,
    stopGaussianKeyboardLoop,
    stopGaussianKeyboardMovement,
  ]);

  useEffect(() => {
    tickGaussianKeyboardMovementRef.current = tickGaussianKeyboardMovement;
  }, [tickGaussianKeyboardMovement]);

  const startGaussianKeyboardMovement = useCallback(() => {
    if (gaussianKeyboardFrameRef.current !== null) return;
    requestGaussianKeyboardTick();
  }, [gaussianKeyboardFrameRef, requestGaussianKeyboardTick]);

  const beginKeyboardMove = useCallback((code: CameraNavMoveCode) => {
    useEngineStore.getState().setSceneNavOrbitTarget(null);

    if (!gaussianKeyboardBatchActiveRef.current) {
      startSceneNavHistoryBatch('Scene move');
      gaussianKeyboardBatchActiveRef.current = true;
    }

    gaussianKeyboardMoveCodesRef.current.add(code);
    startGaussianKeyboardMovement();
  }, [
    gaussianKeyboardBatchActiveRef,
    gaussianKeyboardMoveCodesRef,
    startGaussianKeyboardMovement,
    startSceneNavHistoryBatch,
  ]);

  const handleSceneNavKeyDown = useCallback((event: ReactKeyboardEvent<HTMLDivElement>) => {
    if (event.target instanceof Element && event.target.closest('.perspective-preview-editor')) return;
    if (!sceneNavEnabled || !navigationSceneNavClip) return;
    if (event.altKey || event.ctrlKey || event.metaKey) return;
    if (!isCameraNavMoveCode(event.code)) return;

    event.preventDefault();
    beginKeyboardMove(event.code);
  }, [beginKeyboardMove, navigationSceneNavClip, sceneNavEnabled]);

  // Move keys while the pointer is over the preview but focus is elsewhere: the first key moves
  // focus into the preview (later key events, key-up included, reach the handlers above) and is
  // kept from global shortcuts such as A (selection tool) or E (ellipse mask).
  useEffect(() => {
    if (!sceneNavEnabled || !navigationSceneNavClip) return;
    const handleHoveredKeyDown = (event: KeyboardEvent) => {
      const container = containerRef.current;
      if (!shouldClaimHoveredSceneNavKey(event, container, sceneNavPointerOverRef.current, document.activeElement)) return;
      event.preventDefault();
      event.stopPropagation();
      container?.focus({ preventScroll: true });
      beginKeyboardMove(event.code as CameraNavMoveCode);
    };
    window.addEventListener('keydown', handleHoveredKeyDown, { capture: true });
    return () => window.removeEventListener('keydown', handleHoveredKeyDown, { capture: true });
  }, [beginKeyboardMove, containerRef, navigationSceneNavClip, sceneNavEnabled]);

  const handleSceneNavPointerEnter = useCallback(() => {
    sceneNavPointerOverRef.current = true;
  }, []);

  const handleSceneNavPointerLeave = useCallback(() => {
    sceneNavPointerOverRef.current = false;
  }, []);

  const handleSceneNavKeyUp = useCallback((event: ReactKeyboardEvent<HTMLDivElement>) => {
    if (event.target instanceof Element && event.target.closest('.perspective-preview-editor')) return;
    if (!isCameraNavMoveCode(event.code)) return;

    event.preventDefault();
    gaussianKeyboardMoveCodesRef.current.delete(event.code);

    if (gaussianKeyboardMoveCodesRef.current.size === 0) {
      stopGaussianKeyboardLoop();
      finishGaussianKeyboardBatch();
    }
  }, [finishGaussianKeyboardBatch, gaussianKeyboardMoveCodesRef, stopGaussianKeyboardLoop]);

  const handleSceneNavBlur = useCallback((event?: ReactFocusEvent<HTMLDivElement>) => {
    // Focus moving between the preview and its own controls is not leaving the preview.
    const nextFocus = event?.relatedTarget;
    if (nextFocus instanceof Node && containerRef.current?.contains(nextFocus)) return;
    stopGaussianFpsLook();
    stopGaussianKeyboardMovement();
    setIsEditCameraOrthoPanning(false);
  }, [containerRef, setIsEditCameraOrthoPanning, stopGaussianFpsLook, stopGaussianKeyboardMovement]);

  useEffect(() => {
    if (!editCameraModeActive) return;

    const handleEditCameraViewShortcut = (event: KeyboardEvent) => {
      if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
      if (isTextEntryTarget(event.target)) return;

      const mode = getEditCameraViewModeFromKey(event);
      if (!mode) return;
      if (!isPreviewShortcutTarget()) return;

      event.preventDefault();
      event.stopPropagation();
      stopGaussianFpsLook();
      stopGaussianKeyboardMovement();
      setEditCameraView(mode);
      containerRef.current?.focus({ preventScroll: true });
    };

    window.addEventListener('keydown', handleEditCameraViewShortcut, { capture: true });
    return () => window.removeEventListener('keydown', handleEditCameraViewShortcut, { capture: true });
  }, [
    containerRef,
    editCameraModeActive,
    isPreviewShortcutTarget,
    setEditCameraView,
    stopGaussianFpsLook,
    stopGaussianKeyboardMovement,
  ]);

  useEffect(() => {
    const gaussianOrbitStartState = gaussianOrbitStart.current;
    const gaussianPanStartState = gaussianPanStart.current;

    return () => {
      if (gaussianWheelBatchTimerRef.current !== null) {
        window.clearTimeout(gaussianWheelBatchTimerRef.current);
        gaussianWheelBatchTimerRef.current = null;
        endSceneNavHistoryBatch();
      }
      if (gaussianOrbitStartState.clipId) {
        gaussianOrbitStartState.clipId = null;
        endSceneNavHistoryBatch();
      }
      if (gaussianPanStartState.clipId) {
        gaussianPanStartState.clipId = null;
        endSceneNavHistoryBatch();
      }
      stopGaussianFpsLook();
      stopGaussianKeyboardMovement();
    };
  }, [
    endSceneNavHistoryBatch,
    gaussianOrbitStart,
    gaussianPanStart,
    gaussianWheelBatchTimerRef,
    stopGaussianFpsLook,
    stopGaussianKeyboardMovement,
  ]);

  usePreviewSceneNavigationPointerEffects({
    applyNavigationCameraValues,
    effectiveResolution,
    endSceneNavHistoryBatch,
    gaussianFpsLookStart,
    gaussianOrbitStart,
    gaussianPanStart,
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
  });

  return {
    handleSceneNavBlur,
    handleSceneNavKeyDown,
    handleSceneNavKeyUp,
    handleSceneNavPointerEnter,
    handleSceneNavPointerLeave,
  };
}
