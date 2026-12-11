import { bindEditorGestureCallback } from '../../services/project/repository/transaction/editorGestureOwnership';
// Preview canvas component with After Effects-style editing overlay
import './Preview.css';
import './PreviewEditMode.css';
import {
  useRef,
  useState,
  useCallback,
  useEffect,
  useMemo,
  type PointerEvent as ReactPointerEvent,
} from 'react';
import { useShallow } from 'zustand/react/shallow';
import { useEngine } from '../../hooks/useEngine';
import {
  selectActiveGaussianSplatLoadProgress,
  selectSceneNavClipId,
  resolveSceneNavTouchControlsVisible,
  selectSceneNavFpsMode,
  selectSceneNavFpsMoveSpeed,
  selectSceneNavNoKeyframes,
  useEngineStore,
} from '../../stores/engineStore';
import { useTimelineStore } from '../../stores/timeline';
import { useDockStore } from '../../stores/dockStore';
import { useSettingsStore } from '../../stores/settingsStore';
import { hasVisibleSceneOverlay } from '../../services/previewOverlayCatalog';
import { PreviewOverlayMenu, type PreviewOverlayMenuAnchor } from './overlayMenu/PreviewOverlayMenu';
import { usePreviewOverlayVisibility, useSceneOverlayDuringPlayback } from './overlayMenu/usePreviewOverlayVisibility';
import { usePreviewSceneNavHistory } from './usePreviewSceneNavHistory';
import { PreviewControls } from './PreviewControls';
import { PreviewTransport } from './PreviewTransport';
import { PreviewTransportPortalContext } from './PreviewTransportPortalContext';
import { PreviewCanvasMount } from './PreviewCanvasMount';
import { useEditModeOverlay } from './useEditModeOverlay';
import { useLayerDrag } from './useLayerDrag';
import { useSAM2Store } from '../../stores/sam2Store';
import type { PreviewPanelData, PreviewPanelSource } from '../../types/dock';
import {
  getFirstEditablePreviewPanelId,
  getPreviewPanelIdFromElement,
  isPreviewCanvasInteractionTarget,
} from './previewPanelDom';
import { usePreviewDropdownState } from './usePreviewDropdownState';
import { usePreviewEditCameraController } from './usePreviewEditCameraController';
import { useActiveCameraClipAtPlayhead, usePreviewModeState } from './usePreviewModeState';
import { usePreviewPanelInputBindings } from './usePreviewPanelInputBindings';
import { usePreviewMouseRouting } from './usePreviewMouseRouting';
import { usePreviewPlaybackDisplay } from './usePreviewPlaybackDisplay';
import { usePreviewRenderTargetRegistration } from './usePreviewRenderTargetRegistration';
import { usePreviewSceneNavigation } from './usePreviewSceneNavigation';
import { usePreviewSourceConfig } from './usePreviewSourceConfig';
import { usePreviewViewGeometry } from './usePreviewViewGeometry';
import { PREVIEW_RULER_SIZE } from './PreviewRulers';
import { usePreviewCanvasToolPointer } from './usePreviewCanvasToolPointer';
import { usePreviewGuideSnapPoints } from './usePreviewGuideSnapPoints';
import { usePreviewCanvasZoom } from './usePreviewCanvasZoom';
import { usePreviewViewport } from './usePreviewViewport';
import { usePreviewWheelHandler } from './usePreviewWheelHandler';
import { usePreviewInitialEditCameraView } from './usePreviewInitialEditCameraView';
import { usePreviewEffectOrbit } from './usePreviewEffectOrbit';
import { useTouchMouseBridge } from './useTouchMouseBridge';
import { usePreviewHostInitialEdit } from './usePreviewHostInitialEdit';
import { isSceneGizmoTouchDragTarget } from './sceneOverlay/sceneGizmoTouch';
import { PreviewFpsTouchControls } from './PreviewFpsTouchControls';
import { isMobileLayoutId } from '../dock/mobileLayoutOrientation';
import { createPreviewEditorCameraClip } from './usePreviewEditCameraConfig';
import {
  createMotionPathProjectionContext,
  findMotionPathLayer,
  isMotionPathTextEntryActive,
} from './motionPathGeometry';
import { useMotionPathEditing } from './useMotionPathEditing';
import { useMotionNullViewportEditing } from './useMotionNullViewportEditing';
import { fitPreviewDockSplitToAspect } from './previewDockSplitFit';
import {
  readStoredMotionPathOnionFrameDistance,
  readStoredMotionPathOnionSkinVisible,
} from '../../stores/timeline/viewPreferences';
import type { SceneCameraConfig } from '../../engine/scene/types';
import type { Layer } from '../../types/layers';
import { t } from '../../i18n';
const SCENE_OBJECT_INTERACTION_SELECTOR = [
  '.preview-scene-object-handle',
  '.preview-scene-gizmo-axis',
  '.preview-scene-gizmo-rotate',
  '.preview-scene-gizmo-toolbar',
  '.preview-fps-touch-controls',
].join(',');

function isSceneObjectInteractionTarget(target: EventTarget | null): boolean {
  return target instanceof Element && Boolean(target.closest(SCENE_OBJECT_INTERACTION_SELECTOR));
}
const findNoHandle = () => null;
interface PreviewProps {
  panelId: string;
  source: PreviewPanelSource;
  showTransparencyGrid: boolean; // per-tab transparency toggle
  showRulers?: boolean; // per-tab pixel rulers
  showTransport?: boolean;
  initialEdit?: Pick<PreviewPanelData, 'initialEditMode' | 'initialEditCameraView'>;
}

export function Preview({ panelId, source, showTransparencyGrid, showRulers = false, showTransport = false, initialEdit: panelInitialEdit }: PreviewProps) {
  const { isEngineReady } = useEngine();
  // NOTE: these are store actions (stable references) — safe to destructure once.
  const { addKeyframe, hasKeyframes, isRecording } = useTimelineStore.getState();
  const engineInitFailed = useEngineStore((s) => s.engineInitFailed);
  const engineInitError = useEngineStore((s) => s.engineInitError);
  const sceneNavClipId = useEngineStore(selectSceneNavClipId);
  const sceneNavFpsMode = useEngineStore(selectSceneNavFpsMode);
  const sceneNavFpsMoveSpeed = useEngineStore(selectSceneNavFpsMoveSpeed);
  const sceneNavNoKeyframes = useEngineStore(selectSceneNavNoKeyframes);
  const sceneNavTouchControlsOverride = useEngineStore((s) => s.sceneNavTouchControlsOverride);
  const activateStatsPanel = useDockStore((s) => s.activatePanelType);
  const activeDockLayoutId = useDockStore((s) => s.activeSavedLayoutId);
  const activeSplatLoadProgress = useEngineStore(selectActiveGaussianSplatLoadProgress);
  const setSceneNavFpsMoveSpeed = useEngineStore((s) => s.setSceneNavFpsMoveSpeed);
  const sceneNavTouchControlsVisible = resolveSceneNavTouchControlsVisible(
    sceneNavTouchControlsOverride,
    isMobileLayoutId(activeDockLayoutId),
  );
  const {
    clips,
    clipKeyframes,
    selectedClipIds,
    primarySelectedClipId,
    selectClip,
    updateClipTransform,
    updateTextProperties,
    updateTextBoundsVertex,
    updateTextBoundsVertices,
    setPropertyValue,
    getInterpolatedTextBounds,
    getInterpolatedTransform,
    maskEditMode,
    maskPanelActive,
    layers,
    selectedLayerId,
    selectLayer,
    updateLayer,
    tracks,
    isPlaying,
    playheadPosition,
    playbackWarmup,
    isExporting,
    exportPreviewFrame,
  } = useTimelineStore(useShallow(s => ({
    clips: s.clips,
    clipKeyframes: s.clipKeyframes,
    selectedClipIds: s.selectedClipIds,
    primarySelectedClipId: s.primarySelectedClipId,
    selectClip: s.selectClip,
    updateClipTransform: s.updateClipTransform,
    updateTextProperties: s.updateTextProperties,
    updateTextBoundsVertex: s.updateTextBoundsVertex,
    updateTextBoundsVertices: s.updateTextBoundsVertices,
    setPropertyValue: s.setPropertyValue,
    getInterpolatedTextBounds: s.getInterpolatedTextBounds,
    getInterpolatedTransform: s.getInterpolatedTransform,
    maskEditMode: s.maskEditMode,
    maskPanelActive: s.maskPanelActive,
    layers: s.layers,
    selectedLayerId: s.selectedLayerId,
    selectLayer: s.selectLayer,
    updateLayer: s.updateLayer,
    tracks: s.tracks,
    isPlaying: s.isPlaying,
    playheadPosition: s.playheadPosition,
    playbackWarmup: s.playbackWarmup,
    isExporting: s.isExporting,
    exportPreviewFrame: s.exportPreviewFrame,
  })));
  const {
    activeCompositionId,
    activeCompositionVideoTracks,
    closeSourceMonitor,
    compositions,
    displayedCompId,
    displayedCompIsStill,
    effectiveResolution,
    isEditableSource,
    setPanelSource,
    sourceLabel,
    sourceMonitorActive,
    sourceMonitorFile,
    sourceMonitorPlaybackRequestId,
    stableRenderSource,
    toggleTransparency,
    toggleRulers,
  } = usePreviewSourceConfig({
    panelId,
    source,
    showTransparencyGrid,
    showRulers,
    tracks,
  });
  const { previewQuality, setPreviewQuality } = useSettingsStore(useShallow(s => ({
    previewQuality: s.previewQuality,
    setPreviewQuality: s.setPreviewQuality,
  })));
  const sam2Active = useSAM2Store((s) => s.isActive);

  const selectedClipId = primarySelectedClipId && selectedClipIds.has(primarySelectedClipId)
    ? primarySelectedClipId
    : selectedClipIds.size > 0 ? [...selectedClipIds][0] : null;

  const containerRef = useRef<HTMLDivElement>(null);
  const initialEdit = usePreviewHostInitialEdit(containerRef, panelInitialEdit);
  const canvasWrapperRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const exportPreviewCanvasRef = useRef<HTMLCanvasElement>(null);
  const overlayRef = useRef<HTMLCanvasElement>(null);
  const [canvasSize, setCanvasSize] = useState({ width: 1920, height: 1080 });
  const [containerSize, setContainerSize] = useState({ width: 0, height: 0 });
  const [, setCompReady] = useState(false);
  const [previewCameraOverride, setPreviewCameraOverride] = useState<SceneCameraConfig | null>(null);

  const {
    dropdownRef,
    dropdownStyle,
    qualityDropdownRef,
    qualityOpen,
    selectorOpen,
    setQualityOpen,
    setSelectorOpen,
  } = usePreviewDropdownState();

  const [sceneGizmoToolbarTarget, setSceneGizmoToolbarTarget] = useState<HTMLDivElement | null>(null);

  const [editMode, setEditMode] = useState(initialEdit?.initialEditMode ?? false);
  useEffect(() => { if (initialEdit?.initialEditMode) setEditMode(true); }, [initialEdit?.initialEditMode]);
  // #206: while editing a text clip inside the layer-edit mode, this toggles
  // between layer transform (move/scale handles) and text typing. Double-click
  // enters typing; Escape returns to transform.
  const [textTyping, setTextTyping] = useState(false);
  const [sceneObjectOverlayEnabled, setSceneObjectOverlayEnabled] = useState(true);
  const [playbackControlsVisible, setPlaybackControlsVisible] = useState(true);
  const [sourceControlsTarget, setSourceControlsTarget] = useState<HTMLDivElement | null>(null);
  const [overlayMenuAnchor, setOverlayMenuAnchor] = useState<PreviewOverlayMenuAnchor | null>(null);
  const closeOverlayMenu = useCallback(() => setOverlayMenuAnchor(null), []);
  const sceneOverlayDuringPlayback = useSceneOverlayDuringPlayback();
  const [viewZoom, setViewZoom] = useState(1);
  const [viewPan, setViewPan] = useState({ x: 0, y: 0 });
  const [isPanning, setIsPanning] = useState(false);
  const [isGaussianOrbiting, setIsGaussianOrbiting] = useState(false);
  const [isGaussianPanning, setIsGaussianPanning] = useState(false);
  const [isGaussianFpsLooking, setIsGaussianFpsLooking] = useState(false);
  const activeCameraClipAtPlayhead = useActiveCameraClipAtPlayhead(clips, tracks, playheadPosition);
  const editCameraModeActive = Boolean(
    isEditableSource && editMode && !maskPanelActive
    && ((initialEdit?.initialEditMode && initialEdit.initialEditCameraView !== undefined) || activeCameraClipAtPlayhead),
  );
  const usesPanelSizedEditViewport = !maskPanelActive
    && (editCameraModeActive || previewCameraOverride !== null);
  const renderResolution = usesPanelSizedEditViewport && containerSize.width > 0 && containerSize.height > 0
    ? containerSize
    : effectiveResolution;
  const panStart = useRef({ x: 0, y: 0, panX: 0, panY: 0 });
  const gaussianOrbitStart = useRef({
    clipId: null as string | null,
    x: 0,
    y: 0,
    pitch: 0,
    yaw: 0,
    roll: 0,
    startPosX: 0,
    startPosY: 0,
    startPosZ: 0,
    pivotX: 0,
    pivotY: 0,
    pivotZ: 0,
    radius: 0,
    localOffsetX: 0,
    localOffsetY: 0,
    localOffsetZ: 0,
  });
  const gaussianPanStart = useRef({
    clipId: null as string | null,
    x: 0,
    y: 0,
    panX: 0,
    panY: 0,
    panZ: 0,
  });
  const gaussianFpsLookStart = useRef({
    clipId: null as string | null,
    x: 0,
    y: 0,
  });
  const gaussianWheelBatchTimerRef = useRef<number | null>(null);
  const gaussianKeyboardMoveCodesRef = useRef<Set<'KeyW' | 'KeyA' | 'KeyS' | 'KeyD' | 'KeyQ' | 'KeyE'>>(new Set());
  const gaussianKeyboardFrameRef = useRef<number | null>(null);
  const gaussianKeyboardLastTimeRef = useRef<number | null>(null);
  const gaussianKeyboardBatchActiveRef = useRef(false);
  const editCameraClip = useMemo(() => createPreviewEditorCameraClip(panelId), [panelId]);

  const getSceneNavPointerLockTarget = useCallback(() => {
    return canvasWrapperRef.current ?? containerRef.current;
  }, []);

  const isCanvasInteractionTarget = useCallback((target: EventTarget | null) => {
    return isPreviewCanvasInteractionTarget(
      target,
      canvasRef.current,
      canvasWrapperRef.current,
      overlayRef.current,
    );
  }, []);

  const isPreviewShortcutTarget = useCallback(() => {
    if (typeof document === 'undefined') return true;
    const activeElement = document.activeElement;
    const focusedPanelId = activeElement instanceof Element
      ? getPreviewPanelIdFromElement(activeElement)
      : null;
    if (focusedPanelId) {
      return focusedPanelId === panelId;
    }
    return getFirstEditablePreviewPanelId() === panelId;
  }, [panelId]);

  const { startSceneNavHistoryBatch, endSceneNavHistoryBatch, bindSceneNavGestureCallback } = usePreviewSceneNavHistory(editCameraModeActive);

  const endGaussianWheelBatch = useCallback(() => {
    if (gaussianWheelBatchTimerRef.current === null) return;
    window.clearTimeout(gaussianWheelBatchTimerRef.current);
    gaussianWheelBatchTimerRef.current = null;
    endSceneNavHistoryBatch('Camera position');
  }, [endSceneNavHistoryBatch]);

  const scheduleGaussianWheelBatchEnd = useCallback(() => {
    if (gaussianWheelBatchTimerRef.current === null) {
      startSceneNavHistoryBatch('Camera position');
    } else {
      window.clearTimeout(gaussianWheelBatchTimerRef.current);
    }
    gaussianWheelBatchTimerRef.current = window.setTimeout(bindEditorGestureCallback(() => {
      gaussianWheelBatchTimerRef.current = null;
      endSceneNavHistoryBatch('Camera position');
    }), 180);
  }, [endSceneNavHistoryBatch, startSceneNavHistoryBatch]);

  const finishGaussianKeyboardBatch = useCallback(() => {
    if (!gaussianKeyboardBatchActiveRef.current) return;
    gaussianKeyboardBatchActiveRef.current = false;
    endSceneNavHistoryBatch('Scene move');
  }, [endSceneNavHistoryBatch]);

  const stopGaussianKeyboardLoop = useCallback(() => {
    if (gaussianKeyboardFrameRef.current !== null) {
      window.cancelAnimationFrame(gaussianKeyboardFrameRef.current);
      gaussianKeyboardFrameRef.current = null;
    }
    gaussianKeyboardLastTimeRef.current = null;
  }, []);

  const stopGaussianKeyboardMovement = useCallback(() => {
    gaussianKeyboardMoveCodesRef.current.clear();
    stopGaussianKeyboardLoop();
    finishGaussianKeyboardBatch();
  }, [finishGaussianKeyboardBatch, stopGaussianKeyboardLoop]);

  const stopGaussianFpsLook = useCallback((exitPointerLock = true) => {
    const activeClipId = gaussianFpsLookStart.current.clipId;
    gaussianFpsLookStart.current.clipId = null;
    gaussianFpsLookStart.current.x = 0;
    gaussianFpsLookStart.current.y = 0;
    setIsGaussianFpsLooking(false);

    if (exitPointerLock) {
      const pointerLockTarget = getSceneNavPointerLockTarget();
      if (pointerLockTarget && document.pointerLockElement === pointerLockTarget) {
        document.exitPointerLock();
      }
    }

    if (activeClipId) {
      endSceneNavHistoryBatch('Scene look');
    }
  }, [endSceneNavHistoryBatch, getSceneNavPointerLockTarget]);

  const {
    activeEditCameraOrthoFrame,
    applyNavigationCameraValues,
    editCameraClipIdRef,
    editCameraOrthoFrame,
    editCameraOrthoHint,
    editCameraOrthoMode,
    editCameraOrthoPanStart,
    editCameraOrthoViewActive,
    editCameraSettingsRef,
    getFreshSceneNavTransform,
    getSceneNavSolveSettings,
    isEditCameraOrthoPanning,
    sceneObjectWorldGridPlane,
    setEditCameraOrthoFrame,
    setEditCameraView,
    setIsEditCameraOrthoPanning,
  } = usePreviewEditCameraController({
    addKeyframe,
    displayedCompId,
    editCameraClip,
    editCameraModeActive,
    effectiveResolution: renderResolution,
    hasKeyframes,
    isRecording,
    previewCameraOverride,
    sceneNavNoKeyframes,
    setPreviewCameraOverride,
    updateClipTransform,
  });

  usePreviewInitialEditCameraView(initialEdit, editCameraModeActive, setEditCameraView);

  const {
    activeSharedSceneOverlayContent,
    canvasClickSceneNavCamera,
    freeCanvasNavigationMode,
    layerTransformMode,
    maskNavigationMode,
    navigationSceneNavClip,
    sceneNavEnabled,
    sceneObjectOverlaySelectedClipId,
    selectedClip,
    selectedTextBounds,
    selectedTextLayer,
    showSceneObjectOverlay,
    textClipEditMode,
    textPreviewEditorEnabled,
    textTypingActive,
  } = usePreviewModeState({
    activeCameraClipAtPlayhead,
    clips,
    editCameraClip,
    editCameraModeActive,
    editCameraOrthoFrame,
    editCameraOrthoMode,
    editCameraOrthoViewActive,
    editMode,
    getInterpolatedTextBounds,
    isEditableSource,
    isPlaying,
    layers,
    maskPanelActive,
    playheadPosition,
    preserveEditModeWithoutSource: initialEdit?.initialEditMode === true,
    sceneNavClipId,
    sceneObjectOverlayEnabled,
    sceneOverlayDuringPlayback,
    selectedClipId,
    selectedLayerId,
    selectLayer,
    setEditMode,
    setTextTyping,
    sourceMonitorActive,
    textTyping,
    tracks,
  });
  const {
    mode: overlayMode, needsOwnPicture, overlays, rulersNotice, rulersVisible, toggleVisibleRulers, toggleVisibleTransparency, transparencyVisible,
  } = usePreviewOverlayVisibility({
    enabled: sceneObjectOverlayEnabled,
    input: { editCameraModeActive, editMode, isPlaying, maskPanelActive: isEditableSource && maskPanelActive, sceneNavEnabled, textClipEditMode },
    rulersBlockedBy: sourceMonitorActive ? 'source' : usesPanelSizedEditViewport ? 'camera' : null,
    showRulers, showsSharedPicture: isEditableSource && !usesPanelSizedEditViewport, showTransparencyGrid, toggleRulers, toggleTransparency,
  });
  // Only a selected 3D object has a gizmo; without one the shared picture is already clean.
  const ownGizmoFreePicture = needsOwnPicture && activeSharedSceneOverlayContent && selectedClipId !== null;
  const viewportOverride = useMemo(() => usesPanelSizedEditViewport && containerSize.width > 0 && containerSize.height > 0
    ? {
        width: containerSize.width,
        height: containerSize.height,
        cameraOverride: previewCameraOverride,
        sceneGizmoVisible: overlays.gizmo,
      }
    : ownGizmoFreePicture
      ? { width: effectiveResolution.width, height: effectiveResolution.height, cameraOverride: null, sceneGizmoVisible: false }
      : null, [containerSize.height, containerSize.width, effectiveResolution.height, effectiveResolution.width, overlays.gizmo,
    ownGizmoFreePicture, previewCameraOverride, usesPanelSizedEditViewport]);

  usePreviewRenderTargetRegistration({
    canvasRef,
    isEngineReady,
    panelId,
    setCompReady,
    showTransparencyGrid: transparencyVisible,
    stableRenderSource,
    viewportOverride,
  });

  const viewNavigationEnabled = freeCanvasNavigationMode || (
    !sourceMonitorActive
    && !sceneNavEnabled
    && !editCameraOrthoViewActive
  );
  useEffect(() => {
    if (!viewNavigationEnabled || freeCanvasNavigationMode || viewZoom >= 1) return;
    setViewZoom(1);
    setViewPan({ x: 0, y: 0 });
  }, [freeCanvasNavigationMode, viewNavigationEnabled, viewZoom]);

  const {
    orbitActive: effectOrbitActive,
    beginOrbitDrag: beginEffectOrbitDrag,
    handleWheel: handleEffectOrbitWheel,
    cursor: effectOrbitCursor,
  } = usePreviewEffectOrbit({
    selectedClipId,
    editMode,
    canvasRef,
    canvasSize,
  });

  const previewTouchNavigationEnabled = (
    sceneNavEnabled && !(sceneNavFpsMode && sceneNavTouchControlsVisible)
  ) || effectOrbitActive;
  const previewTouchOrbitBridge = useTouchMouseBridge<HTMLDivElement>({
    emitClick: false,
    shouldStart: event => (
      isCanvasInteractionTarget(event.target)
      && (
        isSceneGizmoTouchDragTarget(event.target)
        || (previewTouchNavigationEnabled && !isSceneObjectInteractionTarget(event.target))
      )
    ),
  });

  const releasePreviewControlFocus = useCallback((event: ReactPointerEvent<HTMLDivElement>) => {
    if (!(event.target instanceof Element)) return;
    const control = event.target.closest('button, select');
    if (!(control instanceof HTMLElement)) return;

    window.setTimeout(() => {
      if (document.activeElement === control) control.blur();
    }, 0);
  }, []);

  const {
    handleSceneNavBlur,
    handleSceneNavKeyDown,
    handleSceneNavKeyUp,
    handleSceneNavPointerEnter,
    handleSceneNavPointerLeave,
  } = usePreviewSceneNavigation({
    applyNavigationCameraValues,
    bindSceneNavGestureCallback,
    containerRef,
    editCameraModeActive,
    effectiveResolution: renderResolution,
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
  });

  const {
    exportPreviewDisplaySize,
    playbackWaiterVideoCount,
    showPlaybackWaiter,
  } = usePreviewPlaybackDisplay({
    canvasSize,
    containerSize,
    exportPreviewFrame,
    isEngineReady,
    playbackWarmup,
    sourceMonitorActive,
  });

  usePreviewViewport({
    containerRef: canvasWrapperRef,
    effectiveResolution,
    exportPreviewCanvasRef,
    exportPreviewFrame,
    fillContainer: usesPanelSizedEditViewport,
    isExporting,
    setCanvasSize,
    setContainerSize,
  });

  const handleWheel = usePreviewWheelHandler({
    activeEditCameraOrthoFrame,
    applyNavigationCameraValues,
    canvasRef,
    canvasSize,
    containerRef,
    containerSize,
    editCameraClipIdRef,
    editCameraModeActive,
    editCameraOrthoMode,
    editCameraOrthoViewActive,
    editCameraSettingsRef,
    effectiveResolution: renderResolution,
    effectOrbitActive,
    viewNavigationEnabled,
    gaussianFpsLookStart,
    gaussianKeyboardMoveCodesRef,
    getFreshSceneNavTransform,
    handleEffectOrbitWheel,
    isCanvasInteractionTarget,
    minimumViewZoom: freeCanvasNavigationMode ? 0.1 : 1,
    navigationSceneNavClip,
    sceneNavEnabled,
    scheduleGaussianWheelBatchEnd,
    setEditCameraOrthoFrame,
    setSceneNavFpsMoveSpeed,
    setViewPan,
    setViewZoom,
    viewPan,
    viewZoom,
  });

  const { canvasInContainer, viewTransform } = usePreviewViewGeometry({
    canvasSize,
    containerSize,
    viewNavigationEnabled,
    viewPan,
    viewZoom,
  });
  const { activeCanvasTool, handleCanvasToolClick } = usePreviewCanvasToolPointer({
    containerRef, containerSize, canvasInContainer, compositionSize: effectiveResolution, viewZoom, viewPan, setViewZoom, setViewPan,
  });
  const {
    handleMouseDown,
    handleMouseMove,
    handleMouseUp,
    resetView,
  } = usePreviewMouseRouting({
    activeEditCameraOrthoFrame,
    canvasSize,
    containerRef,
    editCameraOrthoMode,
    editCameraOrthoPanStart,
    editCameraOrthoViewActive,
    effectOrbitActive,
    beginEffectOrbitDrag,
    canvasClickSceneNavCamera: activeCanvasTool === 'move' && !sam2Active ? canvasClickSceneNavCamera : null,
    endGaussianWheelBatch,
    viewNavigationEnabled,
    gaussianFpsLookStart,
    gaussianOrbitStart,
    gaussianPanStart,
    getFreshSceneNavTransform,
    getSceneNavPointerLockTarget,
    getSceneNavSolveSettings,
    isCanvasInteractionTarget,
    isEditCameraOrthoPanning,
    isPanning,
    isSceneObjectInteractionTarget,
    navigationSceneNavClip,
    panStart,
    sceneNavEnabled,
    setEditCameraOrthoFrame,
    setIsEditCameraOrthoPanning,
    setIsGaussianFpsLooking,
    setIsGaussianOrbiting,
    setIsGaussianPanning,
    setIsPanning,
    setViewPan,
    setViewZoom,
    startSceneNavHistoryBatch,
    stopGaussianFpsLook,
    stopGaussianKeyboardMovement,
    viewPan,
    handToolActive: activeCanvasTool === 'hand',
    handleCanvasToolClick,
  });

  const { handleContextMenu, handleAuxClick, setPanelEditMode } = usePreviewPanelInputBindings({
    containerRef,
    editMode,
    editCameraOrthoViewActive,
    effectOrbitActive,
    handleWheel,
    isCanvasInteractionTarget,
    isEditableSource,
    isPreviewShortcutTarget,
    sceneNavEnabled,
    setEditMode,
    toggleRulers: toggleVisibleRulers,
    viewNavigationEnabled,
  });

  const canvasZoom = usePreviewCanvasZoom({
    enabled: displayedCompIsStill && !sourceMonitorActive && !usesPanelSizedEditViewport,
    fittedSize: canvasSize, containerSize, rulerInset: rulersVisible ? PREVIEW_RULER_SIZE : 0,
    compositionWidth: effectiveResolution.width, viewZoom, setViewZoom, setViewPan,
  });

  // Edit mode helpers (bounding box calculation, hit testing, cursor mapping)
  const getLayerProjectionTransform = useCallback((layer: Layer) => {
    const clip = layer.sourceClipId
      ? clips.find(candidate => candidate.id === layer.sourceClipId)
      : clips.find(candidate => candidate.name === layer.name);
    if (!clip) return undefined;

    return getInterpolatedTransform(
      clip.id,
      playheadPosition - clip.startTime,
    );
  }, [clips, getInterpolatedTransform, playheadPosition]);
  const { calculateLayerBounds, findLayersAtPosition, findHandleAtPosition, getCursorForHandle } =
    useEditModeOverlay({
      effectiveResolution: renderResolution,
      canvasSize,
      canvasInContainer,
      viewZoom,
      layers,
      getLayerProjectionTransform,
    });

  const guideSnapPoints = usePreviewGuideSnapPoints(rulersVisible ? displayedCompId : null, canvasSize, effectiveResolution);
  // Layer drag logic (move/scale, overlay drawing, document-level listeners)
  const { isDragging, dragMode, dragHandle, hoverHandle, handleOverlayMouseDown, handleOverlayMouseMove, handleOverlayMouseUp } =
    useLayerDrag({
      editMode: layerTransformMode, overlayRef, canvasSize, canvasInContainer, viewZoom,
      layers, clips, tracks, selectedLayerId, selectedClipId,
      selectClip, selectLayer, hasKeyframes, setPropertyValue, updateClipTransform, updateLayer,
      calculateLayerBounds, findLayersAtPosition, guideSnapPoints, overlays,
      // Hidden scale handles must not catch a drag that should move the layer.
      findHandleAtPosition: overlays.layerHandles ? findHandleAtPosition : findNoHandle,
    });

  const motionPathLayer = useMemo(
    () => findMotionPathLayer(layers, selectedLayerId, selectedClip?.id ?? null),
    [layers, selectedClip?.id, selectedLayerId],
  );
  const motionPathProjection = useMemo(() => motionPathLayer
    ? createMotionPathProjectionContext({
        layer: motionPathLayer,
        projectionTransform: getLayerProjectionTransform(motionPathLayer),
        effectiveResolution: renderResolution,
        canvasSize,
      })
    : null, [canvasSize, getLayerProjectionTransform, motionPathLayer, renderResolution]);
  const [motionPathOnionVisible] = useState(
    () => readStoredMotionPathOnionSkinVisible(true),
  );
  const [motionPathOnionFrameOffset] = useState(
    () => readStoredMotionPathOnionFrameDistance(1),
  );
  const { overlayProps: rawMotionPathOverlayProps } = useMotionPathEditing({
    enabled: layerTransformMode,
    clip: selectedClip,
    projection: motionPathProjection,
    editableSource: isEditableSource,
    sourceMonitorActive,
    playbackActive: isPlaying || Boolean(playbackWarmup) || isExporting,
    maskModeActive: maskPanelActive || maskEditMode !== 'none',
    textModeActive: isMotionPathTextEntryActive({ textTypingActive, textPreviewEditorEnabled }),
    trackLocked: Boolean(tracks.find((track) => track.id === selectedClip?.trackId)?.locked),
    playheadPosition,
    frameRate: compositions.find((composition) => composition.id === displayedCompId)?.frameRate ?? 30,
    viewZoom,
    onionFrameOffset: motionPathOnionFrameOffset,
  });
  const motionPathOverlayProps = useMemo(() => ({
    ...rawMotionPathOverlayProps,
    onionPositions: motionPathOnionVisible ? rawMotionPathOverlayProps.onionPositions : [],
  }), [motionPathOnionVisible, rawMotionPathOverlayProps]);

  const setMotionNullPropertyValueAtTime = useCallback((
    clipId: string,
    property: 'position.x' | 'position.y',
    value: number,
    timelineTime: number,
  ) => {
    const target = clips.find((candidate) => candidate.id === clipId);
    if (!target) return;
    if (isRecording(clipId, property) || hasKeyframes(clipId, property)) {
      addKeyframe(clipId, property, value, timelineTime - target.startTime);
      return;
    }
    setPropertyValue(clipId, property, value);
  }, [addKeyframe, clips, hasKeyframes, isRecording, setPropertyValue]);

  const { overlayProps: motionNullViewportOverlayProps } = useMotionNullViewportEditing({
    enabled: layerTransformMode,
    clip: selectedClip,
    clips,
    clipKeyframes,
    tracks,
    compositionId: displayedCompId ?? activeCompositionId,
    timelineTime: playheadPosition,
    compositionSize: renderResolution,
    canvasSize,
    viewZoom,
    editableSource: isEditableSource,
    sourceMonitorActive,
    playbackActive: isPlaying || Boolean(playbackWarmup) || isExporting,
    conflictingModeActive: maskPanelActive
      || maskEditMode !== 'none'
      || isMotionPathTextEntryActive({ textTypingActive, textPreviewEditorEnabled })
      || editCameraModeActive,
    setPropertyValueAtTime: setMotionNullPropertyValueAtTime,
  });

  const previewCanvasMountProps = {
    activeSplatLoadProgress, canvasInContainer, canvasRef,
    canvasSize, canvasWrapperRef, clips, closeSourceMonitor, containerSize, displayedCompId,
    displayedComp: compositions.find((composition) => composition.id === displayedCompId), overlays,
    dragHandle, dragMode, editCameraGizmoTransform: activeCameraClipAtPlayhead ? getInterpolatedTransform(activeCameraClipAtPlayhead.id, playheadPosition - activeCameraClipAtPlayhead.startTime) : null, editCameraModeActive, editCameraOrthoHint,
    editMode, effectiveResolution: renderResolution, engineInitError, engineInitFailed,
    exportPreviewCanvasRef, exportPreviewDisplaySize, exportPreviewFrame,
    getCursorForHandle, handleOverlayMouseDown,
    handleOverlayMouseMove, handleOverlayMouseUp, hoverHandle, isDragging, isEditableSource,
    isEngineReady, isExporting, layerTransformMode,
    liveFeedbackCompositionId: stableRenderSource.type === 'layer-index' ? null : displayedCompId,
    maskEditMode, maskNavigationMode,
    maskPanelActive, overlayRef, playbackWaiterVideoCount, previewCameraOverride,
    motionPathOverlayProps, motionNullViewportOverlayProps,
    previewQuality, qualityDropdownRef, qualityOpen, sam2Active, sceneGizmoToolbarTarget,
    sceneNavClipId, sceneNavEnabled, sceneObjectOverlaySelectedClipId, selectClip,
    selectedClip, selectedTextBounds, selectedTextLayer, setPropertyValue, setPreviewQuality,
    setQualityOpen, setTextTyping, showPlaybackWaiter,
    showBottomControls: !showTransport, rulersVisible, sceneObjectOverlayEnabled,
    showSceneObjectOverlay: showSceneObjectOverlay && hasVisibleSceneOverlay(overlays),
    showTransparencyGrid: transparencyVisible, sourceMonitorActive, sourceMonitorFile,
    sourceMonitorPlaybackRequestId, textClipEditMode, textPreviewEditorEnabled,
    textTypingActive, toggleTransparency: toggleVisibleTransparency, tracks, updateTextBoundsVertex,
    updateTextBoundsVertices, updateTextProperties, viewTransform, viewZoom,
    editCameraClip: activeCameraClipAtPlayhead,
    worldGridPlane: sceneObjectWorldGridPlane,
    onOpenStats: () => activateStatsPanel('stats'),
  };

  const togglePlaybackControls = () => {
    const container = containerRef.current;
    if (container && !sourceMonitorActive && !usesPanelSizedEditViewport) {
      fitPreviewDockSplitToAspect({
        aspectHeight: effectiveResolution.height,
        aspectWidth: effectiveResolution.width,
        container,
        nextTransportHeight: playbackControlsVisible
          ? 0
          : container.querySelector<HTMLElement>('.preview-transport-panel')?.offsetHeight ?? 0,
      });
    }
    setPlaybackControlsVisible(visible => !visible);
  };

  const transportPortalContext = useMemo(() => ({
    externalSourceControls: showTransport,
    sourceControlsTarget,
    setSourceControlsTarget,
  }), [showTransport, sourceControlsTarget]);

  return (
    <PreviewTransportPortalContext.Provider value={transportPortalContext}>
      <div
      className={`preview-container${maskNavigationMode ? ' mask-navigation-mode' : ''}${showTransport ? ' has-transport' : ''}${showTransport && !playbackControlsVisible ? ' transport-collapsed' : ''}${rulersVisible ? ' has-rulers' : ''}${viewNavigationEnabled ? ` canvas-tool-${activeCanvasTool}` : ''}${isPanning ? ' is-panning' : ''}`}
      ref={containerRef}
      data-preview-panel-id={panelId}
      data-preview-editable={isEditableSource ? 'true' : 'false'}
      data-preview-edit-mode={editMode ? 'true' : 'false'}
      data-preview-pinch-reserved={viewNavigationEnabled || sceneNavEnabled || effectOrbitActive ? 'true' : 'false'}
      data-dock-tab-swipe-ignore={effectOrbitActive ? 'true' : undefined}
      role="region"
      aria-label={t('Preview')}
      onClickCapture={previewTouchOrbitBridge.onClickCapture}
      onPointerCancelCapture={(event) => {
        previewTouchOrbitBridge.onPointerCancel(event);
        releasePreviewControlFocus(event);
      }}
      onPointerDownCapture={previewTouchOrbitBridge.onPointerDown}
      onPointerEnter={handleSceneNavPointerEnter}
      onPointerLeave={handleSceneNavPointerLeave}
      onPointerMoveCapture={previewTouchOrbitBridge.onPointerMove}
      onPointerUpCapture={(event) => {
        previewTouchOrbitBridge.onPointerUp(event);
        releasePreviewControlFocus(event);
      }}
      onMouseDownCapture={handleMouseDown}
      onMouseMove={handleMouseMove}
      onMouseUp={handleMouseUp}
      onMouseLeave={handleMouseUp}
      onContextMenu={handleContextMenu}
      onAuxClick={handleAuxClick}
      onKeyDownCapture={handleSceneNavKeyDown}
      onKeyUpCapture={handleSceneNavKeyUp}
      onBlur={handleSceneNavBlur}
      tabIndex={0}
      style={{
        touchAction: viewNavigationEnabled || sceneNavEnabled || effectOrbitActive ? 'none' : undefined,
        cursor: isGaussianOrbiting || isGaussianPanning
          ? 'grabbing'
          : isGaussianFpsLooking
            ? 'crosshair'
            : isEditCameraOrthoPanning || isPanning
              ? 'grabbing'
              : effectOrbitActive
                ? effectOrbitCursor
              : editCameraOrthoViewActive
                ? 'default'
                : sceneNavEnabled
                  ? 'grab'
                  : layerTransformMode
                    ? 'crosshair'
                    : 'default',
      }}
    >
      {/* Controls bar */}
      <PreviewControls
        sourceMonitorActive={sourceMonitorActive}
        sourceMonitorFileName={sourceMonitorFile?.name ?? null}
        closeSourceMonitor={closeSourceMonitor}
        editMode={editMode}
        canEdit={isEditableSource}
        setEditMode={setPanelEditMode}
        showEditViewControls={freeCanvasNavigationMode || (
          viewNavigationEnabled
          && (viewZoom !== 1 || viewPan.x !== 0 || viewPan.y !== 0)
        )}
        sceneObjectOverlayEnabled={sceneObjectOverlayEnabled}
        setSceneObjectOverlayEnabled={setSceneObjectOverlayEnabled}
        overlayMenuOpen={overlayMenuAnchor !== null}
        setOverlayMenuAnchor={setOverlayMenuAnchor}
        viewZoom={viewZoom}
        resetView={resetView}
        source={source}
        sourceLabel={sourceLabel}
        activeCompositionId={activeCompositionId}
        activeCompositionVideoTracks={activeCompositionVideoTracks}
        selectorOpen={selectorOpen}
        setSelectorOpen={setSelectorOpen}
        setSceneGizmoToolbarTarget={setSceneGizmoToolbarTarget}
        dropdownRef={dropdownRef}
        dropdownStyle={dropdownStyle}
        compositions={compositions}
        setPanelSource={setPanelSource}
      />

      <PreviewCanvasMount {...previewCanvasMountProps} />
      {sceneNavEnabled
        && sceneNavFpsMode
        && sceneNavTouchControlsVisible
        && navigationSceneNavClip && (
          <PreviewFpsTouchControls
            applyNavigationCameraValues={applyNavigationCameraValues}
            cameraClip={navigationSceneNavClip}
            effectiveResolution={renderResolution}
            endHistoryBatch={endSceneNavHistoryBatch}
            getFreshTransform={getFreshSceneNavTransform}
            getSolveSettings={getSceneNavSolveSettings}
            moveSpeed={sceneNavFpsMoveSpeed}
            startHistoryBatch={startSceneNavHistoryBatch}
          />
        )}
      {showTransport && (
        <PreviewTransport
          playbackControlsVisible={playbackControlsVisible}
          onTogglePlaybackControls={togglePlaybackControls}
          onToggleSceneObjectOverlay={() => setSceneObjectOverlayEnabled(!sceneObjectOverlayEnabled)}
          onToggleTransparency={toggleVisibleTransparency}
          previewQuality={previewQuality}
          sceneObjectOverlayEnabled={sceneObjectOverlayEnabled}
          sourceMonitorActive={sourceMonitorActive}
          setPreviewQuality={setPreviewQuality}
          showTransparencyGrid={transparencyVisible}
          showRulers={showRulers && (overlays.rulers || usesPanelSizedEditViewport)}
          onToggleRulers={toggleVisibleRulers}
          canvasZoom={canvasZoom}
          compositionSize={effectiveResolution}
        />
      )}
        {rulersNotice && <div className="preview-overlay-notice" role="status">{rulersNotice}</div>}
      </div>
      {/* Beside the container: events inside the menu must not reach the preview's pointer and key handlers. */}
      {overlayMenuAnchor && !sourceMonitorActive && (
        <PreviewOverlayMenu
          anchor={overlayMenuAnchor}
          currentMode={overlayMode}
          enabled={sceneObjectOverlayEnabled}
          onClose={closeOverlayMenu}
          onEnabledChange={setSceneObjectOverlayEnabled}
          onToggleRulers={toggleRulers}
          onToggleTransparency={toggleTransparency}
          showRulers={showRulers}
          showTransparencyGrid={showTransparencyGrid}
        />
      )}
    </PreviewTransportPortalContext.Provider>
  );
}
