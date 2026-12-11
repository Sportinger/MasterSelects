// Transition overlay elements (junction highlight + existing transitions)

import { useMemo } from 'react';
import type { KeyboardEvent, MouseEvent, PointerEvent as ReactPointerEvent } from 'react';
import type { TimelineClip, TimelineTrack } from '../../../types';
import { useTimelineStore } from '../../../stores/timeline';
import { useMediaStore, type MediaFile } from '../../../stores/mediaStore';
import { getRuntimeTransition } from '../../../transitions';
import { DEFAULT_TRANSITION_PLACEMENT, planTransition } from '../../../stores/timeline/editOperations/transitionPlanner';
import { buildTransitionToolPreviewGhostRanges } from '../../../stores/timeline/editOperations/transitionToolPreview';
import { createTransitionMediaDurationResolver } from '../../../stores/timeline/editOperations/transitionMediaDurationResolver';
import { useTransitionCompositionOpen } from '../hooks/useTransitionCompositionOpen';
import {
  clampTransitionDuration,
  getDurationSnapTargets,
  getOffsetSnapTargets,
  getOtherTransitionSnapTimes,
  getTransitionHandleSnapLimits,
  getTransitionSnapThresholdSeconds,
  snapTransitionToTargets,
} from '../utils/transitionOverlaySnapping';
import { t as translate, msg } from '../../../i18n';

interface TransitionOverlaysProps {
  activeJunction: { trackId: string; junctionTime: number } | null;
  clips: TimelineClip[];
  tracks: TimelineTrack[];
  timeToPixel: (time: number) => number;
  isTrackExpanded: (trackId: string) => boolean;
  getExpandedTrackHeight: (trackId: string, baseHeight: number) => number;
  getTrackBaseHeight?: (track: TimelineTrack) => number;
  getTrackHeight?: (track: TimelineTrack) => number;
}

const TRANSITION_DRAG_ACTIVATION_PX = 2;
const EMPTY_MEDIA_FILES: readonly MediaFile[] = [];
export function TransitionOverlays({
  activeJunction,
  clips,
  tracks,
  timeToPixel,
  isTrackExpanded,
  getExpandedTrackHeight,
  getTrackBaseHeight,
  getTrackHeight,
}: TransitionOverlaysProps) {
  const selectTransitionProperties = useTimelineStore(state => state.selectTransitionProperties);
  const propertiesSelection = useTimelineStore(state => state.propertiesSelection);
  const applyTimelineEditOperation = useTimelineStore(state => state.applyTimelineEditOperation);
  const setTimelineToolPreview = useTimelineStore(state => state.setTimelineToolPreview);
  const editPreview = useTimelineStore(state => state.transitionEditPreview);
  const setTransitionEditPreview = useTimelineStore(state => state.setTransitionEditPreview);
  const openTransitionComposition = useTransitionCompositionOpen();
  const mediaFilesStoreValue = useMediaStore(state => Array.isArray(state.files) ? state.files : []);
  const mediaFiles = Array.isArray(mediaFilesStoreValue) ? mediaFilesStoreValue : EMPTY_MEDIA_FILES;
  const getMediaDuration = useMemo(() => createTransitionMediaDurationResolver(mediaFiles), [mediaFiles]);
  const resolveTrackHeight = (track: TimelineTrack) => getTrackHeight
    ? getTrackHeight(track)
    : isTrackExpanded(track.id)
      ? getExpandedTrackHeight(track.id, track.height)
      : track.height;
  const resolveClipLaneHeight = (track: TimelineTrack) => getTrackBaseHeight
    ? getTrackBaseHeight(track)
    : track.height;
  const getTrackTop = (track: TimelineTrack) => {
    const trackIndex = tracks.indexOf(track);
    return tracks
      .slice(0, trackIndex)
      .reduce((sum, candidate) => sum + resolveTrackHeight(candidate), 0);
  };
  const startTransitionResize = (
    event: ReactPointerEvent<HTMLDivElement>,
    resizeEdge: 'start' | 'end',
    clipA: TimelineClip,
    clipB: TimelineClip,
    minDuration: number,
  ) => {
    const transition = clipA.transitionOut;
    if (!transition) return;

    const pixelsPerSecond = Math.abs(timeToPixel(1) - timeToPixel(0));
    if (!Number.isFinite(pixelsPerSecond) || pixelsPerSecond <= 0) return;

    event.preventDefault();
    event.stopPropagation();

    const target = event.currentTarget;
    const pointerId = event.pointerId;
    const startClientX = event.clientX;
    let hasDragged = false;
    const startDuration = transition.duration;
    const startOffset = transition.offset ?? 0;
    const junctionTime = clipA.startTime + clipA.duration;
    const snapThresholdSeconds = getTransitionSnapThresholdSeconds(pixelsPerSecond);
    const snapLimits = getTransitionHandleSnapLimits(
      clipA,
      clipB,
      transition.type,
      startDuration,
      junctionTime,
      getMediaDuration,
    );
    const otherTransitionSnapTimes = getOtherTransitionSnapTimes({
      clips,
      currentTransitionId: transition.id,
      getMediaDuration,
    });
    const durationSnapTargets = getDurationSnapTargets(
      startOffset,
      minDuration,
      snapLimits,
      junctionTime,
      resizeEdge,
      otherTransitionSnapTimes,
    );
    const snapDuration = (duration: number) => snapTransitionToTargets(
      clampTransitionDuration(duration, minDuration),
      durationSnapTargets,
      snapThresholdSeconds * 2,
    );
    const getDurationFromClientX = (clientX: number) => {
      const deltaSeconds = (clientX - startClientX) / pixelsPerSecond;
      return snapDuration(
        resizeEdge === 'start'
          ? startDuration - deltaSeconds * 2
          : startDuration + deltaSeconds * 2,
      );
    };
    // Resizing sets a new length: preview it clamped to the kind's maximum, as the commit will be.
    const showResizePreview = (duration: number, limitToMaxDuration = true): number => {
      const plan = planTransition({
        outgoingClip: clipA,
        incomingClip: clipB,
        transitionType: transition.type,
        requestedDuration: duration,
        limitToMaxDuration,
        params: transition.params,
        placement: DEFAULT_TRANSITION_PLACEMENT,
        edgePolicy: 'hold',
        junctionTime,
        bodyOffset: startOffset,
        getMediaDuration,
      });
      if (!plan) return duration;

      const idPrefix = `transition-resize-preview:${transition.id}`;
      setTimelineToolPreview({
        toolId: 'select',
        plane: 'section-scrolled',
        trackId: clipA.trackId,
        trackIds: [clipA.trackId],
        time: junctionTime,
        startTime: plan.bodyStart,
        endTime: plan.bodyEnd,
        label: transition.type,
        ghostRanges: buildTransitionToolPreviewGhostRanges(plan, idPrefix, transition.type),
        zIndex: 16,
      });
      return plan.resolvedDuration;
    };

    selectTransitionProperties(clipA.id, 'out', transition.id);
    setTransitionEditPreview({
      clipId: clipA.id,
      edge: 'out',
      transitionId: transition.id,
      duration: startDuration,
      offset: startOffset,
    });
    // A click without a drag changes nothing, so show the stored length as it is.
    showResizePreview(startDuration, false);
    target.setPointerCapture(pointerId);

    const cleanup = () => {
      window.removeEventListener('pointermove', handlePointerMove);
      window.removeEventListener('pointerup', handlePointerUp);
      window.removeEventListener('pointercancel', handlePointerCancel);
      if (target.hasPointerCapture(pointerId)) {
        target.releasePointerCapture(pointerId);
      }
    };
    const finishResize = (requestedDuration: number | null) => {
      cleanup();
      setTimelineToolPreview(null);
      if (!hasDragged || requestedDuration === null || Math.abs(requestedDuration - startDuration) < 0.001) {
        setTransitionEditPreview(null);
        return;
      }

      const operationId = `transition-resize:${transition.id}:${Date.now()}`;
      applyTimelineEditOperation({
        id: operationId,
        type: 'transition-update-duration',
        transactionId: operationId,
        historyBatchId: operationId,
        source: 'ui',
        clipId: clipA.id,
        edge: 'out',
        transitionId: transition.id,
        requestedDuration,
      }, {
        source: 'ui',
        historyLabel: msg('Resize transition'),
      });
      setTransitionEditPreview(null);
    };
    const handlePointerMove = (moveEvent: PointerEvent) => {
      if (!hasDragged && Math.abs(moveEvent.clientX - startClientX) < TRANSITION_DRAG_ACTIVATION_PX) {
        return;
      }
      hasDragged = true;
      const duration = showResizePreview(getDurationFromClientX(moveEvent.clientX));
      setTransitionEditPreview({
        clipId: clipA.id,
        edge: 'out',
        transitionId: transition.id,
        duration,
        offset: startOffset,
      });
    };
    const handlePointerUp = (upEvent: PointerEvent) => {
      finishResize(getDurationFromClientX(upEvent.clientX));
    };
    const handlePointerCancel = () => {
      finishResize(null);
    };

    window.addEventListener('pointermove', handlePointerMove);
    window.addEventListener('pointerup', handlePointerUp);
    window.addEventListener('pointercancel', handlePointerCancel);
  };
  const startTransitionMove = (
    event: ReactPointerEvent<HTMLDivElement>,
    clipA: TimelineClip,
    clipB: TimelineClip,
  ) => {
    const transition = clipA.transitionOut;
    if (!transition) return;

    const pixelsPerSecond = Math.abs(timeToPixel(1) - timeToPixel(0));
    if (!Number.isFinite(pixelsPerSecond) || pixelsPerSecond <= 0) return;

    const startClientX = event.clientX;
    let hasDragged = false;
    const startOffset = transition.offset ?? 0;
    const junctionTime = clipA.startTime + clipA.duration;
    const snapThresholdSeconds = getTransitionSnapThresholdSeconds(pixelsPerSecond);
    const snapLimits = getTransitionHandleSnapLimits(
      clipA,
      clipB,
      transition.type,
      transition.duration,
      junctionTime,
      getMediaDuration,
    );
    const otherTransitionSnapTimes = getOtherTransitionSnapTimes({
      clips,
      currentTransitionId: transition.id,
      getMediaDuration,
    });
    const offsetSnapTargets = getOffsetSnapTargets(
      transition.duration,
      snapLimits,
      junctionTime,
      otherTransitionSnapTimes,
    );
    const getOffsetFromClientX = (clientX: number) => {
      const offset = startOffset + ((clientX - startClientX) / pixelsPerSecond);
      return snapTransitionToTargets(offset, offsetSnapTargets, snapThresholdSeconds);
    };
    const showMovePreview = (offset: number) => {
      const plan = planTransition({
        outgoingClip: clipA,
        incomingClip: clipB,
        transitionType: transition.type,
        requestedDuration: transition.duration,
        params: transition.params,
        placement: DEFAULT_TRANSITION_PLACEMENT,
        edgePolicy: 'hold',
        junctionTime,
        bodyOffset: offset,
        getMediaDuration,
      });
      if (!plan) return;

      const idPrefix = `transition-move-preview:${transition.id}`;
      setTimelineToolPreview({
        toolId: 'select',
        plane: 'section-scrolled',
        trackId: clipA.trackId,
        trackIds: [clipA.trackId],
        time: junctionTime,
        startTime: plan.bodyStart,
        endTime: plan.bodyEnd,
        label: transition.type,
        ghostRanges: buildTransitionToolPreviewGhostRanges(plan, idPrefix, transition.type),
        zIndex: 16,
      });
    };

    const cleanup = () => {
      window.removeEventListener('pointermove', handlePointerMove);
      window.removeEventListener('pointerup', handlePointerUp);
      window.removeEventListener('pointercancel', handlePointerCancel);
    };
    const finishMove = (requestedOffset: number | null) => {
      cleanup();
      if (!hasDragged) return;

      setTimelineToolPreview(null);
      if (requestedOffset === null || Math.abs(requestedOffset - startOffset) < 0.001) {
        setTransitionEditPreview(null);
        return;
      }

      const operationId = `transition-move:${transition.id}:${Date.now()}`;
      applyTimelineEditOperation({
        id: operationId,
        type: 'transition-update-offset',
        transactionId: operationId,
        historyBatchId: operationId,
        source: 'ui',
        clipId: clipA.id,
        edge: 'out',
        transitionId: transition.id,
        requestedOffset,
      }, {
        source: 'ui',
        historyLabel: msg('Move transition'),
      });
      setTransitionEditPreview(null);
    };
    const handlePointerMove = (moveEvent: PointerEvent) => {
      if (!hasDragged && Math.abs(moveEvent.clientX - startClientX) < TRANSITION_DRAG_ACTIVATION_PX) {
        return;
      }
      if (!hasDragged) {
        hasDragged = true;
        selectTransitionProperties(clipA.id, 'out', transition.id);
      }
      if (moveEvent.cancelable) moveEvent.preventDefault();
      const offset = getOffsetFromClientX(moveEvent.clientX);
      setTransitionEditPreview({
        clipId: clipA.id,
        edge: 'out',
        transitionId: transition.id,
        duration: transition.duration,
        offset,
      });
      showMovePreview(offset);
    };
    const handlePointerUp = (upEvent: PointerEvent) => {
      finishMove(getOffsetFromClientX(upEvent.clientX));
    };
    const handlePointerCancel = () => {
      finishMove(null);
    };

    window.addEventListener('pointermove', handlePointerMove);
    window.addEventListener('pointerup', handlePointerUp);
    window.addEventListener('pointercancel', handlePointerCancel);
  };

  return (
    <>
      {/* Junction highlight for transition drop */}
      {activeJunction && (() => {
        const track = tracks.find(candidate => candidate.id === activeJunction.trackId);
        if (!track) return null;

        const trackTop = getTrackTop(track);
        const clipLaneHeight = resolveClipLaneHeight(track);

        return (
          <div
            className="transition-junction-highlight"
            style={{
              position: 'absolute',
              left: timeToPixel(activeJunction.junctionTime) - 15,
              width: 30,
              top: trackTop + 4,
              height: Math.max(1, clipLaneHeight - 8),
              background: 'linear-gradient(90deg, transparent, rgba(59, 130, 246, 0.4), transparent)',
              pointerEvents: 'none',
              zIndex: 30,
            }}
          >
            <div
              style={{
                position: 'absolute',
                left: '50%',
                top: '50%',
                transform: 'translate(-50%, -50%)',
                background: '#3b82f6',
                color: 'white',
                padding: '4px 10px',
                borderRadius: 4,
                fontSize: 11,
                fontWeight: 500,
                whiteSpace: 'nowrap',
                boxShadow: '0 2px 8px rgba(0,0,0,0.3)',
              }}
            >
              {translate('Drop transition')}
            </div>
          </div>
        );
      })()}

      {/* Render existing transitions as junction elements */}
      {clips.filter(c => c.transitionOut).map(clipA => {
        const clipB = clips.find(c => c.id === clipA.transitionOut?.linkedClipId);
        if (!clipB || !clipA.transitionOut) return null;

        const track = tracks.find(t => t.id === clipA.trackId);
        if (!track) return null;

        // Calculate track position
        const trackTop = getTrackTop(track);
        const clipLaneHeight = resolveClipLaneHeight(track);

        const transitionDefinition = getRuntimeTransition(clipA.transitionOut.type);
        const transitionName = transitionDefinition?.name ? translate(transitionDefinition.name) : clipA.transitionOut.type;
        const displayDuration = editPreview?.transitionId === clipA.transitionOut.id
          ? editPreview.duration
          : clipA.transitionOut.duration;
        const displayOffset = editPreview?.transitionId === clipA.transitionOut.id
          ? editPreview.offset
          : clipA.transitionOut.offset ?? 0;
        const transitionEnd = clipA.startTime + clipA.duration;
        const plan = planTransition({
          outgoingClip: clipA,
          incomingClip: clipB,
          transitionType: clipA.transitionOut.type,
          requestedDuration: displayDuration,
          params: clipA.transitionOut.params,
          placement: DEFAULT_TRANSITION_PLACEMENT,
          edgePolicy: 'hold',
          junctionTime: transitionEnd,
          bodyOffset: displayOffset,
          getMediaDuration,
        });
        const transitionStart = plan?.bodyStart ?? transitionEnd - (displayDuration * 0.5);
        const bodyEnd = plan?.bodyEnd ?? transitionEnd + (displayDuration * 0.5);
        const transitionLeft = timeToPixel(transitionStart);
        const transitionWidth = timeToPixel(bodyEnd) - transitionLeft;
        const displayedTransitionWidth = Math.max(transitionWidth, 20);
        // Keep the minimum-size visual centered on the real transition range.
        // Otherwise, zooming out grows the overlay only to the right and makes
        // the transition appear to drift away from its timeline position.
        const displayedTransitionLeft = transitionLeft - ((displayedTransitionWidth - transitionWidth) / 2);
        const transitionLabelFontSize = Math.max(
          10,
          Math.min(
            22,
            Math.max(10, clipLaneHeight - 14),
            Math.max(10, (displayedTransitionWidth - 18) / Math.max(transitionName.length * 0.58, 1)),
          ),
        );
        const isSelected = propertiesSelection?.kind === 'transition' &&
          propertiesSelection.clipId === clipA.id &&
          propertiesSelection.edge === 'out' &&
          propertiesSelection.transitionId === clipA.transitionOut.id;
        const handleSelect = (event: MouseEvent | KeyboardEvent) => {
          event.stopPropagation();
          selectTransitionProperties(clipA.id, 'out', clipA.transitionOut!.id);
        };

        return (
          <div
            key={clipA.transitionOut.id}
            className={`timeline-transition ${isSelected ? 'selected' : ''}`}
            role="button"
            tabIndex={0}
            title={translate('{name} {duration}s offset {offset}s', { name: transitionName, duration: displayDuration.toFixed(2), offset: displayOffset.toFixed(2) })}
            onMouseDown={(event) => event.stopPropagation()}
            onClick={handleSelect}
            onDoubleClick={(event) => {
              event.preventDefault();
              event.stopPropagation();
              openTransitionComposition(clipA.id, clipA.transitionOut!.id);
            }}
            onKeyDown={(event) => {
              if (event.key === 'Enter' || event.key === ' ') {
                handleSelect(event);
              }
            }}
            style={{
              position: 'absolute',
              left: displayedTransitionLeft,
              top: trackTop,
              width: displayedTransitionWidth,
              height: clipLaneHeight,
              pointerEvents: 'auto',
              zIndex: 50,
              cursor: 'pointer',
            }}
          >
            {/* Transition visual */}
            <div
              style={{
                position: 'absolute',
                inset: 4,
                background: isSelected
                  ? 'linear-gradient(90deg, rgba(74, 158, 255, 0.68), rgba(255, 107, 74, 0.62))'
                  : 'linear-gradient(90deg, rgba(74, 158, 255, 0.54), rgba(255, 107, 74, 0.5))',
                borderRadius: 4,
                border: isSelected ? '1px solid rgba(255,255,255,0.86)' : '1px solid rgba(255,255,255,0.38)',
                boxShadow: isSelected
                  ? '0 0 0 1px rgba(59,130,246,0.78), 0 0 14px rgba(59,130,246,0.42)'
                  : '0 0 10px rgba(15,23,42,0.34)',
                opacity: 0.8,
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                cursor: editPreview?.transitionId === clipA.transitionOut.id ? 'grabbing' : 'grab',
              }}
              onPointerDown={(event) => startTransitionMove(event, clipA, clipB)}
            >
              <div
                className="timeline-transition-resize-handle start"
                title={translate('Resize transition start')}
                aria-label={translate('Resize transition start')}
                onPointerDown={(event) => startTransitionResize(
                  event,
                  'start',
                  clipA,
                  clipB,
                  transitionDefinition?.minDuration ?? 0.05,
                )}
                style={{
                  position: 'absolute',
                  left: -2,
                  top: 3,
                  bottom: 3,
                  width: 8,
                  borderRadius: 2,
                  background: isSelected ? 'rgba(255,255,255,0.8)' : 'rgba(255,255,255,0.35)',
                  cursor: 'ew-resize',
                }}
              />
              <div
                className="timeline-transition-resize-handle end"
                title={translate('Resize transition end')}
                aria-label={translate('Resize transition end')}
                onPointerDown={(event) => startTransitionResize(
                  event,
                  'end',
                  clipA,
                  clipB,
                  transitionDefinition?.minDuration ?? 0.05,
                )}
                style={{
                  position: 'absolute',
                  right: -2,
                  top: 3,
                  bottom: 3,
                  width: 8,
                  borderRadius: 2,
                  background: isSelected ? 'rgba(255,255,255,0.8)' : 'rgba(255,255,255,0.35)',
                  cursor: 'ew-resize',
                }}
              />
              <span
                style={{
                  position: 'absolute',
                  left: 10,
                  right: 10,
                  top: '50%',
                  transform: 'translateY(-50%)',
                  overflow: 'hidden',
                  textOverflow: 'ellipsis',
                  whiteSpace: 'nowrap',
                  fontSize: transitionLabelFontSize,
                  fontWeight: 750,
                  lineHeight: 1,
                  color: 'rgba(255,255,255,0.94)',
                  textAlign: 'center',
                  textShadow: '0 1px 3px rgba(0,0,0,0.78)',
                  pointerEvents: 'none',
                }}
              >
                {transitionName}
              </span>
            </div>
          </div>
        );
      })}
    </>
  );
}
