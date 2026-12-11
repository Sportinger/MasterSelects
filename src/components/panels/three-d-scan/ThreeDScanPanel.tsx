import { ScanTrainingProgress } from './ScanTrainingProgress';
import {
  IconAlertTriangle,
  IconBox,
  IconCheck,
  IconFolderOpen,
  IconPhoto,
} from '@tabler/icons-react';
import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore, type DragEvent } from 'react';
import {
  BRUSH_RUNTIME_COMPRESSED_ESTIMATE_BYTES,
  formatScanBytes,
  getCheckingScanGpuCapability,
  probeScanGpuCapability,
  type ScanGpuCapability,
} from '../../../services/photogrammetry/scanCapability';
import { scanSourceManager } from '../../../services/photogrammetry/scanSourceRuntime';
import {
  inspectColmapDataset,
  type ColmapDatasetInspection,
} from '../../../services/photogrammetry/colmapDataset';
import {
  extractColmapDatasetArchive,
  isColmapDatasetArchive,
} from '../../../services/photogrammetry/colmapDatasetArchive';
import { createColmapSparsePreviewSplat } from '../../../services/photogrammetry/colmapSparsePreview';
import { createVirtualDirectoryHandle } from '../../../services/photogrammetry/virtualDirectoryHandle';
import { cameraSolvingManager } from '../../../services/photogrammetry/cameraSolvingManager';
import type { CameraSolveSourceContext } from '../../../services/photogrammetry/cameraSolvingContract';
import {
  type BrushTrainingPreset,
  type BrushTrainingSnapshot,
} from '../../../services/photogrammetry/brushRuntime';
import { brushTrainingManager } from '../../../services/photogrammetry/brushTrainingManager';
import { placeSplatOnTimeline } from '../../../services/photogrammetry/placeSplatOnTimeline';
import { brushPreviewRuntime } from '../../../services/photogrammetry/brushPreviewRuntime';
import { scanSplatFile } from '../../../services/photogrammetry/BrushTimelineSplat';
import {
  isSupportedScanVideo,
  sampleScanVideoWithTimes,
} from '../../../services/photogrammetry/videoFrameSampler';
import { useMediaStore } from '../../../stores/mediaStore';
import { resolveMediaFileSourceFile } from '../../../stores/mediaStore/slices/fileManage/sourceResolution';
import { useTimelineStore } from '../../../stores/timeline';
import { CameraSolveWorkspace } from './CameraSolveWorkspace';
import { ScanSourcePhotos } from './ScanSourcePhotos';
import './ThreeDScanPanel.css';
import { formatNumber, plural, t } from '../../../i18n';
import { tr } from '../../../i18n/rich';

const MIN_RECOMMENDED_PHOTOS = 20;
const MOBILE_VIDEO_FRAME_COUNT = 24;
const DESKTOP_VIDEO_FRAME_COUNT = 60;
const SPLAT_ACCEPT = '.ply,.compressed.ply,.splat,.ksplat,.spz,.sog,.lcc,.zip';

function describeError(error: unknown): string {
  if (error instanceof Error) return error.message;
  return String(error);
}

function phaseLabel(snapshot: BrushTrainingSnapshot): string {
  switch (snapshot.phase) {
    case 'loading-runtime': return t('Downloading GPU engine');
    case 'loading-dataset': return t('Loading registered views');
    case 'training': return t('Training splats');
    case 'paused': return t('Training paused');
    case 'completed': return t('Training complete');
    case 'cancelled': return t('Training cancelled');
    case 'error': return t('Training failed');
  }
}

function GaussianSplatWorkspace() {
  const importGaussianSplat = useMediaStore((state) => state.importGaussianSplat);
  const mediaFiles = useMediaStore((state) => state.files);
  const timelineClips = useTimelineStore((state) => state.clips);
  const selectedClipIds = useTimelineStore((state) => state.selectedClipIds);
  const primarySelectedClipId = useTimelineStore((state) => state.primarySelectedClipId);
  const photoInputRef = useRef<HTMLInputElement>(null);
  const videoInputRef = useRef<HTMLInputElement>(null);
  const datasetInputRef = useRef<HTMLInputElement>(null);
  const splatInputRef = useRef<HTMLInputElement>(null);
  const datasetFilesRef = useRef<File[]>([]);
  const cameraResultOpeningRef = useRef(false);
  const sourceState = useSyncExternalStore(scanSourceManager.subscribe, scanSourceManager.getSnapshot, scanSourceManager.getSnapshot);
  const sources = sourceState.photos;
  const solveSource = sourceState.source;
  const [gpu, setGpu] = useState<ScanGpuCapability>(getCheckingScanGpuCapability);
  const [dataset, setDataset] = useState<ColmapDatasetInspection | null>(null);
  const [preset, setPreset] = useState<BrushTrainingPreset>('preview');
  const trainingJob = useSyncExternalStore(
    brushTrainingManager.subscribe,
    brushTrainingManager.getSnapshot,
    brushTrainingManager.getSnapshot,
  );
  const cameraJob = useSyncExternalStore(
    cameraSolvingManager.subscribe,
    cameraSolvingManager.getSnapshot,
    cameraSolvingManager.getSnapshot,
  );
  const training = trainingJob.training;
  const cameraSolving = cameraJob.solving;
  const cameraSolvingActive = cameraJob.isStarting || Boolean(cameraSolving && ![
    'completed', 'cancelled', 'error',
  ].includes(cameraSolving.phase));
  const isInspecting = sourceState.busy;
  const [videoProgress, setVideoProgress] = useState<{ current: number; total: number } | null>(null);
  const [isExporting, setIsExporting] = useState(false);
  const [isDragActive, setIsDragActive] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const brushTrainingBlocked = gpu.status === 'limited';

  useEffect(() => {
    let active = true;
    void probeScanGpuCapability().then((capability) => {
      if (active) {
        setGpu(capability);
        if (capability.isMobile) setPreset('mobile');
      }
    });
    return () => { active = false; };
  }, []);

  const invalidateReconstruction = useCallback(() => {
    setDataset(null);
    datasetFilesRef.current = [];
    cameraSolvingManager.reset();
    brushTrainingManager.reset();
  }, []);

  const sourceProjectRef = useRef(sourceState.projectKey);
  useEffect(() => {
    if (sourceProjectRef.current === sourceState.projectKey) return;
    sourceProjectRef.current = sourceState.projectKey;
    setDataset(null); datasetFilesRef.current = [];
    setNotice(null);
  }, [sourceState.projectKey]);

  const appendPhotos = useCallback(async (candidateFiles: File[]) => {
    if (cameraSolvingActive || videoProgress || isInspecting) return;
    invalidateReconstruction();
    try { setNotice(await scanSourceManager.append(candidateFiles)); }
    catch (error) { setNotice(describeError(error)); }
  }, [cameraSolvingActive, videoProgress, isInspecting, invalidateReconstruction]);

  const removeSource = useCallback(async (key?: string) => {
    if (cameraSolvingActive || videoProgress || isInspecting) return;
    invalidateReconstruction();
    setNotice(null);
    try { await scanSourceManager.remove(key); }
    catch (error) { setNotice(describeError(error)); }
  }, [cameraSolvingActive, videoProgress, isInspecting, invalidateReconstruction]);

  const selectedTimelineVideo = useMemo(() => {
    const selectedClips = timelineClips.filter((candidate) => selectedClipIds.has(candidate.id));
    const primaryClip = selectedClips.find((candidate) => candidate.id === primarySelectedClipId);
    const orderedClips = primaryClip
      ? [primaryClip, ...selectedClips.filter((candidate) => candidate.id !== primaryClip.id)]
      : selectedClips;
    const clip = orderedClips.find((candidate) => candidate.source?.type === 'video')
      ?? orderedClips.find((candidate) => (
        candidate.source?.type !== 'audio'
        && candidate.file instanceof File
        && isSupportedScanVideo(candidate.file)
      ));
    if (!clip) return null;
    const mediaFileId = clip.mediaFileId ?? clip.source?.mediaFileId;
    const mediaFile = mediaFiles.find((candidate) => candidate.id === mediaFileId);
    const isVideo = mediaFile?.type === 'video'
      || clip.source?.type === 'video'
      || (clip.file instanceof File && isSupportedScanVideo(clip.file));
    return isVideo ? { clip, mediaFile } : null;
  }, [mediaFiles, primarySelectedClipId, selectedClipIds, timelineClips]);

  const addVideo = useCallback(async (
    file: File | undefined,
    range?: { startTime: number; endTime: number },
    sourceLabel = file?.name,
    sourceContext: Omit<CameraSolveSourceContext, 'sampleTimes'> | null = null,
  ) => {
    if (!file || cameraSolvingActive || videoProgress || isInspecting) return;
    const frameCount = gpu.isMobile ? MOBILE_VIDEO_FRAME_COUNT : DESKTOP_VIDEO_FRAME_COUNT;
    const signal = scanSourceManager.signal;
    const group = crypto.randomUUID();
    invalidateReconstruction();
    setVideoProgress({ current: 0, total: frameCount });
    setNotice(null);
    try {
      const rangeDuration = range ? Math.max(0.001, range.endTime - range.startTime) : 1;
      const frames = await sampleScanVideoWithTimes(file, {
        frameCount,
        maxResolution: null,
        startTime: range?.startTime,
        endTime: range?.endTime,
        signal,
        onFrame: async (frame) => {
          signal.throwIfAborted();
          await scanSourceManager.append([frame.file], sourceContext ? {
            ...sourceContext,
            sampleTimes: [Math.max(0, Math.min(
              sourceContext.clipDuration ?? rangeDuration,
              ((frame.sourceTime - (range?.startTime ?? 0)) / rangeDuration) * (sourceContext.clipDuration ?? rangeDuration),
            ))],
          } : null, group);
        },
        onProgress: (current, total) => setVideoProgress({ current, total }),
      });
      setNotice(plural(frames.length, 'Extracted {count} original-resolution frame from {source}.', 'Extracted {count} original-resolution frames from {source}.', { source: sourceLabel ?? file.name }));
    } catch (error) {
      if (!signal.aborted) setNotice(describeError(error));
    } finally { setVideoProgress(null); }
  }, [gpu.isMobile, cameraSolvingActive, videoProgress, isInspecting, invalidateReconstruction]);

  const addSelectedTimelineVideo = useCallback(async () => {
    if (!selectedTimelineVideo) {
      setNotice(t('Select a video clip in the timeline first.'));
      return;
    }
    const { clip, mediaFile } = selectedTimelineVideo;
    const file = mediaFile
      ? await resolveMediaFileSourceFile(mediaFile)
      : clip.file;
    if (!file) {
      setNotice(t('The source file for {name} is offline. Relink it in Media first.', { name: clip.name }));
      return;
    }
    await addVideo(file, {
      startTime: Math.max(0, clip.inPoint),
      endTime: Math.max(clip.inPoint, clip.outPoint),
    }, clip.name, {
      sourceClipId: clip.id,
      sourceClipName: clip.name,
      clipStartTime: clip.startTime,
      clipDuration: clip.duration,
    });
  }, [addVideo, selectedTimelineVideo]);

  const openDatasetFiles = useCallback(async (files: File[], preserveTraining = false) => {
    try {
      setNotice(null);
      const archive = files.length === 1 && isColmapDatasetArchive(files[0]) ? files[0] : null;
      const datasetFiles = archive
        ? await extractColmapDatasetArchive(archive)
        : files;
      const handle = createVirtualDirectoryHandle(datasetFiles);
      const inspection = await inspectColmapDataset(handle);
      if (!preserveTraining) brushTrainingManager.reset();
      datasetFilesRef.current = datasetFiles;
      setDataset(inspection);
      if (inspection.status === 'invalid') setNotice(inspection.message);
      return inspection;
    } catch (error) {
      setNotice(describeError(error));
      return null;
    }
  }, []);

  const solveCameraPoses = useCallback(async () => {
    const files = sources
      .filter((source) => source.quality !== 'error')
      .map((source) => source.file);
    if (isInspecting || videoProgress) return;
    if (files.length < 8) {
      setNotice(t('Camera solving needs at least 8 decodable overlapping photos.'));
      return;
    }
    setDataset(null);
    datasetFilesRef.current = [];
    brushTrainingManager.reset();
    setNotice(null);
    const result = await cameraSolvingManager.start(
      files,
      'browser-video-scan',
      gpu.isMobile ? 512 : 720,
      solveSource,
    );
    if (!result) {
      const error = cameraSolvingManager.getSnapshot().error;
      if (error) setNotice(error);
      return;
    }
    cameraResultOpeningRef.current = true;
    try {
      const inspection = await openDatasetFiles(result.files, true);
      if (inspection?.status === 'valid') {
        setNotice(plural(inspection.imageCount, 'Solved {count} camera view locally. Ready for GPU training.', 'Solved {count} camera views locally. Ready for GPU training.'));
      }
    } finally {
      cameraResultOpeningRef.current = false;
    }
  }, [gpu.isMobile, openDatasetFiles, solveSource, sources, isInspecting, videoProgress]);

  useEffect(() => {
    if (dataset || !cameraJob.hasResult || cameraResultOpeningRef.current) return;
    const result = cameraSolvingManager.getResult();
    if (sourceState.updatedAt && result && result.createdAt < sourceState.updatedAt) return;
    const files = cameraSolvingManager.getResultFiles();
    if (!files) return;
    cameraResultOpeningRef.current = true;
    void openDatasetFiles(files, true).finally(() => { cameraResultOpeningRef.current = false; });
  }, [cameraJob.hasResult, dataset, openDatasetFiles, sourceState.updatedAt]);

  const mediaDatasetArchive = useMemo(
    () => mediaFiles.toReversed().find((file) => /\.zip$/i.test(file.name)),
    [mediaFiles],
  );

  const openMediaDatasetArchive = useCallback(async () => {
    if (!mediaDatasetArchive) return;
    const file = await resolveMediaFileSourceFile(mediaDatasetArchive);
    if (!file) {
      setNotice(t('{name} is offline. Relink it in Media first.', { name: mediaDatasetArchive.name }));
      return;
    }
    await openDatasetFiles([file]);
  }, [mediaDatasetArchive, openDatasetFiles]);

  const ingestDroppedFiles = useCallback(async (files: File[]) => {
    const datasetArchive = files.find(isColmapDatasetArchive);
    if (datasetArchive) await openDatasetFiles([datasetArchive]);
    const remainingFiles = files.filter((file) => file !== datasetArchive);
    const video = remainingFiles.find(isSupportedScanVideo);
    const photos = remainingFiles.filter((file) => !isSupportedScanVideo(file));
    if (video) await addVideo(video);
    if (photos.length > 0) await appendPhotos(photos);
  }, [addVideo, appendPhotos, openDatasetFiles]);

  const handleDrop = useCallback((event: DragEvent<HTMLDivElement>) => {
    event.preventDefault();
    setIsDragActive(false);
    void ingestDroppedFiles(Array.from(event.dataTransfer.files));
  }, [ingestDroppedFiles]);

  const launchTraining = useCallback(async (
    inspection: ColmapDatasetInspection,
    trainingPreset: BrushTrainingPreset,
  ) => {
    if (inspection.status !== 'valid' || gpu.status !== 'ready' || brushTrainingBlocked) return;
    brushTrainingManager.reset();
    setNotice(null);
    await brushTrainingManager.start(datasetFilesRef.current, trainingPreset, inspection.name, sourceState.updatedAt);
    const error = brushTrainingManager.getSnapshot().error;
    if (error) setNotice(error);
  }, [brushTrainingBlocked, gpu.status, sourceState.updatedAt]);

  const startTraining = useCallback(async () => {
    if (dataset) await launchTraining(dataset, preset);
  }, [dataset, launchTraining, preset]);

  const addTrainingToMedia = useCallback(async () => {
    if (!trainingJob.datasetName) return;
    setIsExporting(true);
    setNotice(null);
    try {
      const file = scanSplatFile(await brushTrainingManager.exportPly(), trainingJob.datasetName, 'trained');
      const imported = await importGaussianSplat(file);
      const camera = brushPreviewRuntime.getSnapshot().cameraPath;
      await placeSplatOnTimeline(file, imported, camera);
      setNotice(camera
        ? t('{name} is in Media and on the timeline with its training camera.', { name: file.name })
        : t('{name} is in Media and on the timeline.', { name: file.name }));
    } catch (error) {
      setNotice(describeError(error));
    } finally {
      setIsExporting(false);
    }
  }, [importGaussianSplat, trainingJob.datasetName]);

  const addSparsePreviewToMedia = useCallback(async () => {
    if (!dataset || dataset.status !== 'valid') return;
    setIsExporting(true);
    setNotice(null);
    try {
      const result = await createColmapSparsePreviewSplat(dataset.handle, dataset.name);
      const imported = await importGaussianSplat(result.file);
      await placeSplatOnTimeline(result.file, imported);
      setNotice(plural(result.pointCount, '{name} is in Media and on the timeline with {points} sparse splat.', '{name} is in Media and on the timeline with {points} sparse splats.', {
        name: result.file.name, points: formatNumber(result.pointCount),
      }));
    } catch (error) {
      setNotice(describeError(error));
    } finally {
      setIsExporting(false);
    }
  }, [dataset, importGaussianSplat]);

  const importExistingSplat = useCallback(async (file: File | undefined) => {
    if (!file) return;
    try {
      await importGaussianSplat(file);
      setNotice(t('{name} was added to Media.', { name: file.name }));
    } catch (error) {
      setNotice(describeError(error));
    }
  }, [importGaussianSplat]);

  const goodPhotoCount = useMemo(
    () => sources.filter((source) => source.quality === 'good').length,
    [sources],
  );
  const photoReady = goodPhotoCount >= MIN_RECOMMENDED_PHOTOS;
  const datasetReady = dataset?.status === 'valid';
  const canTrain = datasetReady && gpu.status === 'ready' && !brushTrainingBlocked
    && !training && !trainingJob.isStarting && !cameraSolvingActive;

  return (
    <div
      className={`three-d-scan-panel ${isDragActive ? 'drop-target' : ''}`}
      onDragEnter={(event) => { event.preventDefault(); setIsDragActive(true); }}
      onDragOver={(event) => event.preventDefault()}
      onDragLeave={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setIsDragActive(false);
      }}
      onDrop={handleDrop}
      onPointerUpCapture={(event) => {
        const control = (event.target as HTMLElement).closest('button, select');
        if (control instanceof HTMLElement) control.blur();
      }}
    >
      <input
        ref={photoInputRef}
        className="scan-hidden-input"
        type="file"
        accept="image/*,.heic,.heif"
        multiple
        onChange={(event) => {
          void appendPhotos(Array.from(event.currentTarget.files ?? []));
          event.currentTarget.value = '';
        }}
      />
      <input
        ref={videoInputRef}
        className="scan-hidden-input"
        type="file"
        accept="video/*,.m4v,.mkv,.mov,.mp4,.webm"
        onChange={(event) => {
          void addVideo(event.currentTarget.files?.[0]);
          event.currentTarget.value = '';
        }}
      />
      <input
        ref={datasetInputRef}
        className="scan-hidden-input"
        type="file"
        accept=".zip,application/zip"
        data-testid="scan-dataset-input"
        onChange={(event) => {
          void openDatasetFiles(Array.from(event.currentTarget.files ?? []));
          event.currentTarget.value = '';
        }}
      />
      <input
        ref={splatInputRef}
        className="scan-hidden-input"
        type="file"
        accept={SPLAT_ACCEPT}
        onChange={(event) => {
          void importExistingSplat(event.currentTarget.files?.[0]);
          event.currentTarget.value = '';
        }}
      />

      <div className="three-d-scan-header">
        <span className="three-d-scan-count">
          {sources.length > 0 ? plural(sources.length, '{count} photo', '{count} photos') : dataset?.name ?? trainingJob.datasetName ?? t('New browser scan')}
        </span>
        <div className="three-d-scan-actions">
          <button className="btn btn-sm" onClick={() => splatInputRef.current?.click()}>{t('Import splat')}</button>
          <button
            className="btn btn-sm"
            title={t('Open a zipped COLMAP dataset')}
            onClick={() => datasetInputRef.current?.click()}
          >
            {t('Dataset')}
          </button>
          {mediaDatasetArchive && (
            <button
              className="btn btn-sm"
              title={t('Open {name} from Media', { name: mediaDatasetArchive.name })}
              onClick={() => void openMediaDatasetArchive()}
            >
              {t('Media ZIP')}
            </button>
          )}
          <button
            className="btn btn-sm"
            disabled={!selectedTimelineVideo || isInspecting || !!videoProgress || cameraSolvingActive}
            onClick={() => void addSelectedTimelineVideo()}
            title={selectedTimelineVideo ? t('Extract frames from {name}', { name: selectedTimelineVideo.clip.name }) : t('Select a timeline video clip')}
          >
            {t('Timeline')}
          </button>
          <button className="btn btn-sm" disabled={isInspecting || !!videoProgress || cameraSolvingActive} title={t('Extract frames at original resolution')} onClick={() => videoInputRef.current?.click()}>{t('+ Video')}</button>
          <button className="btn btn-sm scan-add-button" disabled={isInspecting || !!videoProgress || cameraSolvingActive} onClick={() => photoInputRef.current?.click()}>{t('+ Add photos')}</button>
        </div>
      </div>

      <div className="three-d-scan-content">
        <aside className="scan-workflow" aria-label={t('3D scan workflow')}>
          <div className={`scan-workflow-step ${photoReady ? 'complete' : sources.length ? 'active' : ''}`}>
            <span>1</span><div><strong>{t('Photos')}</strong><small>{sources.length ? t('{count} usable', { count: goodPhotoCount }) : t('Add a capture set')}</small></div>
          </div>
          <div className={`scan-workflow-step ${datasetReady || training ? 'complete' : cameraSolvingActive ? 'active' : dataset ? 'warning' : ''}`}>
            <span>2</span><div><strong>{t('Camera poses')}</strong><small>{datasetReady ? t('COLMAP ready') : cameraSolvingActive ? t('Solving locally') : t('Solve in browser')}</small></div>
          </div>
          <div className={`scan-workflow-step ${training ? 'active' : ''}`}>
            <span>3</span><div><strong>{t('GPU train')}</strong><small>{training ? phaseLabel(training) : t('{size} on first use', { size: formatScanBytes(BRUSH_RUNTIME_COMPRESSED_ESTIMATE_BYTES) })}</small></div>
          </div>
        </aside>

        <main className="scan-stage">
          {sources.length === 0 && !dataset && !training ? (
            <div className="scan-empty">
              <IconPhoto size={40} stroke={1.25} />
              <strong>{t('Drop object photos or a video here')}</strong>
              <span>{t('Use a slow orbit with the subject still and fully visible')}</span>
              <div className="scan-empty-actions">
                <button className="btn btn-sm" disabled={!selectedTimelineVideo || isInspecting || !!videoProgress || cameraSolvingActive} onClick={() => void addSelectedTimelineVideo()}>
                  {t('Use timeline clip')}
                </button>
                {mediaDatasetArchive && (
                  <button className="btn btn-sm" onClick={() => void openMediaDatasetArchive()}>{t('Use Media ZIP')}</button>
                )}
                <button className="btn btn-sm" onClick={() => photoInputRef.current?.click()}>{t('Add photos')}</button>
              </div>
            </div>
          ) : (
            <>
              <ScanSourcePhotos sources={sources} busy={isInspecting || !!videoProgress || cameraSolvingActive}
                goodPhotoCount={goodPhotoCount} canSolve={photoReady} showSolve={!dataset}
                solving={cameraSolvingActive} onRemove={removeSource} onSolve={solveCameraPoses} />

              {!dataset && (cameraJob.isStarting || cameraSolving || cameraJob.error) && (
                <section className={`scan-section scan-training ${cameraSolving?.phase ?? 'loading-runtime'}`}>
                  <div className="scan-section-heading">
                    <div>
                      <strong>{cameraJob.error ? t('Camera solving failed') : t('Solving camera poses')}</strong>
                      <span>{cameraJob.error ?? cameraSolving?.message ?? t('Loading browser vision engine')}</span>
                    </div>
                    <IconBox size={18} />
                  </div>
                  <div className="scan-progress">
                    <span style={{ width: `${cameraSolving ? Math.min(100, cameraSolving.current / Math.max(1, cameraSolving.total) * 100) : 0}%` }} />
                  </div>
                  <div className="scan-metrics">
                    <span>{tr('{count} cameras', { count: <strong>{cameraSolving?.registeredImages ?? 0}</strong> })}</span>
                    <span>{tr('{value} points', { value: <strong>{formatNumber(cameraSolving?.pointCount ?? 0)}</strong> })}</span>
                    <span>{tr('{value} frames', {
                      value: <strong>{cameraSolving?.current ?? 0}/{cameraSolving?.total ?? sources.length}</strong>,
                    })}</span>
                  </div>
                  <div className="scan-training-actions">
                    {cameraSolvingActive && <button className="btn btn-sm" onClick={() => cameraSolvingManager.cancel()}>{t('Cancel')}</button>}
                    {cameraJob.error && <button className="btn btn-sm" onClick={() => cameraSolvingManager.reset()}>{t('Reset')}</button>}
                  </div>
                </section>
              )}

              {dataset && (
                <section className={`scan-section scan-dataset ${dataset.status}`}>
                  <div className="scan-section-heading">
                    <div><strong>{dataset.name}</strong><span>{t(dataset.message)}</span></div>
                    {dataset.status === 'valid' ? <IconCheck size={17} /> : <IconAlertTriangle size={17} />}
                  </div>
                </section>
              )}

              {!training && datasetReady && (
                <section className="scan-section scan-train-setup">
                  <div className="scan-section-heading"><div><strong>{t('Gaussian splat training')}</strong><span>{t('Runs locally on the selected GPU')}</span></div></div>
                  <label className="scan-preset-row">
                    <span>{t('Preset')}</span>
                    <select value={preset} onChange={(event) => setPreset(event.target.value as BrushTrainingPreset)}>
                      <option value="preview">{t('Draft · 500 steps / every 4th image')}</option>
                      <option value="mobile">{t('Mobile · 720p / 60K splats')}</option>
                      <option value="balanced">{t('Balanced · 960p / 100K splats')}</option>
                      <option value="quality">{t('Quality · 1080p / 120K splats')}</option>
                    </select>
                  </label>
                  <p className="scan-inline-note">
                    {t('The rough preview uses sparse COLMAP points to check framing. It is not a trained Gaussian splat.')}
                  </p>
                  <button className="btn btn-export scan-train-button" disabled={isExporting} onClick={() => void addSparsePreviewToMedia()}>
                    {isExporting ? t('Creating rough preview…') : t('Create rough preview on timeline')}
                  </button>
                  <button className="btn btn-export scan-train-button" disabled={!canTrain} onClick={() => void startTraining()}>
                    {brushTrainingBlocked
                      ? t('Brush training unavailable on this GPU')
                        : trainingJob.isStarting
                        ? t('Loading engine…')
                        : gpu.status === 'ready'
                          ? t('Start GPU training')
                          : t('GPU training unavailable')}
                  </button>
                  {brushTrainingBlocked && (
                    <p className="scan-inline-note warning">
                      {t('Brush training needs WebGPU subgroup support on this device. Instant sparse preview remains available.')}
                    </p>
                  )}
                </section>
              )}

              {training && <ScanTrainingProgress job={trainingJob} label={phaseLabel(training)}
                isExporting={isExporting} onExport={addTrainingToMedia} />}
            </>
          )}
        </main>
      </div>

      <footer className={`scan-status-bar ${brushTrainingBlocked ? 'limited' : gpu.status}`}>
        <span className="scan-status-dot" />
        <span>{gpu.adapterName}</span>
        <span className="scan-status-message">
          {brushTrainingBlocked ? t('Rough preview available; this GPU lacks subgroup support.') : t(gpu.message)}
        </span>
      </footer>

      <div className="scan-inline-note scan-source-persistence" role="status">
        {sourceState.error ?? (sourceState.busy
          ? t('Saving or restoring source photos…')
          : sourceState.persistence === 'project'
            ? plural(sources.length, '{count} source photo saved in project · Video extraction: original resolution', '{count} source photos saved in project · Video extraction: original resolution')
            : t('Open a project to save source photos · Video extraction: original resolution'))}
        {sourceState.error && <button className="btn btn-sm" disabled={sourceState.busy}
          onClick={() => void scanSourceManager.retry().catch(error => setNotice(describeError(error)))}>{t('Retry')}</button>}
      </div>
      {trainingJob.error && !training && <div className="scan-notice" role="alert">{trainingJob.error}</div>}
      {notice && <div className="scan-notice" role="status">{notice}</div>}
      {(isInspecting || videoProgress) && (
        <div className="scan-busy">
          {videoProgress
            ? t('Extracting video frames… {current}/{total}', { current: videoProgress.current, total: videoProgress.total })
            : t('Inspecting photos…')}
        </div>
      )}
      {isDragActive && <div className="scan-drop-overlay"><IconFolderOpen size={28} /><span>{t('Drop photos to add them')}</span></div>}
    </div>
  );
}

export function ThreeDScanPanel() {
  const [workspace, setWorkspace] = useState<'splat' | 'camera'>('splat');
  return (
    <div className="three-d-tools-panel">
      <div className="scan-mode-switch" role="tablist" aria-label={t('3D reconstruction mode')}>
        <button
          role="tab"
          aria-selected={workspace === 'splat'}
          className={workspace === 'splat' ? 'active' : ''}
          onClick={() => setWorkspace('splat')}
        >
          {t('Gaussian Splat')}
        </button>
        <button
          role="tab"
          aria-selected={workspace === 'camera'}
          className={workspace === 'camera' ? 'active' : ''}
          onClick={() => setWorkspace('camera')}
        >
          {t('Camera Solve')}
        </button>
      </div>
      <div className="scan-mode-body" hidden={workspace !== 'splat'}>
        <GaussianSplatWorkspace />
      </div>
      <div className="scan-mode-body" hidden={workspace !== 'camera'}>
        <CameraSolveWorkspace
          active={workspace === 'camera'}
          onUseForSplat={() => setWorkspace('splat')}
        />
      </div>
    </div>
  );
}
