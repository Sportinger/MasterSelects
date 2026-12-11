import {
  IconArrowsMaximize,
  IconArrowsMinimize,
  IconChevronDown,
  IconFlag3Filled,
  IconPlayerPauseFilled,
  IconPlayerPlayFilled,
  IconPlayerSkipBackFilled,
  IconPlayerSkipForwardFilled,
  IconPlayerStopFilled,
  IconPlayerTrackNextFilled,
  IconPlayerTrackPrevFilled,
  IconRepeat,
  IconRuler2,
  IconVolume2,
  IconVolumeOff,
} from '@tabler/icons-react';
import { useEffect, useMemo, useRef, type PointerEvent } from 'react';
import { useShallow } from 'zustand/react/shallow';

import { useSettingsStore, type PreviewQuality } from '../../stores/settingsStore';
import { formatTimelineTimecode } from '../timeline/utils/timelineGrid';
import { useTimelineStore } from '../../stores/timeline';
import { useMediaStore } from '../../stores/mediaStore';
import { useDockStore } from '../../stores/dockStore';
import { sanitizeTimelineFrameRate, stepTimeByFrames } from '../../utils/timelineFrameQuantization';
import { PreviewTimeDisplay } from './PreviewTimeDisplay';
import { usePreviewDockPanelId } from './PreviewDockPanelContext';
import { usePreviewTransportPortal } from './PreviewTransportPortalContext';
import { PreviewCanvasZoomBar } from './PreviewCanvasZoomBar';
import type { PreviewCanvasZoom } from './usePreviewCanvasZoom';
import { withShortcutHint } from '../../services/shortcutRegistry';
import './PreviewTransport.css';
import { t } from '../../i18n';

const MUTED_MASTER_VOLUME_DB = -60;

interface PreviewTransportProps {
  playbackControlsVisible: boolean;
  onTogglePlaybackControls: () => void;
  onToggleSceneObjectOverlay: () => void;
  onToggleTransparency: () => void;
  previewQuality: PreviewQuality;
  sceneObjectOverlayEnabled: boolean;
  sourceMonitorActive?: boolean;
  setPreviewQuality: (quality: PreviewQuality) => void;
  showTransparencyGrid: boolean;
  showRulers: boolean;
  onToggleRulers: () => void;
  /** Set for still images: the time transport becomes a canvas zoom bar. */
  canvasZoom: PreviewCanvasZoom | null;
  compositionSize: { width: number; height: number };
}

export function PreviewTransport({
  playbackControlsVisible,
  onTogglePlaybackControls,
  onToggleTransparency,
  previewQuality,
  sceneObjectOverlayEnabled,
  sourceMonitorActive = false,
  setPreviewQuality,
  showTransparencyGrid,
  showRulers,
  onToggleRulers,
  canvasZoom,
  compositionSize,
}: PreviewTransportProps) {
  const compactTimelineToolbar = useSettingsStore(state => state.compactTimelineToolbar);
  const dockPanelId = usePreviewDockPanelId();
  const { setSourceControlsTarget } = usePreviewTransportPortal();
  const maximizedPanelId = useDockStore(state => state.maximizedPanelId);
  const setMaximizedPanel = useDockStore(state => state.setMaximizedPanel);
  const isPanelMaximized = dockPanelId !== null && maximizedPanelId === dockPanelId;
  // Stepping, the slider grid and the timecode follow the active composition's frame rate.
  const frameRate = useMediaStore(state => sanitizeTimelineFrameRate(
    state.compositions.find(composition => composition.id === state.activeCompositionId)?.frameRate,
  ));
  const {
    clips,
    duration,
    inPoint,
    isPlaying,
    loopPlayback,
    outPoint,
    pause,
    play,
    playheadPosition,
    setDraggingPlayhead,
    setInPoint,
    setPlayheadPosition,
    setMasterAudioVolumeDb,
    setInPointAtPlayhead,
    setOutPoint,
    setOutPointAtPlayhead,
    stop,
    toggleLoopPlayback,
    tracks,
    masterAudioVolumeDb,
  } = useTimelineStore(useShallow(state => ({
    clips: state.clips,
    duration: state.duration,
    inPoint: state.inPoint,
    isPlaying: state.isPlaying,
    loopPlayback: state.loopPlayback,
    outPoint: state.outPoint,
    pause: state.pause,
    play: state.play,
    playheadPosition: state.playheadPosition,
    setDraggingPlayhead: state.setDraggingPlayhead,
    setInPoint: state.setInPoint,
    setPlayheadPosition: state.setPlayheadPosition,
    setMasterAudioVolumeDb: state.setMasterAudioVolumeDb,
    setInPointAtPlayhead: state.setInPointAtPlayhead,
    setOutPoint: state.setOutPoint,
    setOutPointAtPlayhead: state.setOutPointAtPlayhead,
    stop: state.stop,
    toggleLoopPlayback: state.toggleLoopPlayback,
    tracks: state.tracks,
    masterAudioVolumeDb: state.masterAudioState?.volumeDb ?? 0,
  })));
  const previousMasterVolumeDb = useRef(masterAudioVolumeDb > MUTED_MASTER_VOLUME_DB
    ? masterAudioVolumeDb
    : 0);
  const activeScrubPointerId = useRef<number | null>(null);

  useEffect(() => () => {
    activeScrubPointerId.current = null;
    setDraggingPlayhead(false);
  }, [setDraggingPlayhead]);

  const safeDuration = Math.max(0, duration);
  const videoTrackIds = useMemo(
    () => new Set(tracks.filter(track => track.type === 'video').map(track => track.id)),
    [tracks],
  );
  const editPoints = useMemo(() => Array.from(new Set(
    clips
      .filter(clip => videoTrackIds.has(clip.trackId))
      .flatMap(clip => [clip.startTime, clip.startTime + clip.duration])
      .filter(time => time >= 0 && time <= safeDuration),
  )).toSorted((left, right) => left - right), [clips, safeDuration, videoTrackIds]);

  const seek = (position: number) => {
    setPlayheadPosition(Math.max(0, Math.min(safeDuration, position)));
  };
  const beginScrub = (event: PointerEvent<HTMLInputElement>) => {
    if (event.button !== 0) return;
    activeScrubPointerId.current = event.pointerId;
    setDraggingPlayhead(true);
    event.currentTarget.setPointerCapture(event.pointerId);
  };
  const endScrub = (event: PointerEvent<HTMLInputElement>) => {
    if (activeScrubPointerId.current !== event.pointerId) return;
    activeScrubPointerId.current = null;
    setDraggingPlayhead(false);
    if (event.currentTarget.hasPointerCapture(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId);
    }
  };
  const seekPreviousEdit = () => {
    seek(editPoints.findLast(time => time < playheadPosition - 0.001) ?? 0);
  };
  const seekNextEdit = () => {
    seek(editPoints.find(time => time > playheadPosition + 0.001) ?? safeDuration);
  };
  const stepFrame = (direction: -1 | 1) => {
    if (isPlaying) pause();
    // Read the playhead fresh: pausing just above can move it after this render's snapshot.
    const position = useTimelineStore.getState().playheadPosition;
    seek(stepTimeByFrames(position, direction, frameRate, safeDuration));
  };
  const toggleInPoint = () => {
    if (inPoint !== null) {
      setInPoint(null);
      return;
    }
    setInPointAtPlayhead();
  };
  const toggleOutPoint = () => {
    if (outPoint !== null) {
      setOutPoint(null);
      return;
    }
    setOutPointAtPlayhead();
  };
  const masterAudioMuted = masterAudioVolumeDb <= MUTED_MASTER_VOLUME_DB;
  const toggleMasterAudio = () => {
    if (masterAudioMuted) {
      setMasterAudioVolumeDb(previousMasterVolumeDb.current);
      return;
    }
    previousMasterVolumeDb.current = masterAudioVolumeDb;
    setMasterAudioVolumeDb(MUTED_MASTER_VOLUME_DB);
  };
  // Collapsed transport keeps only the show/hide toggle visible.
  const showViewerTools = playbackControlsVisible && !sourceMonitorActive && sceneObjectOverlayEnabled;

  const formattedTimecode = formatTimelineTimecode(playheadPosition, frameRate);
  const resolveStyleTimecode = formattedTimecode.split(':').length === 3
    ? `00:${formattedTimecode}` : formattedTimecode;

  return (
    <div
      className={`preview-transport ${playbackControlsVisible ? 'expanded' : 'collapsed'}`}
      aria-label={sourceMonitorActive ? t('Source playback controls') : t('Preview playback controls')}
    >
      <div className="preview-transport-viewer-tools">
        {(sourceMonitorActive || sceneObjectOverlayEnabled) && (
          <button
            aria-label={playbackControlsVisible ? t('Hide playback controls') : t('Show playback controls')}
            aria-pressed={playbackControlsVisible}
            className={playbackControlsVisible ? 'active' : undefined}
            onClick={onTogglePlaybackControls}
            title={playbackControlsVisible ? t('Hide playback controls') : t('Show playback controls')}
            type="button"
          >
            <svg aria-hidden="true" viewBox="0 0 20 20">
              <path d="M3 4.5h14v11H3z" fill="none" stroke="currentColor" strokeWidth="1.5" />
              <path d="M3.8 12.2h12.4" fill="none" stroke="currentColor" strokeWidth="1.5" />
              <path d="m8.2 7 4 2-4 2z" />
            </svg>
          </button>
        )}
        {showViewerTools && (
          <button
            aria-label={t('Toggle transparency grid')}
            aria-pressed={showTransparencyGrid}
            className={showTransparencyGrid ? 'active' : undefined}
            onClick={onToggleTransparency}
            title={t('Transparency grid')}
            type="button"
          >
            <svg aria-hidden="true" viewBox="0 0 16 16">
              <path d="M1 1h4v4H1zm8 0h4v4H9zM5 5h4v4H5zm8 0h2v4h-2zM1 9h4v4H1zm8 0h4v4H9zM5 13h4v2H5zm8 0h2v2h-2z" />
            </svg>
          </button>
        )}
        {showViewerTools && (
          <button
            aria-label={t('Toggle rulers')}
            aria-pressed={showRulers}
            className={showRulers ? 'active' : undefined}
            onClick={onToggleRulers}
            title={t('Rulers [Shift+R]')}
            type="button"
          >
            <IconRuler2 aria-hidden="true" />
          </button>
        )}
        {showViewerTools && (
          <label className="preview-transport-quality" title={t('Preview quality')}>
            <span className="preview-transport-quality-text">
              {previewQuality === 1 ? t('Full') : previewQuality === 0.5 ? t('Half') : t('Quarter')}
            </span>
            <select
              aria-label={t('Preview quality')}
              onChange={event => setPreviewQuality(Number(event.target.value) as PreviewQuality)}
              value={previewQuality}
            >
              <option value={1}>{t('Full')}</option>
              <option value={0.5}>{t('Half')}</option>
              <option value={0.25}>{t('Quarter')}</option>
            </select>
            <IconChevronDown aria-hidden="true" />
          </label>
        )}
        {showViewerTools && (
          <button
            aria-label={masterAudioMuted ? t('Unmute all audio') : t('Mute all audio')}
            aria-pressed={masterAudioMuted}
            className={masterAudioMuted ? 'active' : undefined}
            onClick={toggleMasterAudio}
            title={masterAudioMuted ? t('Unmute all audio') : t('Mute all audio')}
            type="button"
          >
            {masterAudioMuted
              ? <IconVolumeOff aria-hidden="true" />
              : <IconVolume2 aria-hidden="true" />}
          </button>
        )}
        {playbackControlsVisible && (sourceMonitorActive || sceneObjectOverlayEnabled) && dockPanelId && (
          <button
            aria-label={isPanelMaximized ? t('Restore preview panel') : t('Maximize preview panel')}
            aria-pressed={isPanelMaximized}
            className={`preview-transport-maximize${isPanelMaximized ? ' active' : ''}`}
            data-dock-tab-swipe-ignore="true"
            onClick={() => setMaximizedPanel(isPanelMaximized ? null : dockPanelId)}
            title={isPanelMaximized ? t('Restore preview panel') : t('Maximize preview panel')}
            type="button"
          >
            {isPanelMaximized
              ? <IconArrowsMinimize aria-hidden="true" />
              : <IconArrowsMaximize aria-hidden="true" />}
          </button>
        )}
      </div>

      <div
        className="preview-transport-panel"
        aria-hidden={!playbackControlsVisible}
        inert={!playbackControlsVisible}
      >
        {sourceMonitorActive ? (
          <div
            ref={setSourceControlsTarget}
            className="preview-source-transport-slot"
          />
        ) : canvasZoom ? (
          <PreviewCanvasZoomBar compositionSize={compositionSize} focusable={playbackControlsVisible} zoom={canvasZoom} />
        ) : (
          <>
            <input
              aria-label={t('Preview playhead')}
              className="preview-transport-scrubber"
              max={safeDuration || 1}
              min={0}
              onChange={event => seek(Number(event.target.value))}
              onLostPointerCapture={endScrub}
              onPointerCancel={endScrub}
              onPointerDown={beginScrub}
              onPointerUp={endScrub}
              step={1 / frameRate}
              tabIndex={playbackControlsVisible ? 0 : -1}
              type="range"
              value={Math.min(playheadPosition, safeDuration || 1)}
            />

            <div className="preview-transport-row">
              <div className="perspective-guide-transport-slot" />
              <div className="preview-transport-buttons">
                <button
                  aria-label={inPoint !== null ? t('Clear In point') : t('Set In point at playhead')}
                  aria-pressed={inPoint !== null}
                  className={`preview-transport-mark${inPoint !== null ? ' active' : ''}`}
                  onClick={toggleInPoint}
                  title={inPoint !== null ? t('Clear In point') : t('Set In point at playhead [I]')}
                  type="button"
                >
                  <IconFlag3Filled className="preview-transport-flag in-flag" aria-hidden="true" />
                </button>
                <button aria-label={t('Previous edit')} onClick={seekPreviousEdit} title={t('Previous edit')} type="button">
                  <IconPlayerTrackPrevFilled aria-hidden="true" />
                </button>
                <button aria-label={t('Previous frame')} onClick={() => stepFrame(-1)} title={t('Previous frame')} type="button">
                  <IconPlayerSkipBackFilled aria-hidden="true" />
                </button>
                <button aria-label={t('Stop')} onClick={stop} title={t('Stop')} type="button">
                  <IconPlayerStopFilled aria-hidden="true" />
                </button>
                <button
                  aria-label={isPlaying ? t('Pause') : t('Play')}
                  aria-pressed={isPlaying}
                  className={isPlaying ? 'active' : undefined}
                  onClick={() => (isPlaying ? pause() : void play())}
                  data-guided-target={compactTimelineToolbar ? "button:timeline-play" : undefined}
                  data-tutorial-id={compactTimelineToolbar ? "play-btn" : undefined}
                  title={isPlaying ? t('Pause') : t('Play')}
                  type="button"
                >
                  {isPlaying
                    ? <IconPlayerPauseFilled aria-hidden="true" />
                    : <IconPlayerPlayFilled aria-hidden="true" />}
                </button>
                <button aria-label={t('Next frame')} onClick={() => stepFrame(1)} title={t('Next frame')} type="button">
                  <IconPlayerSkipForwardFilled aria-hidden="true" />
                </button>
                <button aria-label={t('Next edit')} onClick={seekNextEdit} title={t('Next edit')} type="button">
                  <IconPlayerTrackNextFilled aria-hidden="true" />
                </button>
                <button
                  aria-label={outPoint !== null ? t('Clear Out point') : t('Set Out point at playhead')}
                  aria-pressed={outPoint !== null}
                  className={`preview-transport-mark${outPoint !== null ? ' active' : ''}`}
                  onClick={toggleOutPoint}
                  title={outPoint !== null ? t('Clear Out point') : t('Set Out point at playhead [O]')}
                  type="button"
                >
                  <IconFlag3Filled className="preview-transport-flag out-flag" aria-hidden="true" />
                </button>
                <button
                  aria-label={loopPlayback ? t('Disable loop') : t('Enable loop')}
                  aria-pressed={loopPlayback}
                  className={loopPlayback ? 'active' : undefined}
                  onClick={toggleLoopPlayback}
                  title={withShortcutHint(loopPlayback ? t('Loop on') : t('Loop off'), 'playback.toggleLoop')}
                  type="button"
                >
                  <IconRepeat aria-hidden="true" />
                </button>
              </div>

              {compactTimelineToolbar
                ? <PreviewTimeDisplay duration={duration} playheadPosition={playheadPosition}
                    inPoint={inPoint} outPoint={outPoint} frameRate={frameRate} />
                : <output>{resolveStyleTimecode}</output>}

            </div>
          </>
        )}
      </div>
    </div>
  );
}
