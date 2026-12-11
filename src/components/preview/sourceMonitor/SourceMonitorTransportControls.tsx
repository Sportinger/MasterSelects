import {
  IconCrop,
  IconArrowsMaximize,
  IconFlag,
  IconPlayerPauseFilled,
  IconPlayerPlayFilled,
  IconPlayerStopFilled,
  IconX,
} from '@tabler/icons-react';
import type { PointerEvent, RefObject } from 'react';

import type { TimelinePlacementMode } from '../../../stores/timeline/editOperations/types';
import { SourceMonitorPlacementCommands } from './SourceMonitorPlacementCommands';
import { formatTimecode, type SourceTimelineTick } from './sourceMonitorTimecode';
import { t } from '../../../i18n';

export type SourceTimelineDragKind = 'playhead' | 'in' | 'out';

interface SourceMonitorTransportControlsProps {
  clearInOut: () => void;
  cropMode: boolean;
  currentTime: number;
  external: boolean;
  fps: number;
  hasMarkedRange: boolean;
  inPoint: number | null;
  isImage: boolean;
  isPlayable: boolean;
  isPlaying: boolean;
  markedDuration: number;
  onPause: () => void;
  onPlay: () => void;
  onRunPlacementCommand: (mode: TimelinePlacementMode) => void;
  onSetInPoint: (time: number) => void;
  onSetOutPoint: (time: number) => void;
  onStartTimelineDrag: (kind: SourceTimelineDragKind, event: PointerEvent) => void;
  onStop: () => void;
  onFitSource?: () => void;
  onToggleCrop: () => void;
  outPoint: number | null;
  pendingPlacementMode: TimelinePlacementMode | null;
  progress: number;
  rangeLeft: number;
  rangeRight: number;
  rangeWidth: number;
  showTimingControls: boolean;
  timelineDuration: number;
  timelineRef: RefObject<HTMLDivElement | null>;
  timelineTicks: SourceTimelineTick[];
}

export function SourceMonitorTransportControls({
  clearInOut,
  cropMode,
  currentTime,
  external,
  fps,
  hasMarkedRange,
  inPoint,
  isImage,
  isPlayable,
  isPlaying,
  markedDuration,
  onPause,
  onPlay,
  onRunPlacementCommand,
  onSetInPoint,
  onSetOutPoint,
  onStartTimelineDrag,
  onStop,
  onFitSource,
  onToggleCrop,
  outPoint,
  pendingPlacementMode,
  progress,
  rangeLeft,
  rangeRight,
  rangeWidth,
  showTimingControls,
  timelineDuration,
  timelineRef,
  timelineTicks,
}: SourceMonitorTransportControlsProps) {
  return (
    <div onPointerUp={event => { if (event.target instanceof Element) event.target.closest('button')?.blur(); }} className={`source-monitor-toolbar${external ? ' source-monitor-toolbar-external' : ''}${!showTimingControls ? ' source-monitor-toolbar-commands-only' : ''}`}>
      {showTimingControls && (
        <div className="source-monitor-timeline-strip">
          <div
            className="source-monitor-timeline"
            ref={timelineRef}
            onPointerDown={(event) => onStartTimelineDrag('playhead', event)}
            aria-label={t('Source timeline')}
          >
            <div className="source-monitor-ruler">
              {timelineTicks.map((tick) => (
                <span
                  key={`${tick.time}-${tick.major ? 'major' : 'minor'}`}
                  className={`source-monitor-ruler-tick ${tick.major ? 'major' : 'minor'}`}
                  style={{ left: `${(tick.time / timelineDuration) * 100}%` }}
                >
                  {tick.label && <span>{tick.label}</span>}
                </span>
              ))}
            </div>
            <div className="source-monitor-timeline-track">
              {hasMarkedRange && (
                <div
                  className="source-monitor-timeline-range"
                  style={{ left: `${rangeLeft}%`, width: `${rangeWidth}%` }}
                />
              )}
              <button
                type="button"
                className="source-monitor-mark-handle source-monitor-mark-in"
                style={{ left: `${rangeLeft}%` }}
                onPointerDown={(event) => onStartTimelineDrag('in', event)}
                title={t('Drag source In')}
                aria-label={t('Drag source In')}
              >
                <span>I</span>
              </button>
              <button
                type="button"
                className="source-monitor-mark-handle source-monitor-mark-out"
                style={{ left: `${rangeRight}%` }}
                onPointerDown={(event) => onStartTimelineDrag('out', event)}
                title={t('Drag source Out')}
                aria-label={t('Drag source Out')}
              >
                <span>O</span>
              </button>
              <div className="source-monitor-timeline-fill" style={{ width: `${progress}%` }} />
              <div className="source-monitor-playhead" style={{ left: `${progress}%` }}>
                <span />
              </div>
            </div>
          </div>
        </div>
      )}

      <div className={`source-monitor-control-row${!showTimingControls ? ' source-monitor-control-row-commands-only' : ''}`}>
        {showTimingControls && (
          <div className="source-monitor-timecode source-monitor-timecode-current">
            {formatTimecode(currentTime, fps)}
          </div>
        )}

        <div className="source-monitor-center-controls">
          {isImage && !cropMode && onFitSource && (
            <button type="button" className="btn btn-sm source-monitor-crop-btn"
              onClick={onFitSource} title={t('Fit full source image')} aria-label={t('Fit full source image')}>
              <IconArrowsMaximize size={14} aria-hidden="true" /><span>{t('Fit view')}</span>
            </button>
          )}
          {isImage && (
            <button
              className={`btn btn-sm source-monitor-crop-btn ${cropMode ? 'btn-active' : ''}`}
              onClick={onToggleCrop}
              title={cropMode ? t('Exit crop mode') : t('Crop image')}
              aria-label={cropMode ? t('Exit crop mode') : t('Crop image')}
            >
              <IconCrop size={14} aria-hidden="true" />
              <span>{t('Crop')}</span>
            </button>
          )}

          {showTimingControls && (
            <div className="source-monitor-marks">
              <button
                className={`btn btn-sm ${inPoint !== null ? 'btn-active' : ''}`}
                onClick={() => onSetInPoint(currentTime)}
                title={t('Set source In')}
              >
                <IconFlag size={12} aria-hidden="true" />
                {t('In')}
              </button>
              <button
                className={`btn btn-sm ${outPoint !== null ? 'btn-active' : ''}`}
                onClick={() => onSetOutPoint(currentTime)}
                title={t('Set source Out')}
              >
                <IconFlag size={12} aria-hidden="true" />
                {t('Out')}
              </button>
              <button
                className="btn btn-sm source-monitor-icon-btn"
                onClick={clearInOut}
                disabled={inPoint === null && outPoint === null}
                title={t('Clear source In/Out')}
                aria-label={t('Clear source In/Out')}
              >
                <IconX size={13} aria-hidden="true" />
              </button>
            </div>
          )}

          {showTimingControls && isPlayable && (
            <div className="source-monitor-transport">
              <button
                className="btn btn-sm source-monitor-icon-btn"
                onClick={onStop}
                title={t('Stop')}
                aria-label={t('Stop source')}
              >
                <IconPlayerStopFilled size={14} aria-hidden="true" />
              </button>
              <button
                className={`btn btn-sm source-monitor-icon-btn source-monitor-play-button ${isPlaying ? 'btn-active' : ''}`}
                onClick={isPlaying ? onPause : onPlay}
                title={isPlaying ? t('Pause [Space]') : t('Play [Space]')}
                aria-label={isPlaying ? t('Pause source') : t('Play source')}
              >
                {isPlaying
                  ? <IconPlayerPauseFilled size={15} aria-hidden="true" />
                  : <IconPlayerPlayFilled size={15} aria-hidden="true" />
                }
              </button>
            </div>
          )}

          <SourceMonitorPlacementCommands
            pendingPlacementMode={pendingPlacementMode}
            onRunCommand={onRunPlacementCommand}
          />
        </div>

        {showTimingControls && (
          <div className="source-monitor-timecode source-monitor-timecode-duration">
            {formatTimecode(markedDuration, fps)}
          </div>
        )}
      </div>
    </div>
  );
}
