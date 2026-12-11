import { useSyncExternalStore } from 'react';
import { IconBox, IconPlayerPause, IconPlayerPlay } from '@tabler/icons-react';
import type { BrushTimelineSplatState } from '../../../services/photogrammetry/BrushTimelineSplat';
import { brushTimelineSplat } from '../../../services/photogrammetry/brushTimelineSplatRuntime';
import { brushTrainingManager, type BrushTrainingJobSnapshot } from '../../../services/photogrammetry/brushTrainingManager';
import { formatNumber, t } from '../../../i18n';
import { tr } from '../../../i18n/rich';

function timelineSplatNote(live: BrushTimelineSplatState, active: boolean): string | null {
  if (live.status === 'live') return t('Live on the timeline · Step {step}. Orbit the scene camera in Preview while it trains.', { step: formatNumber(live.iteration) });
  if (live.status === 'placing') return t('Placing the live splat on the timeline…');
  if (live.status === 'final') return t('Final splat is in Media and on the timeline.');
  if (live.status === 'removed') return t('The live timeline splat was removed from Media.');
  if (live.status === 'error') return t('Live timeline splat failed: {error}', { error: live.error ?? '' });
  return active ? t('The splat appears on the timeline with the first training snapshot.') : null;
}

export function ScanTrainingProgress({ job, label, isExporting, onExport }: {
  job: BrushTrainingJobSnapshot; label: string; isExporting: boolean; onExport: () => Promise<void>;
}) {
  const live = useSyncExternalStore(brushTimelineSplat.subscribe, brushTimelineSplat.getSnapshot);
  const training = job.training;
  if (!training) return null;
  const active = ['loading-runtime', 'loading-dataset', 'training', 'paused'].includes(training.phase) && !job.restored;
  const liveNote = timelineSplatNote(live, active);
  const canShowOnTimeline = live.status === 'removed' || live.status === 'error' || (live.status === 'idle' && !active && training.phase !== 'completed');
  const checkpoint = job.checkpoint;
  const progress = Math.min(100, training.iteration / Math.max(1, training.totalIterations) * 100);
  return <section className={`scan-section scan-training ${training.phase}`}>
    <div className="scan-section-heading"><div><strong>{label}</strong><span>{t('{current} / {total} steps', { current: formatNumber(training.iteration), total: formatNumber(training.totalIterations) })}</span></div><IconBox size={18} /></div>
    <div className="scan-progress"><span style={{ width: `${progress}%` }} /></div>
    <div className="scan-metrics">
      <span>{tr('{count} splats', { count: <strong>{formatNumber(training.splatCount)}</strong> })}</span>
      <span>{tr('{value} views', { value: <strong>{training.trainViews}</strong> })}</span>
      <span>{tr('{value} PSNR', { value: <strong>{training.psnr?.toFixed(2) ?? '—'}</strong> })}</span>
    </div>
    {training.warning && <p className="scan-inline-note warning">{training.warning}</p>}
    {liveNote && <p className={`scan-inline-note${live.status === 'error' || live.error ? ' warning' : ''}`}>{liveNote}{live.status === 'live' && live.error ? ` ${t('Last update failed: {error}', { error: live.error })}` : ''}</p>}
    {job.preset === 'preview' && <p className="scan-inline-note">{t('Draft preset · 500 steps, every fourth image. Fine detail and views outside the captured camera path may remain poor.')}</p>}
    {job.error && <p className="scan-inline-note warning">{t(job.error)}</p>}
    <p className="scan-inline-note" role="status">
      {checkpoint.state === 'saving' ? t('Saving training checkpoint…')
        : checkpoint.state === 'saved' ? t('Checkpoint saved in project · Step {step}', { step: formatNumber(checkpoint.iteration) })
          : checkpoint.state === 'error' ? checkpoint.error : t('No training checkpoint saved yet.')}
      {checkpoint.state === 'error' && <button className="btn btn-sm" onClick={() => brushTrainingManager.retryCheckpoint()}>{t('Retry save')}</button>}
    </p>
    {job.restored && <p className="scan-inline-note">{training.phase === 'completed' ? t('Completed splat restored from project.')
      : t('Saved splats restored. Resume continues from this step with a fresh optimizer.')}</p>}
    <div className="scan-training-actions">
      {canShowOnTimeline && <button className="btn btn-sm" onClick={() => brushTimelineSplat.showOnTimeline()}>{t('Show on timeline')}</button>}
      {training.phase === 'training' && <button className="btn btn-sm" onClick={() => brushTrainingManager.pause()}><IconPlayerPause size={13} /> {t('Pause')}</button>}
      {training.phase === 'paused' && <button className="btn btn-sm" disabled={job.isStarting} onClick={() => brushTrainingManager.resume()}><IconPlayerPlay size={13} /> {job.isStarting ? t('Restoring…') : t('Resume')}</button>}
      {!['completed', 'cancelled', 'error'].includes(training.phase) && <button className="btn btn-sm" onClick={() => brushTrainingManager.cancel()}>{t('Cancel')}</button>}
      {['cancelled', 'error'].includes(training.phase) && <button className="btn btn-sm" onClick={() => brushTrainingManager.reset()}>{t('Reset')}</button>}
      {training.phase === 'completed' && live.status !== 'final' && <button className="btn btn-export" disabled={isExporting} onClick={() => void onExport()}>{isExporting ? t('Creating PLY…') : t('Add splat to Media')}</button>}
    </div>
  </section>;
}
