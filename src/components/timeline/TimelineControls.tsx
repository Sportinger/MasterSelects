// TimelineControls component - Playback controls and toolbar

import { memo, useState, useRef, useEffect, useCallback, useMemo } from 'react';
import {
  IconArrowsMaximize,
  IconLayoutSidebarRightCollapse,
  IconLayoutGrid,
  IconList,
  IconMinus,
  IconPlayerPauseFilled,
  IconPlayerPlayFilled,
  IconPlayerRecordFilled,
  IconPlayerStopFilled,
  IconPlus,
  IconRepeat,
} from '@tabler/icons-react';
import './TimelineControls.css';
import type { TimelineControlsProps } from './types';
import { useSettingsStore } from '../../stores/settingsStore';
import { useTimelineStore } from '../../stores/timeline';
import { readTimelinePlaybackPosition } from './hooks/useTimelineEditorPlaybackState';
import { useAnnotationStore } from '../../stores/annotationStore';
import { AudioEffectStackControl } from '../panels/properties/AudioEffectStackControl';
import { AudioLevelMeter } from './components/AudioLevelMeter';
import { RulerLanesMenu } from './RulerLanesMenu';
import { MetronomeButton } from './MetronomeButton';
import { TimelineToolPalette } from './tools/TimelineToolPalette';
import { TimelineSnappingButton } from './components/TimelineSnappingButton';
import { useMenuDismiss } from '../../hooks/useMenuDismiss';
import { AudioExportPipeline } from '../../engine/audio/AudioExportPipeline';
import { audioRecordingService } from '../../services/audio/AudioRecordingService';
import { withShortcutHint } from '../../services/shortcutRegistry';
import {
  isAudioRecordingActivePhase,
  resolveTimelineRecordingRange,
  toggleTimelineAudioRecording,
} from '../../services/audio/timelineRecordingWorkflow';
import { CommittedNumberInput } from '../common/CommittedNumberInput';
import { t, plural } from '../../i18n';
import { describeAudioExportWarning } from '../../services/audio/audioExportPreflight';

function formatMasterVolumeDb(value: number): string {
  if (!Number.isFinite(value) || value <= -59.95) return '-inf';
  return `${value.toFixed(1)} dB`;
}

function TimelineControlsComponent({
  variant = 'full',
  isPlaying,
  loopPlayback,
  playheadPosition,
  duration,
  zoom,
  snappingEnabled,
  inPoint,
  outPoint,
  proxyEnabled,
  currentlyGeneratingProxyId,
  mediaFilesWithProxy,
  mediaFilesProxyTotal,
  generatingProxyIndex,
  showTranscriptMarkers,
  thumbnailsEnabled,
  waveformsEnabled,
  audioDisplayMode,
  audioFocusMode,
  showAudioRegionEditMarkers,
  trackFocusMode,
  onPlay,
  onPause,
  onStop,
  onToggleLoop,
  onSetZoom,
  onToggleSnapping,
  onToggleProxy,
  onToggleTranscriptMarkers,
  onToggleThumbnails,
  onToggleWaveforms,
  onSetAudioDisplayMode,
  onToggleAudioFocusMode,
  onToggleAudioRegionEditMarkers,
  onSetTrackFocusMode,
  onFitToWindow,
  onToggleSlotGrid,
  slotGridActive,
  formatTime,
}: TimelineControlsProps) {
  const compactTimelineToolbar = useSettingsStore(state => state.compactTimelineToolbar);
  const setCompactTimelineToolbar = useSettingsStore(state => state.setCompactTimelineToolbar);
  const [viewDropdownOpen, setViewDropdownOpen] = useState(false);
  const [masterDropdownOpen, setMasterDropdownOpen] = useState(false);
  const [preflightMeasuring, setPreflightMeasuring] = useState(false);
  const [recordingBusy, setRecordingBusy] = useState(false);
  const [recordingState, setRecordingState] = useState(audioRecordingService.getSnapshot());
  const viewDropdownRef = useRef<HTMLDivElement>(null);
  const masterDropdownRef = useRef<HTMLDivElement>(null);
  const masterAudioState = useTimelineStore(state => state.masterAudioState);
  const runAudioExportPreflight = useTimelineStore(state => state.runAudioExportPreflight);
  const setMasterTargetLufs = useTimelineStore(state => state.setMasterTargetLufs);
  const showFaceRanges = useTimelineStore(state => state.showFaceRanges);
  const toggleFaceRanges = useTimelineStore(state => state.toggleFaceRanges);
  const rulerAnnotationsVisible = useAnnotationStore(state => state.rulerAnnotationsVisible);
  const toggleRulerAnnotations = useAnnotationStore(state => state.toggleRulerAnnotations);
  const timelineTracks = useTimelineStore(state => state.tracks);
  const propertiesSelection = useTimelineStore(state => state.propertiesSelection);
  const armedAudioTracks = useMemo(
    () => timelineTracks.filter(track => track.type === 'audio' && track.audioState?.recordArm === true),
    [timelineTracks],
  );
  const masterAudio = masterAudioState ?? {
    volumeDb: 0,
    limiterEnabled: false,
    truePeakCeilingDb: -1,
    targetLufs: undefined,
    effectStack: [],
    exportPreflight: undefined,
  };
  const masterEffectCount = masterAudio.effectStack?.length ?? 0;
  const masterPropertiesSelected = propertiesSelection?.kind === 'master';
  const preflightWarnings = masterAudio.exportPreflight?.warnings ?? [];
  const preflightMeasurement = masterAudio.exportPreflight?.measurement;
  const preflightIssueCount = preflightWarnings.filter(item => item.severity !== 'info').length;
  const preflightInfoCount = preflightWarnings.length - preflightIssueCount;
  const isRecording = isAudioRecordingActivePhase(recordingState.phase);
  const recoveryEntries = recordingState.recoveryEntries ?? audioRecordingService.listRecoveryEntries();
  const recordingStorageWarnings = recordingState.storageWarnings ?? [];
  const recordingStorageWarning = recordingStorageWarnings.find(warning => warning.severity === 'warning')
    ?? recordingStorageWarnings[0];
  const liveRecordingPosition = useTimelineStore(state => (
    armedAudioTracks.length > 0 && state.isPlaying ? state.playheadPosition : null
  ));
  const recordingPosition = liveRecordingPosition ?? playheadPosition;
  const recordingRange = useMemo(() => resolveTimelineRecordingRange({
    playheadPosition: recordingPosition,
    inPoint,
    outPoint,
    duration,
  }), [duration, inPoint, outPoint, recordingPosition]);
  const recordingElapsed = recordingState.startedAt
    ? Math.max(0, ((recordingState.phase === 'recording' ? Date.now() : (recordingState.lastCompletedAt ?? Date.now())) - recordingState.startedAt) / 1000)
    : 0;
  const isProxyGenerating = Boolean(currentlyGeneratingProxyId);
  const hasProxyBatchCount = isProxyGenerating && generatingProxyIndex > 0 && mediaFilesProxyTotal > 0;
  const proxyBatch = { index: generatingProxyIndex, total: mediaFilesProxyTotal };
  const proxyGenerationLabel = hasProxyBatchCount
    ? t('Generating {index}/{total}', proxyBatch)
    : t('Generating');
  const proxyReadyLabel = mediaFilesProxyTotal > 0
    ? `${mediaFilesWithProxy}/${mediaFilesProxyTotal}`
    : '';
  const proxyTitle = proxyEnabled
    ? isProxyGenerating
      ? hasProxyBatchCount
        ? t('Proxy ON - Generating proxy {index}/{total}. Click to disable proxy playback', proxyBatch)
        : t('Proxy ON - Generating proxy. Click to disable proxy playback')
      : t('Proxy ON - Click to disable proxy playback')
    : isProxyGenerating
      ? hasProxyBatchCount
        ? t('Proxy OFF - Generating proxy {index}/{total}. Click to enable proxy playback', proxyBatch)
        : t('Proxy OFF - Generating proxy. Click to enable proxy playback')
      : t('Proxy OFF - Click to enable proxy playback and proxy generation');
  const recordButtonTitle = isRecording
    ? recordingElapsed > 0
      ? t('Stop audio recording ({seconds}s)', { seconds: recordingElapsed.toFixed(1) })
      : t('Stop audio recording')
    : armedAudioTracks.length > 0
      ? recordingRange.punchOutTime !== undefined
        ? t('Punch record {start} to {end}', { start: formatTime(recordingRange.startTime), end: formatTime(recordingRange.punchOutTime) })
        : plural(armedAudioTracks.length, 'Record armed audio track from {start}', 'Record armed audio tracks from {start}', { start: formatTime(recordingRange.startTime) })
      : t('Arm an audio track before recording');
  const showMainControls = variant !== 'utility';
  const showUtilityControls = variant !== 'main' && variant !== 'transport' && variant !== 'zoom' && variant !== 'recording';

  useEffect(() => audioRecordingService.subscribe(setRecordingState), []);

  const viewTriggerRef = useRef<HTMLButtonElement>(null);
  const masterTriggerRef = useRef<HTMLButtonElement>(null);
  const closeViewDropdown = useCallback(() => setViewDropdownOpen(false), []);
  const closeMasterDropdown = useCallback(() => setMasterDropdownOpen(false), []);
  useMenuDismiss(viewDropdownOpen, closeViewDropdown, viewDropdownRef, viewTriggerRef);
  useMenuDismiss(masterDropdownOpen, closeMasterDropdown, masterDropdownRef, masterTriggerRef);

  const handleStaticPreflight = useCallback(() => {
    runAudioExportPreflight(inPoint ?? 0, outPoint ?? duration);
  }, [duration, inPoint, outPoint, runAudioExportPreflight]);

  const handleRenderedPreflight = useCallback(async () => {
    if (preflightMeasuring) return;
    setPreflightMeasuring(true);
    try {
      const start = inPoint ?? 0;
      const end = outPoint ?? duration;
      runAudioExportPreflight(start, end);
      const pipeline = new AudioExportPipeline({ sampleRate: 48000, normalize: false });
      const renderedBuffer = await pipeline.exportRawAudio(start, end);
      runAudioExportPreflight(start, end, renderedBuffer);
    } catch (error) {
      useTimelineStore.getState().updateMasterAudioState({
        exportPreflight: {
          lastCheckedAt: Date.now(),
          warnings: [{
            code: 'audio-export-rendered-preflight-failed',
            message: error instanceof Error ? error.message : 'Rendered audio preflight failed.',
            severity: 'error',
          }],
        },
      });
    } finally {
      setPreflightMeasuring(false);
    }
  }, [duration, inPoint, outPoint, preflightMeasuring, runAudioExportPreflight]);

  const handleRecordToggle = useCallback(async () => {
    if (recordingBusy) return;
    setRecordingBusy(true);
    try {
      await toggleTimelineAudioRecording({
        isRecording,
        armedAudioTracks,
        playheadPosition: readTimelinePlaybackPosition(playheadPosition),
        inPoint,
        outPoint,
        duration,
        noArmedTrackCode: 'audio-recording-no-armed-track',
        failureCode: 'audio-recording-failed',
      });
    } finally {
      setRecordingBusy(false);
    }
  }, [armedAudioTracks, duration, inPoint, isRecording, outPoint, playheadPosition, recordingBusy]);

  return (
    <div
      className={`timeline-toolbar timeline-toolbar-${variant}`}
      data-guided-target={`timeline-${variant}-controls`}
    >
      {showMainControls && (
        <>
      {(variant === 'full' || variant === 'transport' || variant === 'recording') && (
      <div className="timeline-controls" data-guided-target="timeline-transport-controls">
        {variant !== 'recording' && <>

        <button
          className="btn btn-sm btn-icon timeline-transport-button"
          onClick={onStop}
          title={t('Stop')}
          aria-label={t('Stop')}
        >
          <IconPlayerStopFilled className="timeline-transport-icon" aria-hidden="true" />
        </button>
        <button
          className={`btn btn-sm btn-icon timeline-transport-button ${isPlaying ? 'btn-active' : ''}`}
          onClick={isPlaying ? onPause : onPlay}
          data-guided-target="button:timeline-play"
          data-tutorial-id="play-btn"
          title={isPlaying ? t('Pause') : t('Play')}
          aria-label={isPlaying ? t('Pause') : t('Play')}
          aria-pressed={isPlaying}
        >
          {isPlaying ? (
            <IconPlayerPauseFilled className="timeline-transport-icon" aria-hidden="true" />
          ) : (
            <IconPlayerPlayFilled className="timeline-transport-icon" aria-hidden="true" />
          )}
        </button>
        <button
          className={`btn btn-sm btn-icon timeline-transport-button timeline-loop-button ${loopPlayback ? 'btn-active' : ''}`}
          onClick={onToggleLoop}
          title={withShortcutHint(loopPlayback ? t('Loop On') : t('Loop Off'), 'playback.toggleLoop')}
        >
          <IconRepeat className="timeline-transport-icon timeline-loop-icon" stroke={2.8} aria-hidden="true" />
        </button>
        </>}
        <button
          className={`btn btn-sm btn-icon timeline-transport-button timeline-record-button ${isRecording ? 'recording' : ''} ${armedAudioTracks.length > 0 ? 'armed' : ''}`}
          onClick={handleRecordToggle}
          disabled={recordingBusy || (!isRecording && armedAudioTracks.length === 0)}
          title={recordButtonTitle}
        >
          <IconPlayerRecordFilled className="timeline-transport-icon" aria-hidden="true" />
        </button>
        {recoveryEntries.length > 0 && (
          <button
            type="button"
            className="btn btn-sm timeline-record-recovery"
            title={plural(recoveryEntries.length, '{count} audio recording recovery entry', '{count} audio recording recovery entries')}
            onClick={() => useTimelineStore.getState().selectMasterProperties()}
          >
            {recoveryEntries.length}
          </button>
        )}
        {recordingStorageWarning && (
          <span
            className={`timeline-record-storage ${recordingStorageWarning.severity}`}
            title={t(recordingStorageWarning.message)}
          >
            !
          </span>
        )}
        {variant !== 'recording' && <button
          className={`btn btn-sm timeline-proxy-button ${proxyEnabled ? 'btn-active' : ''} ${isProxyGenerating ? 'is-generating' : ''}`}
          onClick={onToggleProxy}
          title={proxyTitle}
        >
          {isProxyGenerating ? proxyGenerationLabel : t('Proxy')}
        </button>}
        {variant !== 'recording' && <button type="button"
          className="btn btn-sm btn-icon timeline-layout-toggle"
          aria-label={t('Use compact timeline')} title={t('Use compact timeline: move controls to the ruler sidebar')}
          onClick={() => setCompactTimelineToolbar(true)}>
          <IconLayoutSidebarRightCollapse size={16} stroke={1.7} aria-hidden="true" />
        </button>}
      </div>
      )}
      {(variant === 'full' || variant === 'main') && <div className="timeline-edit-tools" data-guided-target="timeline-edit-tools">
        <div className="timeline-edit-tools-items">
          <TimelineToolPalette />
          <TimelineSnappingButton
            snappingEnabled={snappingEnabled}
            onToggleSnapping={onToggleSnapping}
          />
        </div>
      </div>}
        </>
      )}
      {showUtilityControls && (
        <>
      {!compactTimelineToolbar && <div className={`timeline-master-audio${masterDropdownOpen ? ' is-open' : ''}`} ref={masterDropdownRef}>
        <button
          ref={masterTriggerRef}
          aria-expanded={masterDropdownOpen}
          className={`btn btn-sm ${masterPropertiesSelected || masterDropdownOpen || masterEffectCount > 0 || masterAudio.limiterEnabled ? 'btn-active' : ''} ${preflightIssueCount > 0 ? 'audio-preflight-alert' : ''}`}
          onClick={() => {
            useTimelineStore.getState().selectMasterProperties();
            setMasterDropdownOpen(open => !open);
          }}
          title={t('Master audio bus')}
        >
          {t('Master {volume}', { volume: formatMasterVolumeDb(masterAudio.volumeDb) })}
        </button>
        <AudioLevelMeter streamScope={{ kind: 'master' }} streamFeatures={['level']} label={t('Master level')} className="timeline-master-audio-meter" display="mono" />
        {masterDropdownOpen && (
          <div
            className="timeline-master-audio-popover"
            onPointerDown={(event) => event.stopPropagation()}
            onClick={(event) => event.stopPropagation()}
          >
            <div className="timeline-master-audio-grid">
              <label>
                <span>{t('Volume')}</span>
                <input
                  type="range"
                  min="-60"
                  max="18"
                  step="0.5"
                  value={masterAudio.volumeDb}
                  onChange={(event) => useTimelineStore.getState().setMasterAudioVolumeDb(Number(event.currentTarget.value))}
                />
                <input
                  type="number"
                  min="-60"
                  max="18"
                  step="0.5"
                  value={masterAudio.volumeDb}
                  onChange={(event) => useTimelineStore.getState().setMasterAudioVolumeDb(Number(event.currentTarget.value))}
                />
              </label>
              <label>
                <span>{t('Limiter')}</span>
                <input
                  type="checkbox"
                  checked={masterAudio.limiterEnabled}
                  onChange={(event) => useTimelineStore.getState().setMasterLimiterEnabled(event.currentTarget.checked)}
                />
              </label>
              <label>
                <span>{t('True Peak')}</span>
                <CommittedNumberInput
                  min={-24}
                  max={0}
                  step="0.1"
                  value={masterAudio.truePeakCeilingDb}
                  onCommit={(value) => useTimelineStore.getState().setMasterTruePeakCeilingDb(value)}
                />
              </label>
              <label>
                <span>{t('Target LUFS')}</span>
                <CommittedNumberInput
                  min={-36}
                  max={-5}
                  step="0.5"
                  placeholder={t('Off')}
                  title={t('Loudness the export is normalized to. Empty: no loudness target.')}
                  value={masterAudio.targetLufs}
                  onCommit={setMasterTargetLufs}
                  onClear={() => setMasterTargetLufs(undefined)}
                />
              </label>
            </div>
            <AudioEffectStackControl
              title={t('Master FX')}
              className="audio-effect-stack-compact"
              effects={masterAudio.effectStack ?? []}
              runtimeAnalyzerScope="master"
              emptyLabel={t('No master FX')}
              onAddEffect={(descriptorId) => useTimelineStore.getState().addMasterAudioEffectInstance(descriptorId)}
              onUpdateEffect={(effect, paramName, value) => useTimelineStore.getState().updateMasterAudioEffectInstance(effect.id, { [paramName]: value })}
              onSetEffectEnabled={(effectId, enabled) => useTimelineStore.getState().setMasterAudioEffectInstanceEnabled(effectId, enabled)}
              onRemoveEffect={(effectId) => useTimelineStore.getState().removeMasterAudioEffectInstance(effectId)}
              onReorderEffect={(effectId, newIndex) => useTimelineStore.getState().reorderMasterAudioEffectInstance(effectId, newIndex)}
            />
            <div className="timeline-master-preflight">
              <div className="timeline-master-preflight-header">
                <span>{t('Export Preflight')}</span>
                <div className="timeline-master-preflight-actions">
                  <button
                    className="btn btn-sm"
                    onClick={handleStaticPreflight}
                  >
                    {t('Check')}
                  </button>
                  <button
                    className="btn btn-sm"
                    onClick={handleRenderedPreflight}
                    disabled={preflightMeasuring}
                  >
                    {preflightMeasuring ? t('Measuring') : t('Measure')}
                  </button>
                </div>
              </div>
              {preflightMeasurement && (
                <div className="timeline-master-preflight-metrics">
                  <span>{t('LUFS {value}', { value: preflightMeasurement.integratedLufs?.toFixed(1) ?? '-' })}</span>
                  <span>{t('TP {value} dB', { value: preflightMeasurement.truePeakDbtp?.toFixed(1) ?? '-' })}</span>
                  <span>{t('Peak {value} dB', { value: preflightMeasurement.samplePeakDbfs?.toFixed(1) ?? '-' })}</span>
                </div>
              )}
              <div className={`timeline-master-preflight-status ${preflightIssueCount > 0 ? 'warning' : 'ok'}`}>
                {preflightIssueCount > 0
                  ? plural(preflightIssueCount, '{count} issue', '{count} issues')
                  : preflightWarnings.length > 0
                    ? t('{count} info', { count: preflightInfoCount })
                    : t('Ready')}
              </div>
              {preflightWarnings.length > 0 && (
                <div className="timeline-master-preflight-list">
                  {preflightWarnings.slice(0, 5).map((item, index) => (
                    <div key={`${item.code}-${index}`} className={`timeline-master-preflight-item ${item.severity ?? 'warning'}`}>
                      <span>{item.severity === 'info' ? t('info') : item.severity === 'error' ? t('error') : t('warning')}</span>
                      <p>{describeAudioExportWarning(item)}</p>
                    </div>
                  ))}
                  {preflightWarnings.length > 5 && (
                    <div className="timeline-master-preflight-more">
                      {t('+{count} more', { count: preflightWarnings.length - 5 })}
                    </div>
                  )}
                </div>
              )}
            </div>
          </div>
        )}
      </div>}
      <div className="timeline-ram-preview" data-guided-target="timeline-view-controls">
        <RulerLanesMenu />
        <MetronomeButton />
        <div className="view-dropdown" ref={viewDropdownRef}>
          <button
            ref={viewTriggerRef}
            className={`btn btn-sm ${viewDropdownOpen ? 'btn-active' : ''}`}
            onClick={() => setViewDropdownOpen(!viewDropdownOpen)}
            title={t('View options')}
            aria-expanded={viewDropdownOpen}
          >
            {t('View')}
            <svg viewBox="0 0 24 24" width="12" height="12" fill="none" stroke="currentColor" strokeWidth="2" style={{ marginLeft: 4 }}>
              <polyline points="6 9 12 15 18 9" />
            </svg>
          </button>
          {viewDropdownOpen && (
            <div className="view-dropdown-menu">
              <button type="button"
                className="view-dropdown-item"
                onClick={onToggleProxy}
              >
                <span aria-hidden="true" className={`view-check ${proxyEnabled ? 'checked' : ''}`}>✓</span>
                <span>
                  {isProxyGenerating
                    ? t('Proxy ({status})', { status: proxyGenerationLabel })
                    : proxyReadyLabel
                      ? t('Proxy ({status})', { status: proxyReadyLabel })
                      : t('Proxy')}
                </span>
              </button>
              <button type="button"
                className="view-dropdown-item"
                onClick={onToggleThumbnails}
              >
                <span aria-hidden="true" className={`view-check ${thumbnailsEnabled ? 'checked' : ''}`}>✓</span>
                <span>{t('Thumbnails')}</span>
              </button>
              <button type="button"
                className="view-dropdown-item"
                onClick={onToggleWaveforms}
              >
                <span aria-hidden="true" className={`view-check ${waveformsEnabled ? 'checked' : ''}`}>✓</span>
                <span>{t('Waveforms')}</span>
              </button>
              <button type="button"
                className="view-dropdown-item"
                onClick={toggleFaceRanges}
              >
                <span aria-hidden="true" className={`view-check ${showFaceRanges ? 'checked' : ''}`}>✓</span>
                <span>{t('Face Ranges')}</span>
              </button>
              <button type="button"
                className="view-dropdown-item"
                onClick={toggleRulerAnnotations}
              >
                <span aria-hidden="true" className={`view-check ${rulerAnnotationsVisible ? 'checked' : ''}`}>✓</span>
                <span>{t('Annotation Bars')}</span>
              </button>
              <div className="view-dropdown-divider" />
              <button type="button"
                className={`view-dropdown-item ${trackFocusMode === 'balanced' ? 'active' : ''}`}
                onClick={() => onSetTrackFocusMode('balanced')}
              >
                <span aria-hidden="true" className={`view-check ${trackFocusMode === 'balanced' ? 'checked' : ''}`}>✓</span>
                <span>{t('Balanced Tracks')}</span>
              </button>
              <button type="button"
                className={`view-dropdown-item ${trackFocusMode === 'audio' ? 'active' : ''}`}
                onClick={onToggleAudioFocusMode}
              >
                <span aria-hidden="true" className={`view-check ${audioFocusMode ? 'checked' : ''}`}>✓</span>
                <span>{t('Audio Focus')}</span>
              </button>
              <button type="button"
                className={`view-dropdown-item ${trackFocusMode === 'video' ? 'active' : ''}`}
                onClick={() => onSetTrackFocusMode('video')}
              >
                <span aria-hidden="true" className={`view-check ${trackFocusMode === 'video' ? 'checked' : ''}`}>✓</span>
                <span>{t('Video Focus')}</span>
              </button>
              <div className="view-dropdown-divider" />
              <button type="button"
                className={`view-dropdown-item ${audioDisplayMode === 'compact' ? 'active' : ''}`}
                onClick={() => onSetAudioDisplayMode('compact')}
              >
                <span aria-hidden="true" className={`view-check ${audioDisplayMode === 'compact' ? 'checked' : ''}`}>✓</span>
                <span>{t('Compact Audio')}</span>
              </button>
              <button type="button"
                className={`view-dropdown-item ${audioDisplayMode === 'detailed' ? 'active' : ''}`}
                onClick={() => onSetAudioDisplayMode('detailed')}
              >
                <span aria-hidden="true" className={`view-check ${audioDisplayMode === 'detailed' ? 'checked' : ''}`}>✓</span>
                <span>{t('Detailed Audio')}</span>
              </button>
              <button type="button"
                className={`view-dropdown-item ${audioDisplayMode === 'spectral' ? 'active' : ''}`}
                onClick={() => onSetAudioDisplayMode('spectral')}
              >
                <span aria-hidden="true" className={`view-check ${audioDisplayMode === 'spectral' ? 'checked' : ''}`}>✓</span>
                <span>{t('Spectral Audio')}</span>
              </button>
              <button type="button"
                className="view-dropdown-item"
                onClick={onToggleAudioRegionEditMarkers}
              >
                <span aria-hidden="true" className={`view-check ${showAudioRegionEditMarkers ? 'checked' : ''}`}>✓</span>
                <span>{t('Audio Region Markers')}</span>
              </button>
              <button type="button"
                className="view-dropdown-item"
                onClick={onToggleTranscriptMarkers}
              >
                <span aria-hidden="true" className={`view-check ${showTranscriptMarkers ? 'checked' : ''}`}>✓</span>
                <span>{t('Transcript Markers')}</span>
              </button>
            </div>
          )}
        </div>
        <div className="timeline-slot-toggle timeline-slot-toggle-view">
          <button
            type="button"
            className={`timeline-tool-button ${slotGridActive ? 'active' : ''}`}
            onClick={onToggleSlotGrid}
            title={slotGridActive ? t('Back to Timeline (Ctrl+Shift+Scroll)') : t('Slot Grid View (Ctrl+Shift+Scroll)')}
            aria-label={slotGridActive ? t('Back to Timeline') : t('Slot Grid View')}
            aria-pressed={slotGridActive}
          >
            {slotGridActive
              ? <IconList className="timeline-tool-button-icon" size={18} stroke={2.2} aria-hidden="true" />
              : <IconLayoutGrid className="timeline-tool-button-icon" size={18} stroke={2.2} aria-hidden="true" />
            }
          </button>
        </div>
      </div>
        </>
      )}
      {(variant === 'full' || variant === 'zoom') && (
      <div className="timeline-zoom-controls" data-guided-target="timeline-zoom-controls">
        <button className="btn btn-sm btn-icon timeline-zoom-button" onClick={() => onSetZoom(zoom - 10)} title={t('Zoom out')}>
          <IconMinus size={14} stroke={2.4} aria-hidden="true" />
        </button>
        <button className="btn btn-sm btn-icon timeline-zoom-button" onClick={() => onSetZoom(zoom + 10)} title={t('Zoom in')}>
          <IconPlus size={14} stroke={2.4} aria-hidden="true" />
        </button>
        <button className="btn btn-sm btn-icon timeline-zoom-button" onClick={onFitToWindow} title={t('Fit composition to window')}>
          <IconArrowsMaximize size={14} stroke={2.2} aria-hidden="true" />
        </button>
      </div>
      )}
    </div>
  );
}

export const TimelineControls = memo(TimelineControlsComponent);
