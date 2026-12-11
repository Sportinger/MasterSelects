import type { Dispatch, SetStateAction } from 'react';
import type {
  SilenceCleanupUiState,
  TransientCleanupUiState,
} from './audioEditStackTypes';
import { formatSeconds } from './audioEditStackHelpers';
import { formatNumber, t, tx } from '../../../../i18n';

interface SilenceCleanupSectionProps {
  hasSelectedAudioRegion: boolean;
  silenceCleanup: SilenceCleanupUiState;
  silenceMinSeconds: number;
  silenceRippleTimeline: boolean;
  silenceThresholdDb: number;
  setSilenceMinSeconds: Dispatch<SetStateAction<number>>;
  setSilenceRippleTimeline: Dispatch<SetStateAction<boolean>>;
  setSilenceThresholdDb: Dispatch<SetStateAction<number>>;
  onAnalyzeSilence: () => void;
  onApplyRoomToneFill: () => void;
  onApplySilenceRemoval: () => void;
}

export function SilenceCleanupSection({
  hasSelectedAudioRegion,
  silenceCleanup,
  silenceMinSeconds,
  silenceRippleTimeline,
  silenceThresholdDb,
  setSilenceMinSeconds,
  setSilenceRippleTimeline,
  setSilenceThresholdDb,
  onAnalyzeSilence,
  onApplyRoomToneFill,
  onApplySilenceRemoval,
}: SilenceCleanupSectionProps) {
  return (
    <div className="audio-silence-cleanup-section">
      <div className="audio-silence-cleanup-header">
        <div>
          <h4>{t('Silence Cleanup')}</h4>
          <span>{silenceCleanup.message ? t(silenceCleanup.message) : t('Detect quiet ranges and compact the clip')}</span>
        </div>
        <div className="audio-silence-cleanup-actions">
          <button
            type="button"
            className="btn btn-sm"
            onClick={onAnalyzeSilence}
            disabled={silenceCleanup.phase === 'analyzing' || silenceCleanup.phase === 'applying'}
          >
            {silenceCleanup.phase === 'analyzing' ? t('Analyzing') : tx('cleanup', 'Analyze')}
          </button>
          <button
            type="button"
            className="btn btn-sm"
            onClick={onApplySilenceRemoval}
            disabled={silenceCleanup.ranges.length === 0 || silenceCleanup.phase === 'applying'}
          >
            {silenceCleanup.phase === 'applying' ? t('Removing') : t('Remove')}
          </button>
          <button
            type="button"
            className="btn btn-sm"
            onClick={onApplyRoomToneFill}
            disabled={!hasSelectedAudioRegion || silenceCleanup.phase === 'analyzing' || silenceCleanup.phase === 'applying'}
            title={hasSelectedAudioRegion ? t('Fill the selected audio region with room tone') : t('Select an audio region to fill')}
          >
            {t('Fill Tone')}
          </button>
        </div>
      </div>
      <div className="audio-silence-cleanup-controls">
        <label>
          <span>{t('Threshold')}</span>
          <input
            type="number"
            min="-100"
            max="-12"
            step="1"
            value={silenceThresholdDb}
            onChange={(event) => setSilenceThresholdDb(Number(event.currentTarget.value))}
          />
          <strong>dB</strong>
        </label>
        <label>
          <span>{t('Min')}</span>
          <input
            type="number"
            min="0.05"
            max="30"
            step="0.01"
            value={silenceMinSeconds}
            onChange={(event) => setSilenceMinSeconds(Number(event.currentTarget.value))}
          />
          <strong>s</strong>
        </label>
        <label className="audio-silence-ripple-toggle">
          <input
            type="checkbox"
            checked={silenceRippleTimeline}
            onChange={(event) => setSilenceRippleTimeline(event.currentTarget.checked)}
          />
          <span>{t('Ripple later clips')}</span>
        </label>
      </div>
      {silenceCleanup.ranges.length > 0 && (
        <div className="audio-silence-range-list">
          {silenceCleanup.ranges.slice(0, 5).map((range) => (
            <div key={`${range.start}-${range.end}`} className="audio-silence-range-row">
              <span>{formatSeconds(range.start)} - {formatSeconds(range.end)}</span>
              <strong>{t('{duration}s | {level} dB', { duration: formatNumber(range.duration, { minimumFractionDigits: 2, maximumFractionDigits: 2 }), level: formatNumber(range.rmsDb, { minimumFractionDigits: 1, maximumFractionDigits: 1 }) })}</strong>
            </div>
          ))}
          {silenceCleanup.ranges.length > 5 && (
            <div className="audio-silence-range-more">{t('+{count} more', { count: silenceCleanup.ranges.length - 5 })}</div>
          )}
        </div>
      )}
    </div>
  );
}

interface TransientCleanupSectionProps {
  transientCleanup: TransientCleanupUiState;
  transientCrestDb: number;
  transientGainDb: number;
  transientMinPeakDb: number;
  setTransientCrestDb: Dispatch<SetStateAction<number>>;
  setTransientGainDb: Dispatch<SetStateAction<number>>;
  setTransientMinPeakDb: Dispatch<SetStateAction<number>>;
  onAnalyzeTransients: () => void;
  onApplyTransientSoftening: () => void;
}

export function TransientCleanupSection({
  transientCleanup,
  transientCrestDb,
  transientGainDb,
  transientMinPeakDb,
  setTransientCrestDb,
  setTransientGainDb,
  setTransientMinPeakDb,
  onAnalyzeTransients,
  onApplyTransientSoftening,
}: TransientCleanupSectionProps) {
  return (
    <div className="audio-silence-cleanup-section audio-transient-cleanup-section">
      <div className="audio-silence-cleanup-header">
        <div>
          <h4>{t('Transient Cleanup')}</h4>
          <span>{transientCleanup.message ? t(transientCleanup.message) : t('Detect sharp peaks and soften them non-destructively')}</span>
        </div>
        <div className="audio-silence-cleanup-actions">
          <button
            type="button"
            className="btn btn-sm"
            onClick={onAnalyzeTransients}
            disabled={transientCleanup.phase === 'analyzing' || transientCleanup.phase === 'applying'}
          >
            {transientCleanup.phase === 'analyzing' ? t('Analyzing') : tx('cleanup', 'Analyze')}
          </button>
          <button
            type="button"
            className="btn btn-sm"
            onClick={onApplyTransientSoftening}
            disabled={transientCleanup.ranges.length === 0 || transientCleanup.phase === 'applying'}
          >
            {transientCleanup.phase === 'applying' ? t('Softening') : t('Soften')}
          </button>
        </div>
      </div>
      <div className="audio-silence-cleanup-controls">
        <label>
          <span>{t('Crest')}</span>
          <input
            type="number"
            min="6"
            max="60"
            step="1"
            value={transientCrestDb}
            onChange={(event) => setTransientCrestDb(Number(event.currentTarget.value))}
          />
          <strong>dB</strong>
        </label>
        <label>
          <span>{t('Peak')}</span>
          <input
            type="number"
            min="-60"
            max="0"
            step="1"
            value={transientMinPeakDb}
            onChange={(event) => setTransientMinPeakDb(Number(event.currentTarget.value))}
          />
          <strong>dB</strong>
        </label>
        <label>
          <span>{t('Gain')}</span>
          <input
            type="number"
            min="-36"
            max="0"
            step="0.5"
            value={transientGainDb}
            onChange={(event) => setTransientGainDb(Number(event.currentTarget.value))}
          />
          <strong>dB</strong>
        </label>
      </div>
      {transientCleanup.ranges.length > 0 && (
        <div className="audio-silence-range-list">
          {transientCleanup.ranges.slice(0, 5).map((range) => (
            <div key={`${range.start}-${range.end}`} className="audio-silence-range-row">
              <span>{formatSeconds(range.start)} - {formatSeconds(range.end)}</span>
              <strong>{t('{crest} dB crest | {peak} dB peak', { crest: formatNumber(range.crestDb, { minimumFractionDigits: 1, maximumFractionDigits: 1 }), peak: formatNumber(range.peakDb, { minimumFractionDigits: 1, maximumFractionDigits: 1 }) })}</strong>
            </div>
          ))}
          {transientCleanup.ranges.length > 5 && (
            <div className="audio-silence-range-more">{t('+{count} more', { count: transientCleanup.ranges.length - 5 })}</div>
          )}
        </div>
      )}
    </div>
  );
}
