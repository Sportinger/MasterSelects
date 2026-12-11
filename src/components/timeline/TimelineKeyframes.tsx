import { useFrameCoalescedDrag } from './hooks/useFrameCoalescedDrag';
/* @refresh reset */
// TimelineKeyframes component - Keyframe diamonds/handles with drag support

import { memo, useMemo, useState, useEffect, useCallback } from 'react';
import { createPortal } from 'react-dom';
import type { TimelineKeyframesProps } from './types';
import type { EasingType, AnimatableProperty, RotationInterpolationMode } from '../../types';
import { useContextMenuPosition } from '../../hooks/useContextMenuPosition';
import { normalizeEasingType } from '../../utils/easing';
import { parseVectorAnimationStateProperty } from '../../types/vectorAnimation';
import './TimelineKeyframes.css';
import { getKeyframeSegmentIndex } from './utils/keyframeSegmentIndex';
import { visibleKeyframeMarkers } from './utils/visibleKeyframeMarkers';
import { DenseKeyframeCanvas } from './components/DenseKeyframeCanvas';
import { isClipKeyframeBypassed } from '../../services/nodeGraph/keyframePlaybackState';
import { useTimelineStore } from '../../stores/timeline';
import { KEYFRAME_EASING_PRESET_IDS, KEYFRAME_EASING_PRESETS, type KeyframeEasingPresetId } from '../../utils/easingPresets';
import { t } from '../../i18n';

interface KeyframeData {
  id: string;
  clipId: string;
  time: number;
  property: AnimatableProperty;
  value: number;
  easing: string;
  rotationInterpolation?: RotationInterpolationMode;
  sourceType?: string;
}

interface KeyframeDisplay {
  kf: KeyframeData;
  clip: TimelineKeyframesProps['clips'][0];
  absTime: number;
}

const KEYFRAME_SNAP_THRESHOLD_PX = 10;
const DENSE_KEYFRAME_ROW_THRESHOLD = 120;

// Easing options for context menu
const EASING_OPTIONS: { value: EasingType; label: string }[] = [
  { value: 'linear', label: t('Linear') },
  { value: 'ease-in', label: t('Ease In') },
  { value: 'ease-out', label: t('Ease Out') },
  { value: 'ease-in-out', label: t('Ease In-Out') },
];

const ROTATION_INTERPOLATION_OPTIONS: { value: RotationInterpolationMode; label: string }[] = [
  { value: 'shortest', label: t('Shortest Path') },
  { value: 'continuous', label: t('Continuous / Orbit') },
];

function isRotationProperty(property: AnimatableProperty): boolean {
  return property.startsWith('rotation.');
}

function getEffectiveRotationInterpolation(kf: KeyframeData): RotationInterpolationMode {
  if (kf.rotationInterpolation) {
    return kf.rotationInterpolation;
  }
  return kf.sourceType === 'camera' ? 'shortest' : 'continuous';
}

function TimelineKeyframesComponent({
  trackId,
  property,
  clips,
  selectedKeyframeIds,
  clipKeyframes,
  clipDrag,
  scrollX,
  timelineRef,
  onSelectKeyframe,
  onMoveKeyframe,
  onDeleteKeyframes,
  onToggleCurveExpanded,
  timeToPixel,
  pixelToTime,
  isRowHovered = false,
  onKeyframeRowHover,
}: TimelineKeyframesProps) {
  const [viewportWidth, setViewportWidth] = useState(() => timelineRef.current?.clientWidth || window.innerWidth || 1024);
  useEffect(() => {
    const element = timelineRef.current;
    if (!element || typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(() => setViewportWidth(element.clientWidth || window.innerWidth || 1024));
    observer.observe(element);
    return () => observer.disconnect();
  }, [timelineRef]);
  // Drag state - includes original times for all selected keyframes
  const [dragState, setDragState] = useState<{
    keyframeId: string;
    clipId: string;
    startX: number;
    originalTimes: Map<string, { time: number; clipId: string }>; // keyframeId -> original time + clipId
    startTime: number;
    clipStartTime: number;
  } | null>(null);

  // AI keyframe animation feedback
  const [aiAnimatedKeyframes, setAiAnimatedKeyframes] = useState<Set<string>>(new Set());
  useEffect(() => {
    const handler = (e: Event) => {
      const { action } = (e as CustomEvent).detail;
      if (action === 'add') {
        // Animate the most recently added keyframe for any clip in this track
        const allKfs = clips.flatMap(c => (clipKeyframes.get(c.id) || []).map(kf => ({ ...kf, clipId: c.id })));
        const latest = allKfs[allKfs.length - 1];
        if (latest) {
          setAiAnimatedKeyframes(prev => new Set([...prev, latest.id]));
          setTimeout(() => {
            setAiAnimatedKeyframes(prev => {
              const next = new Set(prev);
              next.delete(latest.id);
              return next;
            });
          }, 350);
        }
      }
    };
    window.addEventListener('ai-keyframe-feedback', handler);
    return () => window.removeEventListener('ai-keyframe-feedback', handler);
  }, [clips, clipKeyframes]);

  // Context menu state
  const [contextMenu, setContextMenu] = useState<{
    x: number;
    y: number;
    targetKeyframeIds: string[];
    deleteKeyframeIds: string[];
    currentEasing: EasingType | null;
    rotationTargetKeyframeIds: string[];
    currentRotationInterpolation: RotationInterpolationMode | null;
  } | null>(null);
  const { menuRef: contextMenuRef, adjustedPosition: contextMenuPosition } = useContextMenuPosition(
    contextMenu ? { x: contextMenu.x, y: contextMenu.y } : null
  );

  // Get all clips on this track
  const trackClips = useMemo(
    () => clips.filter((c) => c.trackId === trackId),
    [clips, trackId]
  );

  // Get all keyframes once and group by clip/property (without position calculation)
  const allKeyframes = useMemo(() => {
    const result: KeyframeDisplay[] = [];

    trackClips.forEach((clip) => {
      const kfs = clipKeyframes.get(clip.id) || [];
      kfs
        .filter((k) => k.property === property)
        .forEach((kf) => {
          result.push({
            kf,
            clip,
            absTime: clip.startTime + kf.time, // Base time, will be adjusted in render if dragging
          });
        });
    });

    return result;
  }, [trackClips, property, clipKeyframes]);
  const isDenseKeyframeRow = allKeyframes.length >= DENSE_KEYFRAME_ROW_THRESHOLD;

  const clipsById = useMemo(() => new Map(clips.map(clip => [clip.id, clip])), [clips]);

  // Cross-row selection is only resolved when opening a context menu. Mounting
  // a property row must not clone every keyframe in the composition.
  const findKeyframe = useCallback((id: string): KeyframeData | undefined => {
    for (const [clipId, keyframes] of clipKeyframes) {
      const keyframe = getKeyframeSegmentIndex(keyframes).byId.get(id);
      if (keyframe) return { ...keyframe, clipId, sourceType: clipsById.get(clipId)?.source?.type };
    }
    return undefined;
  }, [clipKeyframes, clipsById]);

  const getEditableEasingTarget = useCallback((kf: KeyframeData): KeyframeData => {
    const keyframes = clipKeyframes.get(kf.clipId);
    const target = keyframes ? getKeyframeSegmentIndex(keyframes).easingTargets.get(kf.id) : undefined;
    return target ? { ...target, clipId: kf.clipId, sourceType: clipsById.get(kf.clipId)?.source?.type } : kf;
  }, [clipKeyframes, clipsById]);

  const hasOutgoingPropertySegment = useCallback((kf: KeyframeData): boolean => {
    const keyframes = clipKeyframes.get(kf.clipId);
    return !!keyframes && getKeyframeSegmentIndex(keyframes).outgoingIds.has(kf.id);
  }, [clipKeyframes]);

  const getContextMenuTargets = useCallback((clickedKeyframe: KeyframeData) => {
    const shouldApplyToSelection =
      selectedKeyframeIds.has(clickedKeyframe.id) &&
      selectedKeyframeIds.size > 1;

    const sourceIds = shouldApplyToSelection
      ? Array.from(selectedKeyframeIds)
      : [clickedKeyframe.id];

    const sourceKeyframes: KeyframeData[] = [];
    const seenSourceIds = new Set<string>();
    const targetKeyframes: KeyframeData[] = [];
    const seenTargetIds = new Set<string>();

    for (const keyframeId of sourceIds) {
      const sourceKeyframe = findKeyframe(keyframeId);
      if (!sourceKeyframe) continue;

      if (!seenSourceIds.has(sourceKeyframe.id)) {
        seenSourceIds.add(sourceKeyframe.id);
        sourceKeyframes.push(sourceKeyframe);
      }

      const targetKeyframe = getEditableEasingTarget(sourceKeyframe);
      if (seenTargetIds.has(targetKeyframe.id)) continue;

      seenTargetIds.add(targetKeyframe.id);
      targetKeyframes.push(targetKeyframe);
    }

    if (targetKeyframes.length === 0) {
      const fallbackTarget = getEditableEasingTarget(clickedKeyframe);
      targetKeyframes.push(fallbackTarget);
    }
    if (sourceKeyframes.length === 0) {
      sourceKeyframes.push(clickedKeyframe);
    }

    const targetKeyframeIds = targetKeyframes.map((targetKeyframe) => targetKeyframe.id);

    const easingValues = targetKeyframes
      .map((targetKeyframe) => targetKeyframe.easing)
      .filter((easing): easing is string => Boolean(easing))
      .map((easing) => normalizeEasingType(easing, 'linear'));

    const currentEasing = easingValues.length > 0 && easingValues.every((easing) => easing === easingValues[0])
      ? easingValues[0]
      : null;

    const rotationTargetKeyframes = sourceKeyframes.filter((targetKeyframe) =>
      isRotationProperty(targetKeyframe.property) && hasOutgoingPropertySegment(targetKeyframe),
    );
    const rotationValues = rotationTargetKeyframes.map(getEffectiveRotationInterpolation);
    const currentRotationInterpolation =
      rotationValues.length > 0 && rotationValues.every((mode) => mode === rotationValues[0])
        ? rotationValues[0]
        : null;

    return {
      targetKeyframeIds,
      deleteKeyframeIds: sourceKeyframes.map((sourceKeyframe) => sourceKeyframe.id),
      currentEasing,
      rotationTargetKeyframeIds: rotationTargetKeyframes.map((targetKeyframe) => targetKeyframe.id),
      currentRotationInterpolation,
    };
  }, [getEditableEasingTarget, hasOutgoingPropertySegment, findKeyframe, selectedKeyframeIds]);

  const getRotationPathDisplayMode = useCallback((
    kf: KeyframeData,
    clip: KeyframeDisplay['clip'],
  ): RotationInterpolationMode | null => {
    if (!isRotationProperty(kf.property)) {
      return null;
    }

    const keyframe = {
      ...kf,
      clipId: clip.id,
      sourceType: clip.source?.type,
    };
    if (!hasOutgoingPropertySegment(keyframe)) {
      return null;
    }

    return getEffectiveRotationInterpolation(keyframe);
  }, [hasOutgoingPropertySegment]);

  // Calculate effective start time for a clip (handles drag preview)
  // This is called during render to always use latest clipDrag state
  const getEffectiveClipStartTime = (clip: KeyframeDisplay['clip']): number => {
    if (clipDrag && clipDrag.clipId === clip.id && clipDrag.snappedTime !== null) {
      return clipDrag.snappedTime;
    }
    return clip.startTime;
  };

  // Handle keyframe drag
  const handleMouseDown = useCallback((
    e: React.MouseEvent,
    kf: KeyframeDisplay['kf'],
    clip: KeyframeDisplay['clip']
  ) => {
    if (e.button !== 0) return; // Left click only
    e.preventDefault();
    e.stopPropagation();

    // Determine the effective selection for this drag
    const wasAlreadySelected = selectedKeyframeIds.has(kf.id);

    // Select the keyframe (if not already selected)
    if (!wasAlreadySelected) {
      onSelectKeyframe(kf.id, e.shiftKey);
    }

    // Capture original times for all keyframes that should move
    const originalTimes = new Map<string, { time: number; clipId: string }>();

    // Always include the dragged keyframe
    originalTimes.set(kf.id, { time: kf.time, clipId: clip.id });

    // Only include other selected keyframes if the clicked keyframe was
    // already selected (multi-drag) — NOT when clicking a new keyframe,
    // because the store selection updated but our closure still has stale IDs
    if (wasAlreadySelected || e.shiftKey) {
      for (const selectedId of selectedKeyframeIds) {
        if (selectedId === kf.id) continue;
        for (const [clipId, keyframes] of clipKeyframes.entries()) {
          const selectedKf = keyframes.find(k => k.id === selectedId);
          if (selectedKf) {
            originalTimes.set(selectedId, { time: selectedKf.time, clipId });
            break;
          }
        }
      }
    }

    // Start drag
    setDragState({
      keyframeId: kf.id,
      clipId: clip.id,
      startX: e.clientX,
      startTime: kf.time,
      clipStartTime: clip.startTime,
      originalTimes,
    });
  }, [onSelectKeyframe, selectedKeyframeIds, clipKeyframes]);

  // Handle drag movement
  const handleDragMove = useCallback((clientX: number, shiftKey: boolean) => {
    if (!dragState) return;

    const getSnappedTimeDelta = (timeDelta: number) => {
      const movingIds = new Set(dragState.originalTimes.keys());
      let snappedTimeDelta = timeDelta;
      let bestDistancePx = KEYFRAME_SNAP_THRESHOLD_PX;

      for (const [keyframeId, original] of dragState.originalTimes.entries()) {
        const clip = clips.find(c => c.id === original.clipId);
        if (!clip) continue;

        const proposedTime = Math.max(0, Math.min(clip.duration, original.time + timeDelta));
        const proposedPixel = timeToPixel(clip.startTime + proposedTime);
        const clipTargets = clipKeyframes.get(original.clipId) || [];

        for (const target of clipTargets) {
          if (movingIds.has(target.id) || target.id === keyframeId) continue;

          const targetPixel = timeToPixel(clip.startTime + target.time);
          const distancePx = Math.abs(targetPixel - proposedPixel);

          if (distancePx <= bestDistancePx) {
            bestDistancePx = distancePx;
            snappedTimeDelta = target.time - original.time;
          }
        }
      }

      return snappedTimeDelta;
    };

      const deltaX = clientX - dragState.startX;

      // Convert pixel delta to time delta
      const currentPixel = timeToPixel(dragState.clipStartTime + dragState.startTime);
      const newPixel = currentPixel + deltaX;
      const newAbsTime = pixelToTime(newPixel);

      // Calculate time delta from original position
      const rawTimeDelta = newAbsTime - (dragState.clipStartTime + dragState.startTime);
      const timeDelta = shiftKey ? getSnappedTimeDelta(rawTimeDelta) : rawTimeDelta;

      // Move all selected keyframes by the same time delta
      for (const [keyframeId, original] of dragState.originalTimes.entries()) {
        const clip = clips.find(c => c.id === original.clipId);
        if (!clip) continue;

        const newTime = original.time + timeDelta;
        const clampedTime = Math.max(0, Math.min(clip.duration, newTime));
        onMoveKeyframe(keyframeId, clampedTime);
      }
  }, [dragState, timeToPixel, pixelToTime, clips, clipKeyframes, onMoveKeyframe]);
  const pointerQueue = useFrameCoalescedDrag(handleDragMove);
  useEffect(() => {
    if (!dragState) return;
    const handleMouseMove = (event: MouseEvent) => pointerQueue.push(event.clientX, event.shiftKey);
    const handleMouseUp = () => { pointerQueue.flush(); setDragState(null); };
    window.addEventListener('mousemove', handleMouseMove);
    window.addEventListener('mouseup', handleMouseUp);
    window.addEventListener('blur', handleMouseUp);
    return () => {
      window.removeEventListener('mousemove', handleMouseMove);
      window.removeEventListener('mouseup', handleMouseUp);
      window.removeEventListener('blur', handleMouseUp);
    };
  }, [dragState, pointerQueue]);

  // Handle right-click context menu
  const handleContextMenu = useCallback((
    e: React.MouseEvent,
    kf: KeyframeDisplay['kf']
  ) => {
    e.preventDefault();
    e.stopPropagation();
    if (!selectedKeyframeIds.has(kf.id)) {
      onSelectKeyframe(kf.id, false);
    }
    const {
      targetKeyframeIds,
      deleteKeyframeIds,
      currentEasing,
      rotationTargetKeyframeIds,
      currentRotationInterpolation,
    } = getContextMenuTargets(kf);

    setContextMenu({
      x: e.clientX,
      y: e.clientY,
      targetKeyframeIds,
      deleteKeyframeIds,
      currentEasing,
      rotationTargetKeyframeIds,
      currentRotationInterpolation,
    });
  }, [getContextMenuTargets, onSelectKeyframe, selectedKeyframeIds]);

  const handleDoubleClick = useCallback((e: React.MouseEvent) => {
    if (e.button !== 0) return;
    e.preventDefault();
    e.stopPropagation();
    setDragState(null);
    onToggleCurveExpanded(trackId, property);
  }, [onToggleCurveExpanded, trackId, property]);

  // Close context menu on click outside
  useEffect(() => {
    if (!contextMenu) return;

    const handleClick = () => setContextMenu(null);
    window.addEventListener('click', handleClick);
    return () => window.removeEventListener('click', handleClick);
  }, [contextMenu]);

  // Handle easing selection
  const handleEasingSelect = useCallback((easing: EasingType) => {
    if (contextMenu) {
      useTimelineStore.getState().applyKeyframeEasingCurve(contextMenu.targetKeyframeIds, null, easing);
      setContextMenu(null);
    }
  }, [contextMenu]);

  const handleEasingPresetSelect = useCallback((preset: KeyframeEasingPresetId) => {
    if (contextMenu) {
      useTimelineStore.getState().applyKeyframeEasingCurve(contextMenu.targetKeyframeIds, KEYFRAME_EASING_PRESETS[preset].points);
      setContextMenu(null);
    }
  }, [contextMenu]);

  const handleRotationInterpolationSelect = useCallback((rotationInterpolation: RotationInterpolationMode) => {
    if (contextMenu) {
      useTimelineStore.getState().updateKeyframes(contextMenu.rotationTargetKeyframeIds, { rotationInterpolation });
      setContextMenu(null);
    }
  }, [contextMenu]);

  const handleDeleteKeyframes = useCallback(() => {
    if (!contextMenu) return;
    onDeleteKeyframes(contextMenu.deleteKeyframeIds);
    setContextMenu(null);
  }, [contextMenu, onDeleteKeyframes]);

  const visibleMarkers = visibleKeyframeMarkers(allKeyframes,
    item => timeToPixel(getEffectiveClipStartTime(item.clip) + item.kf.time), scrollX, viewportWidth);
  return (
    <>
      {isDenseKeyframeRow ? <DenseKeyframeCanvas left={scrollX} width={viewportWidth} highlighted={isRowHovered}
        markers={visibleMarkers.map(item => ({
          x: timeToPixel(getEffectiveClipStartTime(item.clip) + item.kf.time), id: item.kf.id, data: item,
          selected: selectedKeyframeIds.has(item.kf.id), dragging: dragState?.keyframeId === item.kf.id,
          bypassed: isClipKeyframeBypassed(item.clip, item.kf),
          stateChange: Boolean(parseVectorAnimationStateProperty(item.kf.property)),
          title: [
            t('{property}: {value} @ {time}s', {
              property,
              value: item.kf.value.toFixed(3),
              time: (getEffectiveClipStartTime(item.clip) + item.kf.time).toFixed(3),
            }),
            t('Easing: {easing}', { easing: item.kf.easing }),
            ...(isClipKeyframeBypassed(item.clip, item.kf) ? [t('Stabilization bypassed · not applied')] : []),
            t('Drag to move; right-click for options; double-click for Graph'),
          ].join('\n'),
        }))}
        onDown={(event, item) => handleMouseDown(event, item.kf, item.clip)}
        onContext={(event, item) => handleContextMenu(event, item.kf)} onDoubleClick={handleDoubleClick}
        onHover={hovered => onKeyframeRowHover?.(trackId, property, hovered)}
      /> : visibleMarkers.map(({ kf, clip }) => {
        // Calculate position directly in render to use latest clipDrag state
        const effectiveStartTime = getEffectiveClipStartTime(clip);
        const absTime = effectiveStartTime + kf.time;
        const xPos = timeToPixel(absTime);
        const isSelected = selectedKeyframeIds.has(kf.id);
        const isDragging = dragState?.keyframeId === kf.id;
        const bypassed = isClipKeyframeBypassed(clip, kf);
        const easing = normalizeEasingType(kf.easing, 'linear');
        const isStateChange = Boolean(parseVectorAnimationStateProperty(kf.property));
        const rotationPathDisplayMode = getRotationPathDisplayMode(kf, clip);
        const rotationPathLabel = rotationPathDisplayMode === 'continuous'
          ? 'C'
          : rotationPathDisplayMode === 'shortest'
            ? 'S'
            : null;
        const rotationTitle = rotationPathDisplayMode === 'shortest'
          ? t('Rotation path: Shortest Path')
          : rotationPathDisplayMode
            ? t('Rotation path: Continuous / Orbit')
            : null;
        const keyframeTitle = [
          t('{property}: {value} @ {time}s', { property, value: kf.value.toFixed(3), time: absTime.toFixed(2) }),
          t('Easing: {easing}', { easing }),
          ...(rotationTitle ? [rotationTitle] : []),
          ...(bypassed ? [t('Stabilization bypassed · not applied')] : []),
          t('Drag to move (Shift snaps to clip keyframes)'),
          t('Double-click to open Graph'),
          t('Right-click to change segment options'),
        ].join('\n');

        return (
          <div
            key={kf.id}
            className={`keyframe-diamond easing-${easing} ${bypassed ? 'bypassed' : ''} ${rotationPathDisplayMode ? `rotation-path-${rotationPathDisplayMode}` : ''} ${isSelected ? 'selected' : ''} ${isDragging ? 'dragging' : ''} ${isRowHovered ? 'row-highlighted' : ''} ${isStateChange ? 'state-change' : ''} ${aiAnimatedKeyframes.has(kf.id) ? 'ai-keyframe-added' : ''}`}
            style={{ left: `${xPos}px` }}
            data-keyframe-id={kf.id}
            onMouseDown={(e) => handleMouseDown(e, kf, clip)}
            onDoubleClick={handleDoubleClick}
            onMouseEnter={() => onKeyframeRowHover?.(trackId, property, true)}
            onMouseLeave={() => onKeyframeRowHover?.(trackId, property, false)}
            onContextMenu={(e) => handleContextMenu(e, kf)}
            title={keyframeTitle}
          >
            {rotationPathLabel && (
              <span className="keyframe-rotation-path-label" aria-hidden="true">
                {rotationPathLabel}
              </span>
            )}
          </div>
        );
      })}

      {/* Context Menu for easing selection - rendered via portal to avoid transform issues */}
      {contextMenu && createPortal(
        <div
          ref={contextMenuRef}
          className="keyframe-context-menu"
          style={{
            position: 'fixed',
            left: contextMenuPosition?.x ?? contextMenu.x,
            top: contextMenuPosition?.y ?? contextMenu.y,
            zIndex: 10000,
          }}
          onMouseDown={(e) => {
            e.preventDefault();
            e.stopPropagation();
          }}
          onClick={(e) => e.stopPropagation()}
          onContextMenu={(e) => {
            e.preventDefault();
            e.stopPropagation();
          }}
        >
          <div className="context-menu-title">
            {contextMenu.targetKeyframeIds.length > 1 ? t('Easing (Multiple)') : t('Easing')}
          </div>
          {EASING_OPTIONS.map((option) => (
            <div
              key={option.value}
              className={`context-menu-item ${contextMenu.currentEasing === option.value ? 'active' : ''}`}
              onMouseDown={(e) => {
                e.preventDefault();
                e.stopPropagation();
              }}
              onClick={() => handleEasingSelect(option.value)}
            >
              {t(option.label)}
              {contextMenu.currentEasing === option.value && <span className="checkmark">&#10003;</span>}
            </div>
          ))}
          <div className="context-menu-subtitle">{t('Motion Curves')}</div>
          {KEYFRAME_EASING_PRESET_IDS.map((preset) => (
            <div
              key={preset}
              className="context-menu-item"
              onMouseDown={(e) => {
                e.preventDefault();
                e.stopPropagation();
              }}
              onClick={() => handleEasingPresetSelect(preset)}
            >
              {t(KEYFRAME_EASING_PRESETS[preset].label)}
            </div>
          ))}
          {contextMenu.rotationTargetKeyframeIds.length > 0 && (
            <>
              <div className="context-menu-subtitle">{t('Rotation Path')}</div>
              {ROTATION_INTERPOLATION_OPTIONS.map((option) => (
                <div
                  key={option.value}
                  className={`context-menu-item ${contextMenu.currentRotationInterpolation === option.value ? 'active' : ''}`}
                  onMouseDown={(e) => {
                    e.preventDefault();
                    e.stopPropagation();
                  }}
                  onClick={() => handleRotationInterpolationSelect(option.value)}
                >
                  {t(option.label)}
                  {contextMenu.currentRotationInterpolation === option.value && <span className="checkmark">&#10003;</span>}
                </div>
              ))}
            </>
          )}
          <div className="context-menu-divider" />
          <div
            className="context-menu-item danger"
            onMouseDown={(e) => {
              e.preventDefault();
              e.stopPropagation();
            }}
            onClick={handleDeleteKeyframes}
          >
            {contextMenu.deleteKeyframeIds.length > 1 ? t('Delete Keyframes') : t('Delete Keyframe')}
          </div>
        </div>,
        document.body
      )}
    </>
  );
}

// Playback updates the parent Timeline many times per second. Keyframe rows only
// need to render when one of their own props changes; clipDrag still changes its
// prop reference and therefore remains immediate while dragging.
export const TimelineKeyframes = memo(TimelineKeyframesComponent);
