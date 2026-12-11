// Export Panel - embedded panel for frame-by-frame video export

import { useCallback, useMemo, useState, type DragEvent as ReactDragEvent } from 'react';
import './ExportPanel.css';
import './ExportInspector.css';
import { Logger } from '../../services/logger';
import { projectFileService } from '../../services/project/ProjectFileService';
import { useShallow } from 'zustand/react/shallow';
import { useTimelineStore } from '../../stores/timeline';
import { useMediaStore } from '../../stores/mediaStore';
import { resolveExportRange } from './exportRange';
import { useExportLayerNotes } from './useExportLayerNotes';
import { supportsNativeVideoAlpha } from './exportAlphaSupport';
import { useExportState } from './useExportState';
import { useExportCompositionMatch } from './useExportCompositionMatch';
import { ExportProgressView } from './ExportProgressView';
import {
  buildExportSettingsState,
  formatExportTime,
} from './exportSettingsState';
import { useExportRunController } from './useExportRunController';
import {
  useExportStore,
  type BatchExportData,
  type BatchExportSource,
} from '../../stores/exportStore';
import { ExportInspectorSections } from './panel/ExportInspectorSections';
import { ExportRenderQualitySection } from './panel/ExportRenderQualitySection';
import { ExportActionFooter } from './panel/ExportActionFooter';
import { ExportPresetSection } from './panel/ExportPresetSection';
import { useLinuxAacExportNotice } from './useLinuxAacExportNotice';
import { useExportStorageCheck } from './useExportStorageCheck';
import { reportExportStartFailure } from './exportStartFailure';
import { ExportStorageNotice } from './ExportStorageNotice';
import { GlyphArtifactExportSection } from './panel/GlyphArtifactExportSection';
import type {
  ExportBasicsActions,
  ExportBasicsAudioState,
  ExportBasicsDisplayState,
  ExportBasicsGifState,
  ExportBasicsImageState,
  ExportBasicsModeState,
  ExportBasicsOptionState,
  ExportBasicsTimeState,
  ExportBasicsVideoState,
} from './panel/exportBasicsTypes';
import { resolveStoryboardExportGuard } from '../../services/storyboard/animatic/exportPolicy';
import type { StoryboardAnimaticRenderMode } from '../../services/storyboard/animatic/types';
import { StoryboardExportModeControl } from './storyboard/StoryboardExportModeControl';
import { BatchExportQueue } from './batch/BatchExportQueue';
import { useBatchExportController } from './batch/useBatchExportController';
import {
  clearExportMediaDragIds,
  EXPORT_MEDIA_IDS_MIME_TYPE,
  readExportMediaIdsFromDataTransfer,
} from '../timeline/utils/externalDragSession';
import { plural, t } from '../../i18n';

const log = Logger.create('ExportPanel');
const EMPTY_BATCH_EXPORT: BatchExportData = {
  enabled: false,
  useSharedSettings: false,
  selectedJobId: null,
  jobs: [],
};

export function ExportPanel() {
  const [setupStatus, setSetupStatus] = useState<string | null>(null);
  const [isBatchDragOver, setIsBatchDragOver] = useState(false);
  const [storyboardExportMode, setStoryboardExportMode] = useState<
    Exclude<StoryboardAnimaticRenderMode, 'preview'>
  >('normal-export');
  const { duration, inPoint, outPoint, playheadPosition, clips, tracks, startExport, setExportProgress, endExport } = useTimelineStore(useShallow(s => ({
    duration: s.duration,
    inPoint: s.inPoint,
    outPoint: s.outPoint,
    playheadPosition: s.playheadPosition,
    clips: s.clips,
    tracks: s.tracks,
    startExport: s.startExport,
    setExportProgress: s.setExportProgress,
    endExport: s.endExport,
  })));
  const { composition, compositions, getActiveComposition, mediaFiles } = useMediaStore(useShallow(s => ({
    composition: s.compositions.find((candidate) => candidate.id === s.activeCompositionId),
    compositions: s.compositions,
    getActiveComposition: s.getActiveComposition,
    mediaFiles: s.files,
  })));
  const {
    batch,
    presets,
    selectedPresetId,
    setSelectedPresetId,
    savePreset,
    updatePreset,
    loadPreset,
    setSettings,
    enqueueBatchJobs,
    removeBatchJob,
    clearBatchJobs,
    setBatchEnabled,
    setBatchUseSharedSettings,
    setSelectedBatchJobId,
    updateBatchJobSettings,
    replaceBatchJobSettings,
  } = useExportStore(useShallow((state) => ({
    batch: state.batch ?? EMPTY_BATCH_EXPORT,
    presets: state.presets,
    selectedPresetId: state.selectedPresetId,
    setSelectedPresetId: state.setSelectedPresetId,
    savePreset: state.savePreset,
    updatePreset: state.updatePreset,
    loadPreset: state.loadPreset,
    setSettings: state.setSettings,
    enqueueBatchJobs: state.enqueueBatchJobs,
    removeBatchJob: state.removeBatchJob,
    clearBatchJobs: state.clearBatchJobs,
    setBatchEnabled: state.setBatchEnabled,
    setBatchUseSharedSettings: state.setBatchUseSharedSettings,
    setSelectedBatchJobId: state.setSelectedBatchJobId,
    updateBatchJobSettings: state.updateBatchJobSettings,
    replaceBatchJobSettings: state.replaceBatchJobSettings,
  })));

  const selectedBatchJob = useMemo(() => (
    batch.jobs.find((job) => job.id === batch.selectedJobId) ?? batch.jobs[0]
  ), [batch.jobs, batch.selectedJobId]);
  const batchActive = batch.enabled && batch.jobs.length > 0 && !!selectedBatchJob;
  const selectedBatchJobId = selectedBatchJob?.id;
  const setEffectiveExportSettings = useCallback((patch: Parameters<typeof setSettings>[0]) => {
    if (batchActive && selectedBatchJobId) {
      updateBatchJobSettings(selectedBatchJobId, patch);
      return;
    }
    setSettings(patch);
  }, [batchActive, selectedBatchJobId, setSettings, updateBatchJobSettings]);

  // All export state, effects, and simple handlers extracted to hook
  const exportState = useExportState(composition, {
    settings: batchActive ? selectedBatchJob?.settings : undefined,
    setSettings: setEffectiveExportSettings,
  });
  const {
    encoder, setEncoder,
    width, height,
    customWidth, setCustomWidth, customHeight, setCustomHeight,
    useCustomResolution, setUseCustomResolution,
    fps, setFps, customFps, setCustomFps, useCustomFps, setUseCustomFps,
    matchCompositionResolution: storedMatchCompositionResolution,
    matchCompositionFrameRate: storedMatchCompositionFrameRate,
    setCompositionMatch,
    useInOut, setUseInOut, filename, setFilename,
    bitrate, setBitrate, containerFormat, setContainerFormat,
    videoCodec, setVideoCodec, codecSupport, codecSupportReady, rateControl, setRateControl,
    ffmpegCodec, ffmpegContainer,
    proresProfile, setProresProfile, dnxhrProfile, setDnxhrProfile,
    hapFormat, setHapFormat,
    ffmpegQuality, setFfmpegQuality, ffmpegBitrate, ffmpegRateControl,
    gifColors, setGifColors,
    gifDither, setGifDither,
    gifLoop, setGifLoop, gifLoopCount, setGifLoopCount,
    gifPaletteMode, setGifPaletteMode,
    gifOptimize, setGifOptimize,
    gifTransparency, setGifTransparency,
    gifAlphaThreshold, setGifAlphaThreshold,
    gifBayerScale, setGifBayerScale,
    isFFmpegLoading, isFFmpegReady, ffmpegLoadError,
    includeAlpha, setIncludeAlpha,
    stackedAlpha, setStackedAlpha,
    includeAudio, setIncludeAudio, audioOnlyFormat, setAudioOnlyFormat, audioSampleRate, setAudioSampleRate,
    audioBitrate, setAudioBitrate, normalizeAudio, setNormalizeAudio,
    videoEnabled, setVideoEnabled,
    visualMode, setVisualMode,
    imageFormat, setImageFormat,
    imageExportMode, setImageExportMode,
    imageQuality, setImageQuality,
    specialContainer, setSpecialContainer,
    isExporting, progress,
    ffmpegProgress, exportPhase,
    error, setError,
    isSupported, isAudioSupported, audioCodec,
    isFFmpegSupported, isFFmpegMultiThreaded,
    handleResolutionChange, loadFFmpeg,
    handleFFmpegContainerChange, handleFFmpegCodecChange,
  } = exportState;
  const {
    runtimeByJob,
    isRunning: isBatchRunning,
    overallProgress: batchOverallProgress,
    failedCount: batchFailedCount,
    runBatch,
    cancelBatch,
  } = useBatchExportController({ jobs: batch.jobs, mediaFiles });

  const selectedBatchMedia = batchActive
    ? mediaFiles.find((mediaFile) => mediaFile.id === selectedBatchJob?.mediaFileId)
    : undefined;
  const selectedBatchSourceType = selectedBatchJob?.mediaType;
  // Batch source jobs always cover the full source file; timeline In/Out only
  // belongs to the composition export path.
  const compositionRange = resolveExportRange({ duration, inPoint, outPoint }, useInOut);
  // What clips in the range render without: adjustment layer properties or effects, sound-driven nodes.
  const allLayerNotes = useExportLayerNotes(clips);
  const layerNotes = useMemo(() => allLayerNotes.filter(note => (
    note.startTime < compositionRange.endTime && note.startTime + note.duration > compositionRange.startTime
  )), [allLayerNotes, compositionRange.endTime, compositionRange.startTime]);
  const startTime = batchActive ? 0 : compositionRange.startTime;
  const endTime = batchActive
    ? Math.max(
        0.001,
        selectedBatchMedia?.type === 'image'
          ? 1 / Math.max(1, fps)
          : selectedBatchMedia?.duration ?? 1,
      )
    : compositionRange.endTime;
  const storyboardClips = clips ?? [];
  const storyboardTracks = tracks ?? [];
  const storyboardExportGuard = resolveStoryboardExportGuard({
    mode: storyboardExportMode,
    clips: storyboardClips,
    tracks: storyboardTracks,
    startTime,
    endTime,
  });
  const hasStoryboardScenesInRange = storyboardClips.some(clip =>
    clip.source?.type === 'storyboard' &&
    clip.startTime < endTime &&
    clip.startTime + clip.duration > startTime
  );
  const supportsNativeAlpha = supportsNativeVideoAlpha({
    encoder,
    ffmpegCodec,
    proresProfile,
    dnxhrProfile,
    hapFormat,
  });

  const formatTime = formatExportTime;
  const {
    actualWidth,
    actualHeight,
    actualFps,
    imageSequenceFrameCount,
    gifSizeRangeLabel,
    webCodecsAvailable,
    ffmpegAvailable,
    ffmpegCodecInfo,
    showFFmpegQualityControl,
    isWebCodecsEncoder,
    isXmlMode,
    isImageMode,
    isImageSequenceMode,
    imageSequenceFolderSupported,
    imageSequenceOutputLabel,
    isGifMode,
    isVideoMode,
    isAudioOnlyMode,
    currentContainerId,
    currentCodecLabel,
    methodMeta,
    selectedImageFormat,
    browserAudioExtension,
    browserAudioCodecLabel,
    browserAudioUnavailable,
    currentAudioCodecLabel,
    outputHeight,
    frameCount,
    displayOutputName,
    displayContainerLabel,
    estimatedSizeLabel,
    sizeStatLabel,
    webCodecsRateNote,
    exportDisabled,
    primaryExportLabel,
    usesBrowserProgress,
    showRangeInVideo,
    showRangeInAudio,
    quickResolutionPresets,
    quickFrameRatePresets,
    videoContainerFormats,
    webQualityPresets,
    audioSampleRatePresets,
    audioBitratePresets,
    selectedPresetName,
  } = buildExportSettingsState({
    composition,
    presets,
    selectedPresetId,
    durationStartTime: startTime,
    durationEndTime: endTime,
    playheadPosition,
    encoder,
    width,
    height,
    customWidth,
    customHeight,
    useCustomResolution,
    fps,
    customFps,
    useCustomFps,
    filename,
    bitrate,
    containerFormat,
    videoCodec,
    rateControl,
    ffmpegCodec,
    ffmpegContainer,
    hapFormat,
    ffmpegQuality,
    ffmpegBitrate,
    ffmpegRateControl,
    gifColors,
    gifDither,
    gifLoop,
    gifLoopCount,
    gifPaletteMode,
    gifOptimize,
    gifTransparency,
    gifAlphaThreshold,
    gifBayerScale,
    includeAlpha, stackedAlpha,
    includeAudio,
    audioOnlyFormat,
    audioSampleRate,
    audioBitrate,
    normalizeAudio,
    audioCodec,
    isAudioSupported,
    isSupported,
    isFFmpegSupported,
    isFFmpegLoading,
    isFFmpegMultiThreaded,
    videoEnabled,
    visualMode,
    imageFormat,
    imageExportMode,
    imageQuality,
    specialContainer,
    isExporting: isExporting || (batchActive && isBatchRunning),
  });
  useLinuxAacExportNotice({
    usesBrowserMp4Audio: isVideoMode && !isGifMode && isWebCodecsEncoder && containerFormat === 'mp4'
      && includeAudio && !browserAudioUnavailable,
    detectedAudioCodec: audioCodec,
    ffmpegAvailable,
  });
  const storageCheckSettings = useMemo(() => (
    !batchActive && isVideoMode && !isGifMode && isWebCodecsEncoder
      ? { bitrate, audioBitrate, includeAudio: includeAudio && !browserAudioUnavailable, startTime, endTime }
      : null
  ), [audioBitrate, batchActive, bitrate, browserAudioUnavailable, endTime, includeAudio, isGifMode, isVideoMode, isWebCodecsEncoder, startTime]);
  const { storageShortfall, confirmExportFits } = useExportStorageCheck(storageCheckSettings);
  const compositionMatchingAvailable = !batchActive && !!composition;
  const {
    match: { resolution: matchCompositionResolution, frameRate: matchCompositionFrameRate },
    mismatch: compositionMismatch,
    setMatchResolution: setMatchCompositionResolution,
    setMatchFrameRate: setMatchCompositionFrameRate,
    setMatchBoth: handleCompositionSettingsMatchChange,
  } = useExportCompositionMatch({
    available: compositionMatchingAvailable,
    composition,
    compositions,
    settings: {
      width, height, customWidth, customHeight, useCustomResolution,
      fps, customFps, useCustomFps,
      matchCompositionResolution: storedMatchCompositionResolution,
      matchCompositionFrameRate: storedMatchCompositionFrameRate,
    },
    applySettings: setEffectiveExportSettings,
    setCompositionMatch,
  });

  const { handleCancel, handleFinishEarly, handlePrimaryExport } = useExportRunController({
    exportState,
    playheadPosition,
    startExport,
    setExportProgress,
    endExport,
    getActiveComposition,
    selectedImageFormat,
    isXmlMode,
    isImageMode,
    isImageSequenceMode,
    isGifMode,
    isWebCodecsEncoder,
    storyboardExportMode: isVideoMode ? storyboardExportMode : 'normal-export',
  });

  const handleQuickResolutionPreset = useCallback((value: string) => {
    setUseCustomResolution(false);
    handleResolutionChange(value);
  }, [handleResolutionChange, setUseCustomResolution]);

  const handleQuickFpsPreset = useCallback((value: number) => {
    setUseCustomFps(false);
    setFps(value);
  }, [setFps, setUseCustomFps]);

  const handleQuickBitratePreset = useCallback((value: number) => {
    setRateControl('vbr');
    setBitrate(value);
  }, [setBitrate, setRateControl]);

  const handleBatchDragOver = useCallback((event: ReactDragEvent<HTMLDivElement>) => {
    const hasBatchType = Array.from(event.dataTransfer.types).includes(EXPORT_MEDIA_IDS_MIME_TYPE);
    const hasBatchIds = hasBatchType || readExportMediaIdsFromDataTransfer(event.dataTransfer).length > 0;
    if (!hasBatchIds || isBatchRunning) return;
    event.preventDefault();
    event.stopPropagation();
    event.dataTransfer.dropEffect = 'copy';
    setIsBatchDragOver(true);
  }, [isBatchRunning]);

  const handleBatchDragLeave = useCallback((event: ReactDragEvent<HTMLDivElement>) => {
    const relatedTarget = event.relatedTarget;
    if (relatedTarget instanceof Node && event.currentTarget.contains(relatedTarget)) return;
    setIsBatchDragOver(false);
  }, []);

  const handleBatchDrop = useCallback((event: ReactDragEvent<HTMLDivElement>) => {
    const mediaIds = readExportMediaIdsFromDataTransfer(event.dataTransfer);
    setIsBatchDragOver(false);
    clearExportMediaDragIds();
    if (mediaIds.length === 0 || isBatchRunning) return;

    event.preventDefault();
    event.stopPropagation();
    const mediaById = new Map(mediaFiles.map((mediaFile) => [mediaFile.id, mediaFile]));
    const sources = mediaIds.flatMap<BatchExportSource>((mediaFileId) => {
      const mediaFile = mediaById.get(mediaFileId);
      if (!mediaFile || (mediaFile.type !== 'video' && mediaFile.type !== 'audio' && mediaFile.type !== 'image')) {
        return [];
      }
      return [{
        mediaFileId: mediaFile.id,
        sourceName: mediaFile.name,
        mediaType: mediaFile.type,
      }];
    });
    if (sources.length > 0) {
      enqueueBatchJobs(sources);
    }
  }, [enqueueBatchJobs, isBatchRunning, mediaFiles]);

  const saveCurrentSetup = useCallback(() => {
    try {
      const suggestedName = selectedPresetName || filename || 'Export Preset';
      const nextName = window.prompt(t('Preset name'), suggestedName);
      if (nextName === null) {
        return;
      }

      const result = savePreset(nextName, batchActive ? selectedBatchJob?.settings : undefined);
      if (!result) {
        setSetupStatus(t('Preset name required'));
        return;
      }

      const sessionOnly = !projectFileService.isProjectOpen();
      setSetupStatus(result.overwritten
        ? (sessionOnly ? t('Preset updated (session only)') : t('Preset updated'))
        : (sessionOnly ? t('Preset saved (session only)') : t('Preset saved')));
    } catch (error) {
      log.error('Failed to save export setup', error);
      setSetupStatus(t('Preset save failed'));
    }
  }, [batchActive, filename, savePreset, selectedBatchJob, selectedPresetName]);

  const updateCurrentSetup = useCallback(() => {
    try {
      if (!selectedPresetId) {
        setSetupStatus(presets.length > 0 ? t('Select a preset') : t('No presets saved'));
        return;
      }

      const updatedPreset = updatePreset(
        selectedPresetId,
        batchActive ? selectedBatchJob?.settings : undefined,
      );
      if (!updatedPreset) {
        setSetupStatus(t('Preset not found'));
        return;
      }

      setSetupStatus(projectFileService.isProjectOpen() ? t('Preset updated') : t('Preset updated (session only)'));
    } catch (error) {
      log.error('Failed to update export setup', error);
      setSetupStatus(t('Preset update failed'));
    }
  }, [batchActive, presets.length, selectedBatchJob, selectedPresetId, updatePreset]);

  const handlePresetSelection = useCallback((presetId: string | null) => {
    setSelectedPresetId(presetId);
    if (!presetId) {
      setSetupStatus(null);
      return;
    }

    try {
      const preset = presets.find(candidate => candidate.id === presetId);
      let loaded = false;
      if (batchActive && selectedBatchJob) {
        if (preset) {
          replaceBatchJobSettings(selectedBatchJob.id, preset.settings);
          loaded = true;
        }
      } else {
        loaded = loadPreset(presetId);
      }
      setSetupStatus(loaded ? t('Preset loaded') : t('Preset not found'));
    } catch (error) {
      log.error('Failed to load export setup', error);
      setSetupStatus(t('Preset load failed'));
    }
  }, [batchActive, loadPreset, presets, replaceBatchJobSettings, selectedBatchJob, setSelectedPresetId]);

  const basicsMode: ExportBasicsModeState = {
    encoder,
    isWebCodecsEncoder,
    webCodecsAvailable,
    ffmpegAvailable,
    isFFmpegLoading,
    isFFmpegReady,
    ffmpegLoadError,
    isXmlMode,
    isImageMode,
    isImageSequenceMode,
    imageSequenceFolderSupported,
    imageSequenceOutputLabel,
    isGifMode,
    isVideoMode,
    isAudioOnlyMode,
    videoEnabled,
    includeAudio,
    isAudioSupported,
    browserAudioUnavailable,
    showRangeInVideo: batchActive ? false : showRangeInVideo,
    showRangeInAudio: batchActive ? false : showRangeInAudio,
    showFFmpegQualityControl,
    supportsNativeAlpha,
  };

  const basicsDisplay: ExportBasicsDisplayState = {
    displayOutputName,
    displayContainerLabel,
    currentContainerId,
    currentCodecLabel,
    currentAudioCodecLabel,
    browserAudioExtension,
    browserAudioCodecLabel,
    methodMeta,
    ffmpegCodecInfo: ffmpegCodecInfo ?? null,
    estimatedSizeLabel,
    sizeStatLabel,
    webCodecsRateNote,
    gifSizeRangeLabel,
  };

  const basicsVideo: ExportBasicsVideoState = {
    compositionMatchingAvailable,
    matchCompositionFrameRate,
    matchCompositionResolution,
    compositionSizeNote: compositionMismatch.resolution,
    compositionFrameRateNote: compositionMismatch.frameRate,
    width,
    height,
    customWidth,
    customHeight,
    useCustomResolution,
    actualWidth,
    actualHeight,
    outputHeight,
    fps,
    customFps,
    useCustomFps,
    actualFps,
    frameCount,
    bitrate,
    rateControl,
    containerFormat,
    videoCodec,
    codecSupport,
    codecSupportReady,
    ffmpegCodec,
    ffmpegContainer,
    proresProfile,
    dnxhrProfile,
    hapFormat,
    ffmpegQuality,
    includeAlpha,
    stackedAlpha,
  };

  const basicsGif: ExportBasicsGifState = {
    gifColors,
    gifDither,
    gifLoop,
    gifLoopCount,
    gifPaletteMode,
    gifOptimize,
    gifTransparency,
    gifAlphaThreshold,
    gifBayerScale,
  };

  const basicsImage: ExportBasicsImageState = {
    imageFormat,
    imageExportMode,
    imageQuality,
    selectedImageFormat,
    imageSequenceFrameCount,
  };

  const basicsAudio: ExportBasicsAudioState = {
    includeAudio,
    audioOnlyFormat,
    audioSampleRate,
    audioBitrate,
    normalizeAudio,
  };

  const basicsOptions: ExportBasicsOptionState = {
    videoContainerFormats,
    quickResolutionPresets,
    quickFrameRatePresets,
    webQualityPresets,
    audioSampleRatePresets,
    audioBitratePresets,
  };

  const basicsTime: ExportBasicsTimeState = {
    startTime,
    endTime,
    playheadPosition,
    formatTime,
  };

  const basicsActions: ExportBasicsActions = {
    setEncoder,
    setFilename,
    setContainerFormat,
    handleFFmpegContainerChange,
    setSpecialContainer,
    setVideoEnabled,
    setVisualMode,
    setIncludeAudio,
    setImageFormat,
    setImageExportMode,
    setImageQuality,
    handleQuickResolutionPreset,
    handleResolutionChange,
    setMatchCompositionResolution,
    setUseCustomResolution,
    setCustomWidth,
    setCustomHeight,
    handleQuickFpsPreset,
    setMatchCompositionFrameRate,
    setUseCustomFps,
    setFps,
    setCustomFps,
    setRateControl,
    setBitrate,
    handleQuickBitratePreset,
    setFfmpegQuality,
    handleFFmpegCodecChange,
    setVideoCodec,
    setProresProfile,
    setDnxhrProfile,
    setHapFormat,
    setIncludeAlpha,
    setStackedAlpha,
    setUseInOut,
    setAudioOnlyFormat,
    setAudioSampleRate,
    setAudioBitrate,
    setNormalizeAudio,
    setGifColors,
    setGifDither,
    setGifLoop,
    setGifLoopCount,
    setGifPaletteMode,
    setGifOptimize,
    setGifTransparency,
    setGifAlphaThreshold,
    setGifBayerScale,
    loadFFmpeg,
  };

  const handlePanelPrimaryExport = useCallback(() => {
    if (batchActive) {
      void runBatch();
      return;
    }
    void confirmExportFits(filename, containerFormat).then(fits => { if (fits) handlePrimaryExport(); }, failure => reportExportStartFailure(failure, setError));
  }, [batchActive, confirmExportFits, containerFormat, filename, handlePrimaryExport, runBatch, setError]);

  const handleToggleBatchMode = useCallback(() => {
    if (isBatchRunning) return;
    setBatchEnabled(!batch.enabled);
  }, [batch.enabled, isBatchRunning, setBatchEnabled]);

  const handleToggleBatchSharedSettings = useCallback(() => {
    if (isBatchRunning) return;
    setBatchUseSharedSettings(!batch.useSharedSettings);
  }, [batch.useSharedSettings, isBatchRunning, setBatchUseSharedSettings]);

  const batchPrimaryLabel = isBatchRunning
    ? t('Encoding {percent}%', { percent: Math.round(batchOverallProgress) })
    : batchFailedCount > 0
      ? plural(batch.jobs.length, 'Export {count} again', 'Export {count} again')
      : plural(batch.jobs.length, 'Export {count} files', 'Export {count} files');

  // If neither encoder is supported, show error
  if (!webCodecsAvailable && !ffmpegAvailable) {
    return (
      <div className="export-panel" role="region" aria-label={t('Export')}>
        <div className="panel-header">
          <h3>{t('Export')}</h3>
        </div>
        <div className="export-error" role="alert">
          {t('No video encoder available. WebCodecs requires Chrome 94+ or Safari 16.4+. FFmpeg WASM requires WebAssembly support.')}
        </div>
      </div>
    );
  }

  // Beside the Export button and during the run, so it is seen before, while and after exporting.
  const layerNotesView = !batchActive && !isBatchRunning && (isVideoMode || isImageMode) && layerNotes.length > 0 && (
    <div className="export-inline-note export-inline-note-warning" role="status" data-testid="export-layer-notes">
      {layerNotes.map(note => <p key={`${note.clipId}:${note.note}`}>{note.note}</p>)}
    </div>
  );

  return (
    <div
      className="export-panel"
      role="region"
      aria-label={t('Export')}
      aria-busy={isExporting || isBatchRunning}
      onDragOver={handleBatchDragOver}
      onDragLeave={handleBatchDragLeave}
      onDrop={handleBatchDrop}
    >
      {isBatchDragOver && (
        <div className="export-batch-drop-overlay">
          {t('Add media to batch export')}
        </div>
      )}
      {!isExporting ? (
        <>
          <div className="export-form">
            <div className="export-settings-body" inert={isBatchRunning ? true : undefined}>
              <ExportPresetSection
                onSave={saveCurrentSetup}
                onSelectPreset={handlePresetSelection}
                onUpdate={updateCurrentSetup}
                presets={presets}
                selectedPresetId={selectedPresetId}
                setupStatus={setupStatus}
              />

              {!batchActive && isVideoMode && hasStoryboardScenesInRange && (
                <StoryboardExportModeControl
                  mode={storyboardExportMode}
                  warnings={storyboardExportGuard.warnings}
                  onChange={setStoryboardExportMode}
                />
              )}

              <ExportInspectorSections
                compositionSettingsMatch={matchCompositionResolution && matchCompositionFrameRate}
                filename={filename}
                filenameLocked={batchActive && batch.useSharedSettings}
                onCompositionSettingsMatchChange={handleCompositionSettingsMatchChange}
                showCompositionSync={compositionMatchingAvailable && (isVideoMode || isImageMode)}
                sourceMediaType={batchActive ? selectedBatchSourceType : undefined}
                mode={basicsMode}
                display={basicsDisplay}
                video={basicsVideo}
                image={basicsImage}
                gif={basicsGif}
                audio={basicsAudio}
                options={basicsOptions}
                time={basicsTime}
                useInOut={useInOut}
                actions={basicsActions}
              />

              {(isVideoMode || isImageMode) && <ExportRenderQualitySection />}

              <BatchExportQueue
                jobs={batch.jobs}
                selectedJobId={batch.selectedJobId}
                enabled={batch.enabled}
                useSharedSettings={batch.useSharedSettings}
                runtimeByJob={runtimeByJob}
                isRunning={isBatchRunning}
                onToggleEnabled={handleToggleBatchMode}
                onToggleSharedSettings={handleToggleBatchSharedSettings}
                onSelectJob={setSelectedBatchJobId}
                onRemoveJob={removeBatchJob}
                onClear={clearBatchJobs}
                onCancel={cancelBatch}
              />

              <GlyphArtifactExportSection />
            </div>
          </div>
          <div className="export-bottom-stack">
            {layerNotesView}
            {storageShortfall && <ExportStorageNotice shortfall={storageShortfall} />}
            {error && <div className="export-error" role="alert">{error}</div>}
            <ExportActionFooter
              disabled={exportDisabled || (!batchActive && isVideoMode && storyboardExportGuard.blocked)}
              estimatedSizeLabel={estimatedSizeLabel}
              label={batchActive ? batchPrimaryLabel : primaryExportLabel}
              onExport={handlePanelPrimaryExport}
            />
          </div>
        </>
      ) : (
        <>
          {layerNotesView}
          <ExportProgressView
            encoder={encoder}
            progress={progress}
            ffmpegProgress={ffmpegProgress}
            exportPhase={exportPhase}
            usesBrowserProgress={usesBrowserProgress}
            isImageSequenceMode={isImageSequenceMode}
            isGifMode={isGifMode}
            formatTime={formatTime}
            onCancel={handleCancel}
            onFinishEarly={handleFinishEarly}
          />
        </>
      )}
    </div>
  );
}
