// TimelineHeader component - Track headers (left side)
import { memo, type CSSProperties, useEffect, useRef, useState } from 'react';
import { useTimelineStore } from '../../stores/timeline';
import {
  TimelineHeaderAudioSummaryMeter,
  TimelineHeaderMixerMainControls,
  TimelineHeaderMixerTypeBadge,
} from './components/TimelineHeaderAudioControls';
import { TimelineHeaderActions } from './components/TimelineHeaderActions';
import { TimelineHeaderPropertyLabels } from './components/TimelineHeaderPropertyLabels';
import {
  formatAudioTrackPan,
  formatAudioTrackVolumeDb,
  getAudioTrackHeaderDensity,
} from './utils/audioTrackHeaderDensity';
import { useTimelineHeaderAudioPopoverState } from './hooks/useTimelineHeaderAudioPopoverState';
import { useTimelineHeaderResolvePresentation } from './hooks/useTimelineHeaderResolvePresentation';
import { useTrackReorderDrag, trackReorderSection } from './hooks/useTrackReorderDrag';
import { TrackReorderGrip } from './TrackReorderGrip';
import { useTimelineOverLayout } from './hooks/useTimelineOverLayout';
import { resolveTimelineHeaderPropertySelection, type TimelineHeaderComponentProps } from './utils/timelineHeaderPropertySelection';
import { t } from '../../i18n';

function TimelineHeaderComponent({
  track,
  tracks, trackGroupPresentation,
  isDimmed,
  isExpanded,
  baseHeight,
  dynamicHeight,
  hasKeyframes,
  selectedClipIds,
  clips,
  playheadPosition,
  propertySelection,
  onToggleExpand,
  onToggleSolo,
  onToggleLocked,
  onToggleMuted,
  onToggleVisible,
  onRenameTrack,
  onContextMenu,
  onWheel,
  onResizeStart,
  isResizeActive = false,
  clipKeyframes,
  getInterpolatedTransform,
  getInterpolatedEffects,
  addKeyframe,
  setPlayheadPosition,
  setPropertyValue,
  expandedCurveProperties,
  onToggleCurveExpanded,
  hoveredKeyframeRow,
  onKeyframeRowHover,
  audioLayerAdvancedMode = true,
  showCollapsedAudioSummaryMeter = false,
}: TimelineHeaderComponentProps) {
  const { onReorderPointerDown, onHoldPointerDown } = useTrackReorderDrag(track);
  const { selectedTrackClip, propertyClipKeyframes, playheadPositionOverride } = resolveTimelineHeaderPropertySelection(
    track.id, propertySelection, clips, selectedClipIds, clipKeyframes, playheadPosition,
  );
  const effectiveMuted = track.audioState?.muted ?? track.muted;
  const effectiveSolo = track.audioState?.solo ?? track.solo;
  const trackRecordArm = track.audioState?.recordArm === true;
  const trackInputMonitor = track.audioState?.inputMonitor === true;
  const trackVolumeDb = track.audioState?.volumeDb ?? 0;
  const trackPan = track.audioState?.pan ?? 0;
  const trackVolumeLabel = formatAudioTrackVolumeDb(trackVolumeDb);
  const trackPanLabel = formatAudioTrackPan(trackPan);
  const trackVolumeUnit = Math.max(0, Math.min(1, (trackVolumeDb + 60) / 78));
  const isAudioTrack = track.type === 'audio';
  const isMidiTrack = track.type === 'midi';
  const isMixerTrack = isAudioTrack || isMidiTrack || track.type === 'score'; // score: MIDI strip without instrument
  const audioHeaderDensity = isMixerTrack
    ? getAudioTrackHeaderDensity(baseHeight)
    : null;
  const isMutedTrack = isMixerTrack && effectiveMuted;
  const isHiddenTrack = track.type === 'video' && track.visible === false;
  const showAudioSummaryMeter = isAudioTrack && audioLayerAdvancedMode && showCollapsedAudioSummaryMeter;
  const showAdvancedAudioControls = isMixerTrack && audioLayerAdvancedMode && !showCollapsedAudioSummaryMeter;
  const audioHeaderControlScale = showAdvancedAudioControls && audioHeaderDensity === 'full'
    ? Math.max(0.78, Math.min(1, baseHeight / 96))
    : 1;
  const audioHeaderFaderScale = showAdvancedAudioControls && audioHeaderDensity !== 'condensed'
    ? Math.max(0, Math.min(1, baseHeight / 96))
    : 1;
  const showAudioTrackVolumeFader = showAdvancedAudioControls && audioHeaderDensity === 'full';
  const trackTypeIndex = tracks
    .filter((timelineTrack) => timelineTrack.type === track.type)
    .findIndex((timelineTrack) => timelineTrack.id === track.id);
  const showTimelineTrackColor = audioLayerAdvancedMode !== false;
  const targetTrackId = useTimelineStore(state => state.targetTrackIdByType[track.type]);
  const { isResolvePrimaryTargetFallback, resolveTrackCode, trackColor } =
    useTimelineHeaderResolvePresentation({
      showTimelineTrackColor, targetTrackId, track, tracks, trackTypeIndex,
    });
  const defaultTintClass = (isMidiTrack || track.type === 'score') && (!track.labelColor || track.labelColor === 'none') ? `${track.type}-default-tint` : '';
  const trackHeaderStyle = {
    height: dynamicHeight,
    '--track-color': trackColor, ...trackGroupPresentation?.style,
    ...(isMixerTrack ? {
      '--audio-strip-control-scale': audioHeaderControlScale.toFixed(3),
      '--audio-strip-fader-scale': audioHeaderFaderScale.toFixed(3),
    } : {}),
  } as CSSProperties & {
    '--track-color'?: string;
    '--audio-strip-control-scale'?: string;
    '--audio-strip-fader-scale'?: string;
  };
  const propertiesSelection = useTimelineStore(state => state.propertiesSelection);
  const setTargetTrack = useTimelineStore(state => state.setTargetTrack);
  const isTargeted = targetTrackId === track.id;
  const isPropertiesSelected = propertiesSelection?.kind === 'track' && propertiesSelection.trackId === track.id;
  const audioPopoverState = useTimelineHeaderAudioPopoverState();
  const [isEditing, setIsEditing] = useState(false);
  const [editValue, setEditValue] = useState(track.name);
  const [mobileActionsOpen, setMobileActionsOpen] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);
  const { isMediumMobileTimelineLayout, isMobileTimelineLayout } = useTimelineOverLayout();
  const useMobileActionBubble = isMobileTimelineLayout && !isMediumMobileTimelineLayout;
  const showMobileSecondRow = useMobileActionBubble && baseHeight >= 48;

  useEffect(() => {
    if (isEditing && inputRef.current) {
      inputRef.current.focus();
      inputRef.current.select();
    }
  }, [isEditing]);

  useEffect(() => {
    if (!showMobileSecondRow) setMobileActionsOpen(false);
  }, [showMobileSecondRow]);

  // Collapsing the bubble (Escape, outside tap) must not strand an audio
  // FX/sends popover open inside the hidden inert drawer.
  const closeAudioPopovers = audioPopoverState.closeAudioPopovers;
  useEffect(() => {
    if (!mobileActionsOpen) closeAudioPopovers();
  }, [mobileActionsOpen, closeAudioPopovers]);

  const startNameEdit = () => {
    setEditValue(track.name);
    setIsEditing(true);
  };

  const handleNameDoubleClick = (e: React.MouseEvent) => {
    e.stopPropagation();
    startNameEdit();
  };

  const handleFinishEdit = () => {
    const trimmed = editValue.trim();
    if (trimmed && trimmed !== track.name) {
      onRenameTrack(trimmed);
    }
    setIsEditing(false);
  };

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'Enter') {
      handleFinishEdit();
    } else if (e.key === 'Escape') {
      setIsEditing(false);
      setEditValue(track.name);
    }
  };

  const handleHeaderClick = (e: React.MouseEvent) => {
    if (isEditing) return;
    // Bail only on real interactive controls, not the `.track-controls` grid
    // container whose empty cells/gaps (e.g. right of FX) must still select. #280
    if ((e.target as HTMLElement).closest('button, input, select, .audio-track-faders, .audio-track-popover')) return;
    setTargetTrack(track.id);
    if (isMixerTrack) {
      useTimelineStore.getState().selectTrackProperties(track.id);
    }
  };

  return (
    <div
      className={`track-header ${track.type} ${isMixerTrack ? 'mixer' : ''} ${defaultTintClass} ${isDimmed ? 'dimmed' : ''} ${
        isExpanded ? 'expanded' : ''
      } ${track.locked ? 'locked' : ''} ${
        isMutedTrack ? 'track-muted' : ''
      } ${
        isHiddenTrack ? 'track-hidden' : ''
      } ${
        audioHeaderDensity ? `audio-strip-${audioHeaderDensity}` : ''
      } ${isMixerTrack ? (audioLayerAdvancedMode ? 'audio-layer-advanced' : 'audio-layer-basic') : ''} ${
        showAdvancedAudioControls && (audioPopoverState.audioFxOpen || audioPopoverState.audioSendsOpen) ? 'popover-open' : ''
      } ${
        showAudioSummaryMeter ? 'audio-summary-meter-visible' : ''
      } ${
        isResizeActive ? 'resizing' : ''
      } ${
        isTargeted ? 'targeted' : ''
      } ${
        isResolvePrimaryTargetFallback ? 'resolve-primary-target' : ''
      } ${
        isPropertiesSelected ? 'properties-selected' : ''
      } ${
        mobileActionsOpen ? 'mobile-actions-open' : ''
      } ${
        showMobileSecondRow ? 'mobile-second-row' : ''
      } ${trackGroupPresentation?.className ?? ''}`}
      style={trackHeaderStyle}
      data-dock-layout-child-anim-id={`timeline-track-header:${track.id}`}
      data-track-reorder-id={track.id}
      data-track-reorder-section={trackReorderSection(track)}
      onWheel={onWheel}
      onContextMenu={onContextMenu}
    >
      <div
        className="track-header-top"
        style={{ height: baseHeight, cursor: (track.type === 'video' || isMixerTrack) ? 'pointer' : 'default' }}
        onClick={handleHeaderClick}
        onPointerDown={onHoldPointerDown}
      >
        <TrackReorderGrip onPointerDown={onReorderPointerDown} />
        {showAudioSummaryMeter && <TimelineHeaderAudioSummaryMeter />}
        <div className="track-header-main">
          <span className="resolve-track-index" aria-hidden="true">{resolveTrackCode}</span>
          {isMixerTrack && <TimelineHeaderMixerTypeBadge trackType={track.type === 'video' ? 'audio' : track.type} />}
          {(track.type === 'video' || isMixerTrack) && (
            <span
              className={`track-expand-arrow ${isExpanded ? 'expanded' : ''} ${
                hasKeyframes ? 'has-keyframes' : ''
              }`}
              title={isExpanded ? t('Collapse properties') : t('Expand properties')}
              onClick={(event) => {
                event.stopPropagation();
                onToggleExpand();
              }}
            >
              {'\u25B6'}
            </span>
          )}
          {showTimelineTrackColor && (
            <span
              className="track-color-chip"
              style={{ background: trackColor }}
              title={t('Track color')}
              onClick={(event) => event.stopPropagation()}
            />
          )}
          {isEditing ? (
            <input
              ref={inputRef}
              type="text"
              className="track-name-input"
              value={editValue}
              onChange={(e) => setEditValue(e.target.value)}
              onBlur={handleFinishEdit}
              onKeyDown={handleKeyDown}
              onClick={(e) => e.stopPropagation()}
            />
          ) : (
            <span
              className="track-name"
              onDoubleClick={handleNameDoubleClick}
              title={t('Double-click to rename')}
            >
              {track.name}
            </span>
          )}
          {track.projector && <span className="track-projector-badge" title={t('Projector track: right-click for its light settings')}>{t('PROJ')}</span>}
          {isMixerTrack && (
            <TimelineHeaderMixerMainControls
              audioHeaderDensity={audioHeaderDensity}
              isMidiTrack={isMidiTrack}
              showAdvancedAudioControls={showAdvancedAudioControls}
              track={track}
              trackPan={trackPan}
              trackPanLabel={trackPanLabel}
            />
          )}
        </div>
        <TimelineHeaderActions
          effectiveMuted={effectiveMuted}
          effectiveSolo={effectiveSolo}
          isMixerTrack={isMixerTrack}
          isMobileTimelineLayout={useMobileActionBubble}
          mobileActionsOpen={mobileActionsOpen}
          onMobileActionsOpenChange={setMobileActionsOpen}
          onToggleLocked={onToggleLocked}
          onToggleMuted={onToggleMuted}
          onToggleSolo={onToggleSolo}
          onToggleVisible={onToggleVisible}
          popoverState={audioPopoverState}
          showAdvancedAudioControls={showAdvancedAudioControls}
          showAudioSummaryMeter={showAudioSummaryMeter}
          showAudioTrackVolumeFader={showAudioTrackVolumeFader}
          showMobileSecondRow={showMobileSecondRow}
          track={track}
          trackInputMonitor={trackInputMonitor}
          trackRecordArm={trackRecordArm}
          trackVolumeDb={trackVolumeDb}
          trackVolumeLabel={trackVolumeLabel}
          trackVolumeUnit={trackVolumeUnit}
        />
        {onResizeStart && (
          <div
            className={`track-resize-handle ${isResizeActive ? 'active' : ''}`}
            role="separator"
            aria-orientation="horizontal"
            title={t('Drag to resize track height')}
            onPointerDown={(event) => onResizeStart(event, track.id)}
          />
        )}
      </div>
      {(track.type === 'video' || isMixerTrack) && isExpanded && selectedTrackClip && (propertyClipKeyframes.get(selectedTrackClip.id)?.length ?? 0) > 0 && (
        <TimelineHeaderPropertyLabels
          trackId={track.id}
          selectedClip={selectedTrackClip}
          isAudioTrack={isAudioTrack}
          clipKeyframes={propertyClipKeyframes}
          playheadPosition={playheadPositionOverride}
          getInterpolatedTransform={getInterpolatedTransform}
          getInterpolatedEffects={getInterpolatedEffects}
          addKeyframe={addKeyframe}
          setPlayheadPosition={setPlayheadPosition}
          setPropertyValue={setPropertyValue}
          expandedCurveProperties={expandedCurveProperties}
          onToggleCurveExpanded={onToggleCurveExpanded}
          hoveredKeyframeRow={hoveredKeyframeRow}
          onKeyframeRowHover={onKeyframeRowHover}
        />
      )}
    </div>
  );
}

export const TimelineHeader = memo(TimelineHeaderComponent);
