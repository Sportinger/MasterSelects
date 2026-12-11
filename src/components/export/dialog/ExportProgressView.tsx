import type { ExportProgress } from '../../../engine/export';
import { formatTime } from './exportDialogFormat';
import { ExportRunActions } from '../ExportRunActions';
import { t } from '../../../i18n';

interface ExportProgressViewProps {
  progress: ExportProgress | null;
  onCancel: () => void;
  onFinishEarly: () => void;
}

export function ExportProgressView({ progress, onCancel, onFinishEarly }: ExportProgressViewProps) {
  return (
    <>
      <div className="export-progress">
        <div className="export-phase">
          {progress?.phase === 'video' && t('Encoding video frames...')}
          {progress?.phase === 'audio' && (progress.audioPhase
            ? t('Processing audio: {phase} ({percent}%)', { phase: progress.audioPhase, percent: progress.audioPercent ?? '' })
            : t('Processing audio: {phase}', { phase: '' }))}
          {progress?.phase === 'muxing' && t('Finalizing...')}
        </div>

        <div className="export-progress-bar">
          <div
            className="export-progress-fill"
            style={{ width: `${progress?.percent ?? 0}%` }}
          />
        </div>
        <div className="export-progress-info">
          {progress?.phase === 'video' ? (
            <span>
              {t('Frame {current} / {total}', { current: progress?.currentFrame ?? 0, total: progress?.totalFrames ?? 0 })}
            </span>
          ) : (
            <span>{t('Audio processing')}</span>
          )}
          <span>{(progress?.percent ?? 0).toFixed(1)}%</span>
        </div>
        {progress && progress.phase === 'video' && progress.estimatedTimeRemaining > 0 && (
          <div className="export-eta">
            {t('ETA: {time}', { time: formatTime(progress.estimatedTimeRemaining) })}
          </div>
        )}
      </div>

      <div className="export-actions">
        <ExportRunActions onCancel={onCancel} onFinishEarly={onFinishEarly}
          canFinishEarly={progress?.phase === 'video' && progress.currentFrame > 0} />
      </div>
    </>
  );
}
