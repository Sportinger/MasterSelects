import { useCallback, useEffect, useId, useMemo, useRef, useState, useSyncExternalStore, type MouseEvent as ReactMouseEvent, type PointerEvent as ReactPointerEvent } from 'react';
import { createPortal } from 'react-dom';
import type { TimelineClip, TimelineTrack } from '../../types/timeline';
import type { ClipTransform } from '../../types/timelineCore';
import { endBatch, startBatch } from '../../stores/historyStore';
import { useEngineStore } from '../../stores/engineStore';
import { useTimelineStore } from '../../stores/timeline';
import { getSceneCameraNavDraftRevision, subscribeSceneCameraNavDraft } from '../../services/sceneCameraNavDraft';
import { renderHostPort } from '../../services/render/renderHostPort';
import type { SceneCameraConfig, SceneViewport } from '../../engine/scene/types';
import type { PreviewOverlayFlags } from '../../services/previewOverlayCatalog';
import {
  buildCameraPreviewSceneObject,
  collectPreviewSceneObjects,
  resolveAxisScreenHandle,
  type PreviewSceneObject,
  type SceneAxisScreenHandle,
  type SceneGizmoAxis,
  type SceneGizmoMode,
} from './sceneObjectOverlayMath';
import {
  SceneAxisGizmoLayers,
  SceneCameraWireframeSvg,
  SceneGizmoToolbar,
  SceneObjectHandles,
  SceneRotateGizmo,
  SceneWorldGridSvg,
} from './sceneOverlay/SceneOverlayChrome';
import {
  AXES,
  buildCameraWireframePaths,
  resolveDisplayObjects,
} from './sceneOverlay/sceneOverlayDisplayPlans';
import {
  buildProjectedRotateRing,
  buildWorldGridPaths,
} from './sceneOverlay/sceneOverlayProjectionPlans';
import {
  cloneTransform,
  getDragSpeedMultiplier,
  resolveTransformPropertyUpdates,
} from './sceneOverlay/sceneOverlayTransformPlans';
import { createAxisPlaneDrag } from './sceneOverlay/sceneOverlayDragGeometry';
import { applyDragTransform } from './sceneOverlay/sceneOverlayDragTransformPlans';
import { publishLayerTransformPreview } from './publishLayerTransformPreview';
import { SceneOverlayMarks } from './sceneOverlay/SceneOverlayMarks';
import { buildSceneOverlayMarks, isSceneObjectBadgeVisible } from './sceneOverlay/sceneOverlayMarkPlans';
import { useSceneOverlayGizmoHandlers } from './sceneOverlay/useSceneOverlayGizmoHandlers';
import { useSceneOverlayKeybindings } from './sceneOverlay/useSceneOverlayKeybindings';
import { isTouchBridgedMouseEvent } from './useTouchMouseBridge';
import {
  SceneObjectOrbitContextMenu,
  type SceneObjectOrbitContextMenuState,
} from './SceneObjectOrbitContextMenu';
import type {
  ClipTransformPatch,
  DisplayCameraWireframePath,
  DisplayWorldGridPath,
  DragRuntime,
  DragState,
  ProjectedRotateRing,
  SceneGizmoDragStartParams,
  WorldGridPlane,
} from './sceneOverlay/sceneOverlayTypes';

interface SceneObjectOverlayProps {
  clips: TimelineClip[];
  tracks: TimelineTrack[];
  selectedClipId: string | null;
  selectClip: (id: string | null, addToSelection?: boolean, setPrimaryOnly?: boolean) => void;
  canvasSize: { width: number; height: number };
  viewport: SceneViewport;
  compositionId?: string | null;
  sceneNavClipId?: string | null;
  previewCameraOverride?: SceneCameraConfig | null;
  editCameraClip?: TimelineClip | null;
  editCameraTransform?: ClipTransform | null;
  showOnlyEditCamera?: boolean;
  overlays: PreviewOverlayFlags;
  worldGridPlane?: WorldGridPlane;
  toolbarPortalTarget?: HTMLElement | null;
  enabled: boolean;
}

const OVERLAY_REFRESH_MS = 125;

function applySceneObjectTransform(clipId: string, transform: ClipTransformPatch): void {
  const store = useTimelineStore.getState();
  const updates = resolveTransformPropertyUpdates(transform);
  const useKeyframePath = updates.some(([property]) =>
    store.hasKeyframes(clipId, property) || store.isRecording(clipId, property),
  );

  if (useKeyframePath) {
    for (const [property, value] of updates) {
      store.setPropertyValue(clipId, property, value);
    }
  } else {
    store.updateClipTransform(clipId, transform);
  }
  renderHostPort.requestRender();
}

function resetSceneObjectTransform(
  clipId: string,
  mode: SceneGizmoMode,
  transform: ClipTransformPatch,
): void {
  startBatch(`Reset scene ${mode}`);
  applySceneObjectTransform(clipId, transform);
  endBatch();
}

export function SceneObjectOverlay({
  clips,
  tracks,
  selectedClipId,
  selectClip,
  canvasSize,
  viewport,
  compositionId,
  sceneNavClipId,
  previewCameraOverride,
  editCameraClip,
  editCameraTransform,
  showOnlyEditCamera = false,
  overlays,
  worldGridPlane = 'xz',
  toolbarPortalTarget,
  enabled,
}: SceneObjectOverlayProps) {
  const overlayOwnerId = useId();
  const layerTransformPreview = useTimelineStore((state) => state.layerTransformPreview);
  // Grid and marks follow an animated camera frame by frame during playback.
  const playbackPosition = useTimelineStore((state) => (state.isPlaying ? state.playheadPosition : null));
  const [mode, setMode] = useState<SceneGizmoMode>('move');
  const setSceneOverlayActive = useEngineStore((state) => state.setSceneOverlayActive);
  const setSceneGizmoMode = useEngineStore((state) => state.setSceneGizmoMode);
  const setSceneGizmoHoveredAxis = useEngineStore((state) => state.setSceneGizmoHoveredAxis);
  const sceneNavOrbitTarget = useEngineStore((state) => state.sceneNavOrbitTarget);
  const setSceneNavOrbitTarget = useEngineStore((state) => state.setSceneNavOrbitTarget);
  const [hoveredAxis, setHoveredAxis] = useState<SceneGizmoAxis | null>(null);
  const [dragState, setDragState] = useState<DragState | null>(null);
  const [orbitContextMenu, setOrbitContextMenu] = useState<SceneObjectOrbitContextMenuState | null>(null);
  const [timelineSnapshotTick, setTimelineSnapshotTick] = useState(0);
  // A navigation gesture moves the camera outside the store; follow its staged pose.
  const cameraNavDraftRevision = useSyncExternalStore(subscribeSceneCameraNavDraft, getSceneCameraNavDraftRevision);
  const endedDragRef = useRef(false);
  const hoveredAxisRef = useRef<SceneGizmoAxis | null>(null);
  const overlayRef = useRef<HTMLDivElement>(null);
  const dragRuntimeRef = useRef<DragRuntime>({
    target: null,
    hasPointerLock: false,
    accumulatedX: 0,
    accumulatedY: 0,
    lastClientX: 0,
    lastClientY: 0,
    rotationRingLastAngle: null,
    rotationRingAccumulatedRadians: 0,
    rotationAngularLastAngle: null,
    rotationAngularAccumulatedRadians: 0,
  });
  const pendingTransformPreviewRef = useRef<{ clipId: string; transform: ClipTransformPatch } | null>(null);
  const lastAppliedTransformPreviewRef = useRef<{ clipId: string; transform: ClipTransformPatch } | null>(null);
  const transformPreviewFrameRef = useRef<number | null>(null);

  const clearOwnedTransformPreview = useCallback(() => {
    useTimelineStore.setState((state) => state.layerTransformPreview?.ownerId === overlayOwnerId
      ? { layerTransformPreview: null }
      : {});
  }, [overlayOwnerId]);

  const flushPendingTransformPreview = useCallback(() => {
    transformPreviewFrameRef.current = null;
    const pending = pendingTransformPreviewRef.current;
    pendingTransformPreviewRef.current = null;
    if (!pending) return;

    lastAppliedTransformPreviewRef.current = pending;
    publishLayerTransformPreview(overlayOwnerId, pending.clipId, pending.transform);
  }, [overlayOwnerId]);

  const flushPendingTransformPreviewNow = useCallback(() => {
    if (transformPreviewFrameRef.current !== null) {
      cancelAnimationFrame(transformPreviewFrameRef.current);
      transformPreviewFrameRef.current = null;
    }
    flushPendingTransformPreview();
  }, [flushPendingTransformPreview]);

  const releasePointerLock = useCallback(() => {
    const { target } = dragRuntimeRef.current;
    if (target && document.pointerLockElement === target) {
      document.exitPointerLock();
    }
    dragRuntimeRef.current.hasPointerLock = false;
    dragRuntimeRef.current.target = null;
  }, []);

  const requestPointerLock = useCallback((target: HTMLElement, fallbackTarget?: HTMLElement) => {
    if (!target.requestPointerLock) return;

    try {
      const result = target.requestPointerLock();
      if (result && typeof (result as Promise<void>).then === 'function') {
        (result as Promise<void>).then(
          () => {
            if (dragRuntimeRef.current.target === target) {
              dragRuntimeRef.current.hasPointerLock = document.pointerLockElement === target;
            }
          },
          () => {
            if (fallbackTarget && fallbackTarget !== target) {
              dragRuntimeRef.current.target = fallbackTarget;
              requestPointerLock(fallbackTarget);
            } else if (dragRuntimeRef.current.target === target) {
              dragRuntimeRef.current.hasPointerLock = false;
            }
          },
        );
      } else {
        requestAnimationFrame(() => {
          if (dragRuntimeRef.current.target === target) {
            dragRuntimeRef.current.hasPointerLock = document.pointerLockElement === target;
          }
        });
      }
    } catch {
      if (fallbackTarget && fallbackTarget !== target) {
        dragRuntimeRef.current.target = fallbackTarget;
        requestPointerLock(fallbackTarget);
      } else {
        dragRuntimeRef.current.hasPointerLock = false;
      }
    }
  }, []);

  const updateHoveredAxis = useCallback((axis: SceneGizmoAxis | null) => {
    if (hoveredAxisRef.current === axis) return;
    hoveredAxisRef.current = axis;
    setHoveredAxis(axis);
    setSceneGizmoHoveredAxis(axis);
    renderHostPort.requestRender();
  }, [setSceneGizmoHoveredAxis]);

  const handleAxisHover = useCallback((axis: SceneGizmoAxis | null) => {
    if (axis === null && dragRuntimeRef.current.target) {
      return;
    }
    updateHoveredAxis(axis);
  }, [updateHoveredAxis]);

  useEffect(() => () => {
    hoveredAxisRef.current = null;
    setSceneGizmoHoveredAxis(null);
    renderHostPort.requestRender();
  }, [setSceneGizmoHoveredAxis]);

  useEffect(() => {
    if (!enabled) return undefined;
    setSceneOverlayActive(overlayOwnerId, true);
    return () => setSceneOverlayActive(overlayOwnerId, false);
  }, [enabled, overlayOwnerId, setSceneOverlayActive]);

  useEffect(() => {
    if (!enabled) return;

    const intervalId = window.setInterval(() => {
      setTimelineSnapshotTick((tick) => (tick + 1) % 1000000);
    }, OVERLAY_REFRESH_MS);
    return () => window.clearInterval(intervalId);
  }, [enabled]);

  useEffect(() => {
    if (!enabled) return;
    setSceneGizmoMode(mode);
    updateHoveredAxis(null);
    renderHostPort.requestRender();
  }, [enabled, mode, setSceneGizmoMode, updateHoveredAxis]);

  const { camera, objects } = useMemo(
    () => {
      void timelineSnapshotTick;
      void playbackPosition;
      void cameraNavDraftRevision;
      const { clipKeyframes, playheadPosition } = useTimelineStore.getState();
      const collected = collectPreviewSceneObjects({
        clips,
        tracks,
        clipKeyframes,
        playheadPosition,
        viewport,
        canvasSize,
        compositionId,
        sceneNavClipId,
        previewCameraOverride,
        layerTransformPreview,
      });
      const editCameraObject = editCameraClip && editCameraTransform
        ? buildCameraPreviewSceneObject(editCameraClip, editCameraTransform, collected.camera, viewport, canvasSize)
        : null;
      let mergedObjects: PreviewSceneObject[];
      if (showOnlyEditCamera) {
        mergedObjects = editCameraObject ? [editCameraObject] : [];
      } else if (editCameraObject) {
        mergedObjects = [
          editCameraObject,
          ...collected.objects.filter((object) => object.clipId !== editCameraObject.clipId),
        ];
      } else {
        mergedObjects = collected.objects;
      }
      return { camera: collected.camera, objects: mergedObjects };
    },
    [
      cameraNavDraftRevision,
      canvasSize,
      clips,
      compositionId,
      editCameraClip,
      editCameraTransform,
      layerTransformPreview,
      playbackPosition,
      previewCameraOverride,
      sceneNavClipId,
      showOnlyEditCamera,
      timelineSnapshotTick,
      tracks,
      viewport,
    ],
  );

  const selectedObject = useMemo(
    () => objects.find((object) => object.clipId === selectedClipId) ?? null,
    [objects, selectedClipId],
  );
  const displayObjects = useMemo(
    () => resolveDisplayObjects(objects, canvasSize),
    [canvasSize, objects],
  );
  const cameraWireframePaths = useMemo<DisplayCameraWireframePath[]>(
    () => buildCameraWireframePaths(objects, camera, canvasSize, selectedClipId, {
      body: overlays.cameras, frustum: overlays.cameraFrustum, direction: overlays.cameraDirection,
    }),
    [camera, canvasSize, objects, overlays, selectedClipId],
  );
  const worldGridPaths = useMemo<DisplayWorldGridPath[]>(
    () => buildWorldGridPaths(camera, canvasSize, worldGridPlane, {
      grid: overlays.floorGrid,
      axes: { x: overlays.axisX, y: overlays.axisY, z: overlays.axisZ },
      uprightAxis: overlays.uprightAxis,
    }),
    [camera, canvasSize, overlays, worldGridPlane],
  );
  const marks = useMemo(
    () => buildSceneOverlayMarks(objects, camera, canvasSize, overlays, clips),
    [camera, canvasSize, clips, objects, overlays],
  );

  const axisHandles = useMemo<SceneAxisScreenHandle[]>(() => {
    if (!selectedObject || !selectedObject.screen.visible) return [];
    return AXES.map((axis) => resolveAxisScreenHandle(
      axis,
      selectedObject.worldPosition,
      camera,
      canvasSize,
      selectedObject.axisBasis[axis],
    ));
  }, [camera, canvasSize, selectedObject]);
  const rotateRings = useMemo<ProjectedRotateRing[]>(() => {
    if (!selectedObject || !selectedObject.screen.visible) return [];
    return axisHandles
      .map((handle) => buildProjectedRotateRing(handle, selectedObject, camera, canvasSize))
      .filter((ring): ring is ProjectedRotateRing => ring !== null);
  }, [axisHandles, camera, canvasSize, selectedObject]);

  const getObjectTransform = useCallback((object: PreviewSceneObject, clip: TimelineClip): ClipTransform => {
    if (object.kind === 'camera' && editCameraClip?.id === object.clipId && editCameraTransform) {
      return cloneTransform(editCameraTransform);
    }
    return cloneTransform(clip.transform);
  }, [editCameraClip?.id, editCameraTransform]);

  const applyObjectTransform = useCallback((clipId: string, transform: ClipTransformPatch) => {
    if (clipId === (editCameraClip?.id ?? sceneNavClipId)) {
      setSceneNavOrbitTarget(null);
    }
    if (dragState?.transient && dragState.clipId === clipId) {
      pendingTransformPreviewRef.current = { clipId, transform };
      if (transformPreviewFrameRef.current === null) {
        transformPreviewFrameRef.current = requestAnimationFrame(flushPendingTransformPreview);
      }
      return;
    }
    applySceneObjectTransform(clipId, transform);
  }, [dragState, editCameraClip?.id, flushPendingTransformPreview, sceneNavClipId, setSceneNavOrbitTarget]);

  const resetObjectTransform = useCallback((
    clipId: string,
    modeToReset: SceneGizmoMode,
    transform: ClipTransformPatch,
  ) => {
    if (clipId === (editCameraClip?.id ?? sceneNavClipId)) {
      setSceneNavOrbitTarget(null);
    }
    resetSceneObjectTransform(clipId, modeToReset, transform);
  }, [editCameraClip?.id, sceneNavClipId, setSceneNavOrbitTarget]);

  const handleBadgeSelect = useCallback((event: ReactPointerEvent<HTMLButtonElement>, object: PreviewSceneObject) => {
    if (event.button !== 0) return;
    event.preventDefault();
    event.stopPropagation();
    selectClip(object.clipId);
  }, [selectClip]);
  const closeOrbitContextMenu = useCallback(() => setOrbitContextMenu(null), []);
  const handleObjectContextMenu = useCallback((
    event: ReactMouseEvent<HTMLButtonElement>,
    object: PreviewSceneObject,
  ) => {
    event.preventDefault();
    event.stopPropagation();
    setOrbitContextMenu({
      x: event.clientX,
      y: event.clientY,
      clipId: object.clipId,
      name: object.name,
    });
  }, []);
  const handleSetOrbitTarget = useCallback((clipId: string) => {
    const object = objects.find((candidate) => candidate.clipId === clipId);
    if (!object) {
      closeOrbitContextMenu();
      return;
    }
    setSceneNavOrbitTarget({
      clipId,
      pivot: { ...object.worldPosition },
    });
    closeOrbitContextMenu();
  }, [closeOrbitContextMenu, objects, setSceneNavOrbitTarget]);

  useEffect(() => {
    if (!sceneNavOrbitTarget) return;
    const object = objects.find((candidate) => candidate.clipId === sceneNavOrbitTarget.clipId);
    if (!object) return;
    const pivot = object.worldPosition;
    if (
      Math.abs(pivot.x - sceneNavOrbitTarget.pivot.x) < 1e-6 &&
      Math.abs(pivot.y - sceneNavOrbitTarget.pivot.y) < 1e-6 &&
      Math.abs(pivot.z - sceneNavOrbitTarget.pivot.z) < 1e-6
    ) return;
    setSceneNavOrbitTarget({ clipId: object.clipId, pivot: { ...pivot } });
  }, [objects, sceneNavOrbitTarget, setSceneNavOrbitTarget]);

  const endDrag = useCallback(() => {
    if (!dragState || endedDragRef.current) return;
    endedDragRef.current = true;
    releasePointerLock();
    if (dragState.transient) {
      flushPendingTransformPreviewNow();
      const finalPreview = lastAppliedTransformPreviewRef.current;
      if (finalPreview?.clipId === dragState.clipId) {
        startBatch(`Scene ${dragState.mode}`);
        applySceneObjectTransform(finalPreview.clipId, finalPreview.transform);
        endBatch();
      }
      clearOwnedTransformPreview();
      pendingTransformPreviewRef.current = null;
      lastAppliedTransformPreviewRef.current = null;
    } else {
      endBatch();
    }
    setDragState(null);
    updateHoveredAxis(null);
  }, [clearOwnedTransformPreview, dragState, flushPendingTransformPreviewNow, releasePointerLock, updateHoveredAxis]);

  useEffect(() => {
    if (enabled && selectedObject?.screen.visible) return;
    updateHoveredAxis(null);
  }, [enabled, selectedObject?.clipId, selectedObject?.screen.visible, updateHoveredAxis]);

  useEffect(() => {
    if (!dragState) return;

    const handlePointerLockChange = () => {
      const { target } = dragRuntimeRef.current;
      dragRuntimeRef.current.hasPointerLock = target !== null && document.pointerLockElement === target;
    };

    const handleMouseMove = (event: MouseEvent) => {
      event.preventDefault();
      const runtime = dragRuntimeRef.current;
      const pointerLockActive = runtime.target !== null && document.pointerLockElement === runtime.target
        && !isTouchBridgedMouseEvent(event);
      runtime.hasPointerLock = pointerLockActive;

      let deltaX: number;
      let deltaY: number;
      if (pointerLockActive) {
        deltaX = event.movementX;
        deltaY = event.movementY;
      } else {
        deltaX = event.clientX - runtime.lastClientX;
        deltaY = event.clientY - runtime.lastClientY;
        runtime.lastClientX = event.clientX;
        runtime.lastClientY = event.clientY;
      }

      const speedMultiplier = getDragSpeedMultiplier(event);
      runtime.accumulatedX += deltaX * speedMultiplier;
      runtime.accumulatedY += deltaY * speedMultiplier;

      const screenDistance =
        runtime.accumulatedX * dragState.direction.x +
        runtime.accumulatedY * dragState.direction.y;
      applyDragTransform(dragState, screenDistance, {
        x: runtime.accumulatedX,
        y: runtime.accumulatedY,
      }, runtime, applyObjectTransform);
    };

    const handleMouseUp = (event: MouseEvent) => {
      event.preventDefault();
      endDrag();
    };

    document.addEventListener('pointerlockchange', handlePointerLockChange);
    document.addEventListener('pointerlockerror', handlePointerLockChange);
    window.addEventListener('mousemove', handleMouseMove);
    window.addEventListener('mouseup', handleMouseUp);
    return () => {
      document.removeEventListener('pointerlockchange', handlePointerLockChange);
      document.removeEventListener('pointerlockerror', handlePointerLockChange);
      window.removeEventListener('mousemove', handleMouseMove);
      window.removeEventListener('mouseup', handleMouseUp);
      releasePointerLock();
    };
  }, [applyObjectTransform, dragState, endDrag, releasePointerLock]);

  useSceneOverlayKeybindings({
    enabled: enabled && overlays.gizmo,
    selectedObject,
    onModeChange: setMode,
  });

  const startGizmoDrag = useCallback((params: SceneGizmoDragStartParams) => {
    const clip = clips.find((candidate) => candidate.id === params.object.clipId);
    if (!clip) return;

    const transient = params.object.kind !== 'camera';
    const lockTarget = overlayRef.current ?? document.body;
    const overlayRect = overlayRef.current?.getBoundingClientRect();
    const fallbackTarget = params.currentTarget instanceof HTMLElement ? params.currentTarget : undefined;
    const axisPlaneDrag = mode === 'move' && params.axis !== 'all' && overlayRect
      ? createAxisPlaneDrag({
          client: { x: params.clientX, y: params.clientY },
          camera,
          canvasRect: {
            left: overlayRect.left,
            top: overlayRect.top,
            width: overlayRect.width,
            height: overlayRect.height,
          },
          worldPosition: params.object.worldPosition,
          axisVector: params.axisVector,
        })
      : undefined;
    endedDragRef.current = false;
    pendingTransformPreviewRef.current = null;
    lastAppliedTransformPreviewRef.current = null;
    clearOwnedTransformPreview();
    dragRuntimeRef.current = {
      target: lockTarget,
      hasPointerLock: false,
      accumulatedX: 0,
      accumulatedY: 0,
      lastClientX: params.clientX,
      lastClientY: params.clientY,
      rotationRingLastAngle: params.rotationStartRingAngle ?? null,
      rotationRingAccumulatedRadians: 0,
      rotationAngularLastAngle: null,
      rotationAngularAccumulatedRadians: 0,
    };
    // A finger has no pointer lock (and a locked pointer reports no movement for bridged touch).
    if (!params.fromTouch) requestPointerLock(lockTarget, fallbackTarget);
    if (!transient) {
      startBatch(`Scene ${mode}`);
    }
    updateHoveredAxis(params.axis === 'all' ? null : params.axis);
    setDragState({
      clipId: params.object.clipId,
      mode,
      axis: params.axis,
      kind: params.object.kind,
      transformSpace: params.object.transformSpace,
      startTransform: getObjectTransform(params.object, clip),
      transient,
      direction: params.direction,
      axisVector: params.axisVector,
      pixelsPerUnit: params.pixelsPerUnit,
      freePixelsPerUnit: params.freePixelsPerUnit,
      ...(axisPlaneDrag ? { axisPlaneDrag } : {}),
      ...(params.rotationRingClientRect && params.rotationRingPoints && params.rotationStartRingAngle !== undefined
        ? {
            rotationRingClientRect: params.rotationRingClientRect,
            rotationRingPoints: params.rotationRingPoints,
            rotationStartRingAngle: params.rotationStartRingAngle,
          }
        : {}),
      ...(overlayRect
        ? {
            rotationCenterClient: {
              x: overlayRect.left + params.object.screen.x,
              y: overlayRect.top + params.object.screen.y,
            },
            rotationStartPointerClient: {
              x: params.clientX,
              y: params.clientY,
            },
          }
        : {}),
      viewport,
    });
  }, [camera, clearOwnedTransformPreview, clips, getObjectTransform, mode, requestPointerLock, updateHoveredAxis, viewport]);

  useEffect(() => () => {
    if (transformPreviewFrameRef.current !== null) {
      cancelAnimationFrame(transformPreviewFrameRef.current);
    }
    clearOwnedTransformPreview();
  }, [clearOwnedTransformPreview]);

  const {
    handleAxisMouseDown,
    handleAxisDoubleClick,
    handleRotateRingMouseMove,
    handleRotateRingMouseDown,
    handleRotateRingDoubleClick,
    handleCenterPointerDown,
    handleCenterDoubleClick,
  } = useSceneOverlayGizmoHandlers({
    clips,
    selectedClipId,
    selectedObject,
    mode,
    axisHandles,
    rotateRings,
    selectClip,
    getObjectTransform,
    resetObjectTransform,
    startGizmoDrag,
    updateHoveredAxis,
  });

  if (!enabled || canvasSize.width <= 0 || canvasSize.height <= 0) {
    return null;
  }

  if (objects.length === 0 && worldGridPaths.length === 0 && marks.length === 0) {
    return null;
  }

  const gizmoObject = overlays.gizmo && selectedObject?.screen.visible ? selectedObject : null;
  const toolbar = gizmoObject ? (
    <SceneGizmoToolbar mode={mode} onModeChange={setMode} />
  ) : null;

  return (
    <div
      ref={overlayRef}
      className="preview-scene-object-overlay"
      style={{ width: canvasSize.width, height: canvasSize.height }}
    >
      <SceneWorldGridSvg canvasSize={canvasSize} paths={worldGridPaths} />
      <SceneCameraWireframeSvg canvasSize={canvasSize} paths={cameraWireframePaths} />
      <SceneOverlayMarks canvasSize={canvasSize} marks={marks} />
      {gizmoObject && (
        <>
          {mode === 'rotate' ? (
            <SceneRotateGizmo
              selectedObject={gizmoObject}
              rotateRings={rotateRings}
              hoveredAxis={hoveredAxis}
              onMouseMove={handleRotateRingMouseMove}
              onMouseDown={handleRotateRingMouseDown}
              onDoubleClick={handleRotateRingDoubleClick}
              onMouseLeave={() => handleAxisHover(null)}
            />
          ) : (
            <SceneAxisGizmoLayers
              mode={mode}
              axisHandles={axisHandles}
              hoveredAxis={hoveredAxis}
              onAxisHover={handleAxisHover}
              onAxisMouseDown={handleAxisMouseDown}
              onAxisDoubleClick={handleAxisDoubleClick}
            />
          )}
        </>
      )}

      <SceneObjectHandles
        objects={displayObjects}
        selectedClipId={selectedClipId}
        orbitTargetClipId={overlays.orbitTarget ? sceneNavOrbitTarget?.clipId ?? null : null}
        gizmoVisible={overlays.gizmo}
        isBadgeVisible={(object) => isSceneObjectBadgeVisible(object, overlays)}
        mode={mode}
        onPointerDown={overlays.gizmo ? handleCenterPointerDown : handleBadgeSelect}
        onDoubleClick={overlays.gizmo ? handleCenterDoubleClick : undefined}
        onContextMenu={handleObjectContextMenu}
      />
      {toolbarPortalTarget && toolbar ? createPortal(toolbar, toolbarPortalTarget) : null}
      {orbitContextMenu ? createPortal(
        <SceneObjectOrbitContextMenu
          menu={orbitContextMenu}
          onClose={closeOrbitContextMenu}
          onOrbit={handleSetOrbitTarget}
        />,
        document.body,
      ) : null}
    </div>
  );
}
