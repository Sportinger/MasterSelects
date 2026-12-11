import type { ExportProgress } from '../../engine/export';
import type { FFmpegProgress } from '../../engine/ffmpeg';
import type { EncoderType } from './useExportState';
import { ExportRunActions } from './ExportRunActions';
import { ExportFrameSamplingView } from './ExportFrameSamplingView';
import { t } from '../../i18n';

interface ExportProgressViewProps {
  encoder: EncoderType;
  progress: ExportProgress | null;
  ffmpegProgress: FFmpegProgress | null;
  exportPhase: 'idle' | 'rendering' | 'audio' | 'encoding';
  usesBrowserProgress: boolean;
  isImageSequenceMode: boolean;
  isGifMode: boolean;
  formatTime: (seconds: number) => string;
  onCancel: () => void;
  onFinishEarly?: () => void;
}

export function ExportProgressView({
  encoder,
  progress,
  ffmpegProgress,
  exportPhase,
  usesBrowserProgress,
  isImageSequenceMode,
  isGifMode,
  formatTime,
  onCancel,
  onFinishEarly,
}: ExportProgressViewProps) {
  const progressPercent = (encoder === 'webcodecs' || encoder === 'htmlvideo' || encoder === 'hap' || encoder === 'dxv')
    ? (progress?.percent ?? 0)
    : (ffmpegProgress?.percent ?? 0);

  return (
    <div className="export-progress-container" role="status" aria-label={t('Export progress')}>
      <div style={{ marginBottom: '12px', fontSize: '14px', fontWeight: 500, color: 'var(--text-primary)' }}>
        {usesBrowserProgress ? (
          <>
            {progress?.phase === 'video' && (
              isImageSequenceMode
                ? t('Rendering image sequence...')
                : isGifMode
                  ? t('Encoding GIF frames...')
                  : t('Encoding video frames...')
            )}
            {progress?.phase === 'audio' && (
              t('Processing audio: {phase} ({percent}%)', { phase: progress.audioPhase ?? '', percent: progress.audioPercent ?? '' })
            )}
            {progress?.phase === 'muxing' && (isImageSequenceMode ? t('Finalizing sequence...') : t('Finalizing...'))}
          </>
        ) : (
          <>
            {exportPhase === 'rendering' && t('Rendering frames...')}
            {exportPhase === 'audio' && t('Processing audio...')}
            {exportPhase === 'encoding' && (isGifMode ? t('Encoding GIF (please wait)...') : t('Encoding video (please wait)...'))}
          </>
        )}
      </div>

      <div
        className="export-progress-bar"
        role="progressbar"
        aria-label={t('Export progress')}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={Math.max(0, Math.min(100, progressPercent))}
      >
        <div
          className="export-progress-fill"
          style={{ width: `${progressPercent}%` }}
        />
      </div>
      <div className="export-progress-info">
        {usesBrowserProgress ? (
          <>
            {progress?.phase === 'video' ? (
              <span>{t('Frame {current} / {total}', { current: progress?.currentFrame ?? 0, total: progress?.totalFrames ?? 0 })}</span>
            ) : progress?.phase === 'muxing' ? (
              <span>{isImageSequenceMode ? t('Packaging sequence') : t('Finalizing')}</span>
            ) : (
              <span>{t('Audio processing')}</span>
            )}
            <span>{(progress?.percent ?? 0).toFixed(1)}%</span>
          </>
        ) : (
          <>
            <span>{t('Frame {current}', { current: ffmpegProgress?.frame ?? 0 })}</span>
            <span>{(ffmpegProgress?.percent ?? 0).toFixed(1)}%</span>
          </>
        )}
      </div>
      {usesBrowserProgress && progress?.phase === 'video' && progress.frameSampling && (
        <ExportFrameSamplingView sampling={progress.frameSampling} />
      )}
      {usesBrowserProgress && progress && progress.phase === 'video' && progress.estimatedTimeRemaining > 0 && (
        <div className="export-eta">
          {t('ETA: {time}', { time: formatTime(progress.estimatedTimeRemaining) })}
        </div>
      )}
      <ExportRunActions onCancel={onCancel} onFinishEarly={onFinishEarly}
        canFinishEarly={usesBrowserProgress
          ? progress?.phase === 'video' && progress.currentFrame > 0
          : exportPhase === 'rendering' && (ffmpegProgress?.frame ?? 0) > 0} />
    </div>
  );
}
