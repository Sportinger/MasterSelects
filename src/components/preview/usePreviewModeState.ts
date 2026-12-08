import { useEffect, useMemo } from 'react';

import type { Layer } from '../../types/layers';
import type { TextBoundsPath } from '../../types/masks';
import type { TimelineClip, TimelineTrack } from '../../types/timeline';
import type { EditCameraOrthoFrame } from './usePreviewEditCameraConfig';
import type { EditCameraOrthoViewMode } from './previewSceneCameraMath';

const TIMELINE_TIME_EPSILON = 1e-4;

export function shouldResetPreviewEditMode(isEditableSource: boolean, preserveWithoutSource: boolean): boolean {
  return !isEditableSource && !preserveWithoutSource;
}

export function shouldShowSceneObjectOverlay(
  sceneObjectOverlayEnabled: boolean,
  activeSharedSceneOverlayContent: boolean,
  isEditableSource: boolean,
  isPlaying: boolean,
  editMode: boolean,
): boolean {
  return sceneObjectOverlayEnabled
    && activeSharedSceneOverlayContent
    && isEditableSource
    && (!isPlaying || editMode);
}

/**
 * The scene camera that a click into the preview canvas makes the navigation target, so orbit,
 * pan, look and WASD work without selecting the camera clip first: the active camera at the
 * playhead of the composition this preview edits, on a visible track, while no camera is the
 * target yet and the plain preview (no Edit mode, no source monitor) shows it. A locked camera
 * track never becomes the target, so the preview cannot move its camera. Clicks on object
 * badges, gizmos and controls never reach this (see usePreviewMouseRouting).
 */
export function resolveCanvasClickSceneNavCamera(input: {
  activeCameraClipAtPlayhead: TimelineClip | null;
  editMode: boolean;
  isEditableSource: boolean;
  sceneNavEnabled: boolean;
  sourceMonitorActive: boolean;
  tracks: TimelineTrack[];
}): TimelineClip | null {
  const camera = input.activeCameraClipAtPlayhead;
  if (!camera || input.sceneNavEnabled || !input.isEditableSource || input.editMode || input.sourceMonitorActive) {
    return null;
  }
  const track = input.tracks.find((candidate) => candidate.id === camera.trackId);
  return track && track.visible !== false && track.locked !== true ? camera : null;
}

interface UsePreviewModeStateOptions {
  activeCameraClipAtPlayhead: TimelineClip | null;
  clips: TimelineClip[];
  editCameraClip: TimelineClip;
  editCameraModeActive: boolean;
  editCameraOrthoFrame: EditCameraOrthoFrame | null;
  editCameraOrthoMode: EditCameraOrthoViewMode | null;
  editCameraOrthoViewActive: boolean;
  editMode: boolean;
  getInterpolatedTextBounds: (clipId: string, clipLocalTime: number) => TextBoundsPath | undefined;
  isEditableSource: boolean;
  isPlaying: boolean;
  layers: Layer[];
  maskPanelActive: boolean;
  playheadPosition: number;
  preserveEditModeWithoutSource?: boolean;
  sceneNavClipId: string | null;
  sceneObjectOverlayEnabled: boolean;
  sceneOverlayDuringPlayback: boolean;
  selectedClipId: string | null;
  selectedLayerId: string | null;
  selectLayer: (id: string) => void;
  setEditMode: (value: boolean) => void;
  setTextTyping: (value: boolean) => void;
  sourceMonitorActive: boolean;
  textTyping: boolean;
  tracks: TimelineTrack[];
}

function findActiveCameraClipAtTime(
  clips: TimelineClip[],
  tracks: TimelineTrack[],
  timelineTime: number,
): TimelineClip | null {
  const trackById = new Map(tracks.map((track, index) => [track.id, { track, index }]));
  const activeCameraClips = clips
    .filter((clip) => {
      const trackInfo = trackById.get(clip.trackId);
      if (trackInfo?.track.type === 'audio') return false;
      return (
        clip.source?.type === 'camera' &&
        timelineTime >= clip.startTime - TIMELINE_TIME_EPSILON &&
        timelineTime < clip.startTime + clip.duration + TIMELINE_TIME_EPSILON
      );
    })
    .toSorted((a, b) => (trackById.get(b.trackId)?.index ?? -1) - (trackById.get(a.trackId)?.index ?? -1));

  return (
    activeCameraClips.find((clip) => trackById.get(clip.trackId)?.track.visible !== false) ??
    activeCameraClips[0] ??
    null
  );
}

function isSharedSceneOverlayClip(clip: TimelineClip): boolean {
  const sourceType = clip.source?.type;
  return (
    sourceType === 'camera' ||
    sourceType === 'model' ||
    sourceType === 'gaussian-splat' ||
    sourceType === 'splat-effector' ||
    sourceType === 'flock' ||
    Boolean(clip.is3D && sourceType !== 'audio')
  );
}

function hasActiveSharedSceneOverlayContent(
  clips: TimelineClip[],
  tracks: TimelineTrack[],
  timelineTime: number,
): boolean {
  const trackById = new Map(tracks.map((track) => [track.id, track]));
  return clips.some((clip) => {
    const track = trackById.get(clip.trackId);
    if (!track || track.type === 'audio' || track.visible === false) return false;
    if (!isSharedSceneOverlayClip(clip)) return false;
    return (
      timelineTime >= clip.startTime - TIMELINE_TIME_EPSILON &&
      timelineTime < clip.startTime + clip.duration + TIMELINE_TIME_EPSILON
    );
  });
}

export function useActiveCameraClipAtPlayhead(
  clips: TimelineClip[],
  tracks: TimelineTrack[],
  playheadPosition: number,
): TimelineClip | null {
  return useMemo(
    () => findActiveCameraClipAtTime(clips, tracks, playheadPosition),
    [clips, playheadPosition, tracks],
  );
}

export function usePreviewModeState({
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
  preserveEditModeWithoutSource = false,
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
}: UsePreviewModeStateOptions) {
  const activeSharedSceneOverlayContent = useMemo(
    () => hasActiveSharedSceneOverlayContent(clips, tracks, playheadPosition),
    [clips, playheadPosition, tracks],
  );
  const selectedClip = useMemo(
    () => (selectedClipId ? clips.find((clip) => clip.id === selectedClipId) ?? null : null),
    [clips, selectedClipId],
  );
  const selectedTextLayer = useMemo(
    () => (
      selectedClip?.source?.type === 'text'
        ? layers.find((layer) => layer?.sourceClipId === selectedClip.id && layer.source?.textCanvas) ?? null
        : null
    ),
    [layers, selectedClip],
  );
  const selectedTextBounds = useMemo(
    () => (
      selectedClip?.textProperties
        ? getInterpolatedTextBounds(selectedClip.id, playheadPosition - selectedClip.startTime)
        : undefined
    ),
    [getInterpolatedTextBounds, playheadPosition, selectedClip],
  );
  const selectedSceneNavClip = useMemo(
    () => (
      selectedClip?.source?.type === 'camera'
      && tracks.find((track) => track.id === selectedClip.trackId)?.locked !== true
        ? selectedClip
        : null
    ),
    [selectedClip, tracks],
  );
  const navigationSceneNavClip = editCameraModeActive ? editCameraClip : selectedSceneNavClip;
  const sceneNavEnabled = Boolean(
    isEditableSource &&
    navigationSceneNavClip &&
    (
      (editCameraModeActive && !editCameraOrthoViewActive) ||
      (!editMode && sceneNavClipId === navigationSceneNavClip.id)
    ),
  );
  const layerEditMode = editMode && !editCameraModeActive;
  const maskTabActive = isEditableSource && maskPanelActive;
  const maskNavigationMode = layerEditMode && maskTabActive;
  const textClipEditMode = Boolean(layerEditMode && !maskTabActive && selectedClip?.textProperties && selectedTextLayer);
  const textTypingActive = textClipEditMode && textTyping && !selectedClip?.captionProperties;
  const layerTransformMode = layerEditMode && !maskNavigationMode && (!textClipEditMode || !textTypingActive);
  const freeCanvasNavigationMode = layerTransformMode || maskNavigationMode || textClipEditMode;
  const activeEditCameraOrthoFrame =
    editCameraOrthoMode &&
    editCameraOrthoFrame?.clipId === editCameraClip.id &&
    editCameraOrthoFrame.mode === editCameraOrthoMode
      ? editCameraOrthoFrame
      : null;
  const showSceneObjectOverlay = shouldShowSceneObjectOverlay(
    sceneObjectOverlayEnabled,
    activeSharedSceneOverlayContent,
    isEditableSource,
    isPlaying && !sceneOverlayDuringPlayback,
    editMode,
  );
  const textPreviewEditorEnabled = Boolean(
    isEditableSource &&
    !sourceMonitorActive &&
    !isPlaying &&
    textClipEditMode &&
    textTypingActive &&
    !selectedClip?.captionProperties &&
    !sceneNavEnabled &&
    selectedClip?.textProperties &&
    selectedTextLayer,
  );
  const canvasClickSceneNavCamera = resolveCanvasClickSceneNavCamera({
    activeCameraClipAtPlayhead,
    editMode,
    isEditableSource,
    sceneNavEnabled,
    sourceMonitorActive,
    tracks,
  });
  const sceneObjectOverlaySelectedClipId =
    editCameraModeActive &&
    editCameraOrthoViewActive &&
    selectedClipId === activeCameraClipAtPlayhead?.id
      ? null
      : selectedClipId;

  useEffect(() => {
    if (shouldResetPreviewEditMode(isEditableSource, preserveEditModeWithoutSource)) {
      setEditMode(false);
    }
  }, [isEditableSource, preserveEditModeWithoutSource, setEditMode]);

  useEffect(() => {
    if (!selectedClipId || !layerEditMode) return;
    const clip = clips.find(candidate => candidate.id === selectedClipId);
    if (!clip) return;
    const layer = layers.find(candidate => candidate?.name === clip.name);
    if (layer && layer.id !== selectedLayerId) {
      selectLayer(layer.id);
    }
  }, [clips, layerEditMode, layers, selectLayer, selectedClipId, selectedLayerId]);

  useEffect(() => {
    setTextTyping(false);
  }, [selectedClipId, editMode, setTextTyping]);

  useEffect(() => {
    if (!textTyping) return undefined;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        event.stopPropagation();
        setTextTyping(false);
      }
    };
    window.addEventListener('keydown', handleKeyDown, true);
    return () => window.removeEventListener('keydown', handleKeyDown, true);
  }, [setTextTyping, textTyping]);

  return {
    activeEditCameraOrthoFrame,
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
  };
}
