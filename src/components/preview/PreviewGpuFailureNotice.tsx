import { useSyncExternalStore } from 'react';
import { getGpuPipelineFailures, subscribeGpuPipelineFailures } from '../../engine/core/gpuPipelineGuard';
import { getGpuUploadNotices, subscribeGpuUploadNotices } from '../../engine/texture/gpuUploadGuard';
import { plural, t } from '../../i18n';

/**
 * Names the features this device's GPU driver could not build. They are skipped
 * so the rest of the frame keeps rendering; effects also say so in their inspector.
 */
export function PreviewGpuFailureNotice() {
  const failures = useSyncExternalStore(subscribeGpuPipelineFailures, getGpuPipelineFailures);
  const features = [...new Set(failures.filter(failure => failure.source === 'editor').map(failure => failure.feature))];
  const uploadNotices = useSyncExternalStore(subscribeGpuUploadNotices, getGpuUploadNotices);
  if (features.length === 0) {
    if (uploadNotices.length === 0) return null;
    return (
      <div className="preview-splat-progress-overlay preview-gpu-failure" role="status" aria-live="polite" title={uploadNotices.join('\n')}>
        <div className="preview-splat-progress-header"><span>{t('Graphics card limit')}</span></div>
        <div className="preview-splat-progress-name">{uploadNotices.at(-1)}</div>
      </div>
    );
  }
  return (
    <div className="preview-splat-progress-overlay preview-gpu-failure error" role="status" aria-live="polite"
      title={failures.map(failure => `${t(failure.label)}: ${t(failure.message)}`).join('\n')}>
      <div className="preview-splat-progress-header"><span>{t('Not supported by this graphics driver')}</span></div>
      <div className="preview-splat-progress-name">
        {plural(features.length,
          '{features} could not be built on this device and is skipped. Everything else keeps rendering.',
          '{features} could not be built on this device and are skipped. Everything else keeps rendering.',
          { features: features.join(', ') })}
      </div>
    </div>
  );
}
