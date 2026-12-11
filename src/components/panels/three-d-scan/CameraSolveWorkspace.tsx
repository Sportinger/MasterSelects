import {
  IconCamera,
  IconCheck,
  IconMovie,
  IconPlayerStop,
  IconRoute,
  IconSparkles,
} from '@tabler/icons-react';
import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { cameraSolvingManager } from '../../../services/photogrammetry/cameraSolvingManager';
import {
  CAMERA_SOLVE_RESOLUTION_OPTIONS,
  CAMERA_SOLVE_SAMPLING_OPTIONS,
  planCameraSolve,
  type CameraSolveResolutionPreset,
  type CameraSolveSamplingPreset,
} from '../../../services/photogrammetry/cameraSolveQuality';
import { parseSolvedCameraPath } from '../../../services/photogrammetry/cameraSolvePoses';
import {
  createCameraTrackFromSolve,
  stabilizeSourceClipFromSolve,
} from '../../../services/photogrammetry/cameraSolveTimelineOutputs';
import {
  isSupportedScanVideo,
} from '../../../services/photogrammetry/videoFrameSampler';
import { useMediaStore } from '../../../stores/mediaStore';
import { resolveMediaFileSourceFile } from '../../../stores/mediaStore/slices/fileManage/sourceResolution';
import { useTimelineStore } from '../../../stores/timeline';
import './CameraSolveWorkspace.css';
import { formatNumber, plural, t, getLanguage } from '../../../i18n';
import { tr } from '../../../i18n/rich';

interface CameraSolveWorkspaceProps {
  active: boolean;
  onUseForSplat(): void;
}

function describeError(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

function formatSolveDate(timestamp: number): string {
  return new Intl.DateTimeFormat(getLanguage(), {
    hour: '2-digit',
    minute: '2-digit',
  }).format(new Date(timestamp));
}

export function CameraSolveWorkspace({ active, onUseForSplat }: CameraSolveWorkspaceProps) {
  const mediaFiles = useMediaStore((state) => state.files);
  const timelineFrameRate = useMediaStore((state) => (
    state.compositions.find((candidate) => candidate.id === state.activeCompositionId)?.frameRate ?? 30
  ));
  const timelineClips = useTimelineStore((state) => state.clips);
  const selectedClipIds = useTimelineStore((state) => state.selectedClipIds);
  const primarySelectedClipId = useTimelineStore((state) => state.primarySelectedClipId);
  const job = useSyncExternalStore(
    cameraSolvingManager.subscribe,
    cameraSolvingManager.getSnapshot,
    cameraSolvingManager.getSnapshot,
  );
  const attemptedRestoreRef = useRef(false);
  const [samplingQuality, setSamplingQuality] = useState<CameraSolveSamplingPreset>('balanced');
  const [resolutionQuality, setResolutionQuality] = useState<CameraSolveResolutionPreset>('balanced');
  const [strength, setStrength] = useState(75);
  const [notice, setNotice] = useState<string | null>(null);

  const selectedTimelineVideo = useMemo(() => {
    const selected = timelineClips.filter((candidate) => selectedClipIds.has(candidate.id));
    const primary = selected.find((candidate) => candidate.id === primarySelectedClipId);
    const ordered = primary
      ? [primary, ...selected.filter((candidate) => candidate.id !== primary.id)]
      : selected;
    const clip = ordered.find((candidate) => candidate.source?.type === 'video')
      ?? ordered.find((candidate) => (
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

  const solvePlan = useMemo(() => planCameraSolve(
    samplingQuality,
    resolutionQuality,
    selectedTimelineVideo
      ? Math.max(0.001, selectedTimelineVideo.clip.outPoint - selectedTimelineVideo.clip.inPoint)
      : 10,
    selectedTimelineVideo?.mediaFile?.fps ?? timelineFrameRate,
  ), [resolutionQuality, samplingQuality, selectedTimelineVideo, timelineFrameRate]);

  useEffect(() => {
    if (!active || attemptedRestoreRef.current || job.hasResult || job.isStarting) return;
    attemptedRestoreRef.current = true;
    void cameraSolvingManager.loadLatest();
  }, [active, job.hasResult, job.isStarting]);

  const dataset = job.hasResult ? cameraSolvingManager.getResult() : null;
  const solvedPath = useMemo(() => {
    if (!dataset) return null;
    try {
      return parseSolvedCameraPath(dataset);
    } catch {
      return null;
    }
  }, [dataset]);
  const solving = job.solving;
  const solvingActive = job.isStarting || Boolean(solving && ![
    'completed', 'cancelled', 'error',
  ].includes(solving.phase));
  const sampling = job.sampling;
  const busy = Boolean(sampling) || solvingActive;

  const solveSelectedClip = useCallback(async () => {
    if (!selectedTimelineVideo) {
      setNotice(t('Select a video clip in the timeline first.'));
      return;
    }
    const { clip, mediaFile } = selectedTimelineVideo;
    const file = mediaFile ? await resolveMediaFileSourceFile(mediaFile) : clip.file;
    if (!file) {
      setNotice(t('The source file for {name} is offline. Relink it in Media first.', { name: clip.name }));
      return;
    }
    setNotice(null);
    try {
      const sourceStart = Math.max(0, clip.inPoint);
      const sourceEnd = Math.max(sourceStart, clip.outPoint);
      const result = await cameraSolvingManager.startVideo({
        file,
        datasetName: `${clip.name}-camera-solve`,
        frameCount: solvePlan.frameCount,
        sourceImageMaxSide: solvePlan.sourceImageMaxSide,
        featureImageMaxSide: solvePlan.featureImageMaxSide,
        sourceStart,
        sourceEnd,
        source: {
          sourceClipId: clip.id,
          sourceClipName: clip.name,
          clipStartTime: clip.startTime,
          clipDuration: clip.duration,
          frameRate: mediaFile?.fps ?? timelineFrameRate,
        },
      });
      if (result) {
        setNotice(t('Solved {poses} camera poses from {frames} frames.', {
          poses: result.model.registeredSourceIndices.length,
          frames: solvePlan.frameCount,
        }));
      } else {
        setNotice(cameraSolvingManager.getSnapshot().error);
      }
    } catch (error) {
      if (!(error instanceof DOMException && error.name === 'AbortError')) setNotice(describeError(error));
    }
  }, [selectedTimelineVideo, solvePlan, timelineFrameRate]);

  const cancel = useCallback(() => {
    cameraSolvingManager.cancel();
  }, []);

  const createCameraTrack = useCallback(() => {
    const result = cameraSolvingManager.getResult();
    if (!result) return;
    try {
      const created = createCameraTrackFromSolve(result);
      setNotice(plural(created.poseCount, 'Created a 3D camera clip with {count} solved pose.', 'Created a 3D camera clip with {count} solved poses.'));
    } catch (error) {
      setNotice(describeError(error));
    }
  }, []);

  const applyStabilization = useCallback(() => {
    const result = cameraSolvingManager.getResult();
    if (!result) return;
    try {
      const created = stabilizeSourceClipFromSolve(result, strength);
      setNotice(plural(created.keyframeCount, 'Added {count} stabilization keyframe. Undo reverts the full operation.', 'Added {count} stabilization keyframes. Undo reverts the full operation.'));
    } catch (error) {
      setNotice(describeError(error));
    }
  }, [strength]);

  return (
    <div className="camera-solve-workspace">
      <div className="camera-solve-header">
        <div>
          <strong>{t('Camera Solve')}</strong>
          <span>{t('Browser-local motion reconstruction from a timeline clip')}</span>
        </div>
        <button
          className="btn btn-sm"
          disabled={!selectedTimelineVideo || busy}
          onClick={() => void solveSelectedClip()}
        >
          <IconMovie size={13} /> {t('Solve selected clip')}
        </button>
      </div>

      <div className="camera-solve-settings">
        <label>
          <span>{t('Samples')}</span>
          <select
            value={samplingQuality}
            disabled={busy}
            onChange={(event) => setSamplingQuality(event.target.value as CameraSolveSamplingPreset)}
          >
            {CAMERA_SOLVE_SAMPLING_OPTIONS.map((option) => (
              <option key={option.id} value={option.id}>{t(option.label)}</option>
            ))}
          </select>
        </label>
        <label>
          <span>{t('Resolution')}</span>
          <select
            value={resolutionQuality}
            disabled={busy}
            onChange={(event) => setResolutionQuality(event.target.value as CameraSolveResolutionPreset)}
          >
            {CAMERA_SOLVE_RESOLUTION_OPTIONS.map((option) => (
              <option key={option.id} value={option.id}>{t(option.label)}</option>
            ))}
          </select>
        </label>
        <span>{resolutionQuality === 'full'
          ? plural(solvePlan.frameCount, '{count} sample - full source training / {solveSize}px solve', '{count} samples - full source training / {solveSize}px solve', {
            solveSize: solvePlan.featureImageMaxSide,
          })
          : plural(solvePlan.frameCount, '{count} sample - {solveSize}px solve / {trainingSize}px training', '{count} samples - {solveSize}px solve / {trainingSize}px training', {
            solveSize: solvePlan.featureImageMaxSide,
            trainingSize: solvePlan.sourceImageMaxSide,
          })}</span>
      </div>

      <div className="camera-solve-body">
        <aside className="camera-solve-sidebar">
          <div className="camera-solve-source">
            <span>{t('Timeline source')}</span>
            <strong>{selectedTimelineVideo?.clip.name ?? t('No video selected')}</strong>
            <small>{selectedTimelineVideo
            ? plural(solvePlan.frameCount, '{seconds} s - {count} sample', '{seconds} s - {count} samples', {
              seconds: selectedTimelineVideo.clip.duration.toFixed(1),
            })
            : t('Select one video clip')}</small>
          </div>
          <div className="camera-solve-flow" aria-label={t('Camera solve workflow')}>
            <div className={selectedTimelineVideo ? 'ready' : ''}><span>1</span><p><strong>{t('Source')}</strong><small>{t('Timeline clip')}</small></p></div>
            <div className={solvingActive ? 'active' : dataset ? 'ready' : ''}><span>2</span><p><strong>{t('Solve')}</strong><small>{t('Features and poses')}</small></p></div>
            <div className={dataset ? 'ready' : ''}><span>3</span><p><strong>{t('Apply')}</strong><small>{t('Camera or stabilize')}</small></p></div>
          </div>
        </aside>

        <main className="camera-solve-stage">
          {!dataset && !busy && !job.error && (
            <div className="camera-solve-empty">
              <IconRoute size={42} stroke={1.2} />
              <strong>{t('Solve the motion of a timeline video')}</strong>
              <span>{t('The frames and feature matching stay on this device.')}</span>
              <button className="btn btn-export" disabled={!selectedTimelineVideo} onClick={() => void solveSelectedClip()}>
                {t('Solve selected clip')}
              </button>
            </div>
          )}

          {(busy || job.error) && (
            <section className={`scan-section scan-training ${job.error ? 'error' : solving?.phase ?? 'loading-runtime'}`}>
              <div className="scan-section-heading">
                <div>
                  <strong>{job.error ? t('Camera solving failed') : sampling ? t('Extracting video frames') : t('Solving camera motion')}</strong>
                  <span>{job.error ? t(job.error) : sampling ? t('{current} / {total} frames', { current: sampling.current, total: sampling.total }) : solving?.message ? t(solving.message) : t('Preparing browser vision')}</span>
                </div>
                <IconRoute size={18} />
              </div>
              <div className="scan-progress">
                <span style={{ width: `${sampling
                  ? sampling.current / Math.max(1, sampling.total) * 100
                  : solving ? solving.current / Math.max(1, solving.total) * 100 : 0}%` }} />
              </div>
              <div className="scan-metrics">
                <span>{tr('{count} cameras', { count: <strong>{solving?.registeredImages ?? 0}</strong> })}</span>
                <span>{tr('{value} points', { value: <strong>{formatNumber(solving?.pointCount ?? 0)}</strong> })}</span>
                <span>{tr('{time} elapsed', {
                  time: <strong>{solving?.elapsedMs ? `${(solving.elapsedMs / 1_000).toFixed(1)} s` : '-'}</strong>,
                })}</span>
              </div>
              <div className="scan-training-actions">
                {busy && <button className="btn btn-sm" onClick={cancel}><IconPlayerStop size={13} /> {t('Cancel')}</button>}
                {job.error && <button className="btn btn-sm" onClick={() => cameraSolvingManager.reset()}>{t('Reset')}</button>}
              </div>
            </section>
          )}

          {dataset && solvedPath && (
            <>
              <section className="scan-section camera-solve-result">
                <div className="scan-section-heading">
                  <div>
                    <strong>{dataset.source?.sourceClipName ?? dataset.model.datasetName}</strong>
                    <span>{job.persistence === 'project'
                      ? t('Solved {time} - saved in project', { time: formatSolveDate(dataset.createdAt) })
                      : t('Solved {time} - kept in memory', { time: formatSolveDate(dataset.createdAt) })}</span>
                  </div>
                  <IconCheck size={18} />
                </div>
                <div className="camera-solve-summary">
                  <span>{tr('{count} poses', { count: <strong>{solvedPath.poses.length}</strong> })}</span>
                  <span>{tr('{angle} vertical FOV', {
                    angle: <strong>{t('{degrees} deg', { degrees: solvedPath.fovDegrees.toFixed(1) })}</strong>,
                  })}</span>
                  <span>{tr('{time} duration', { time: <strong>{solvedPath.duration.toFixed(1)} s</strong> })}</span>
                </div>
              </section>

              <div className="camera-solve-output-grid">
                <section className="scan-section camera-solve-output">
                  <IconCamera size={22} />
                  <div><strong>{t('Create 3D camera')}</strong><span>{t('Adds a camera clip with position and rotation keyframes.')}</span></div>
                  <button className="btn btn-export" onClick={createCameraTrack}>{t('Add camera track')}</button>
                </section>

                <section className="scan-section camera-solve-output">
                  <IconSparkles size={22} />
                  <div><strong>{t('Stabilize source clip')}</strong><span>{t('Adds reversible position, roll, and crop keyframes.')}</span></div>
                  <label className="camera-solve-strength">
                    <span>{t('Strength')}</span>
                    <input type="range" min="0" max="100" value={strength} onChange={(event) => setStrength(Number(event.target.value))} />
                    <strong>{formatNumber(strength / 100, { style: 'percent' })}</strong>
                  </label>
                  <button className="btn btn-export" disabled={!dataset.source?.sourceClipId} onClick={applyStabilization}>
                    {t('Stabilize timeline clip')}
                  </button>
                </section>
              </div>

              <button className="camera-solve-splat-link" onClick={onUseForSplat}>
                {t('Use this solved COLMAP dataset for Gaussian Splat training')}
              </button>
            </>
          )}
        </main>
      </div>

      <footer className="camera-solve-footer">
        {t('CPU / WASM solve - shared project COLMAP data - GPU is only needed for splat training')}
      </footer>
      {notice && <div className="scan-notice" role="status">{notice}</div>}
    </div>
  );
}
