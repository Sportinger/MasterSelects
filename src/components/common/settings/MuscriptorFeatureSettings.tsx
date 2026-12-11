import { useMuscriptorStore } from '../../../stores/muscriptorStore';
import { getMuscriptorService } from '../../../services/muscriptor';
import type { MuscriptorDevice, MuscriptorModelVariant } from '../../../services/nativeHelper';
import { openMuscriptorDialog } from '../muscriptorSetup/dialogController';
import { t } from '../../../i18n';

const STATUS_LABELS: Record<ReturnType<typeof useMuscriptorStore.getState>['setupStatus'], string> = {
  'not-checked': t('Not checked'),
  'not-available': t('Native Helper unavailable'),
  'not-installed': t('Not installed'),
  installing: t('Installing...'),
  'model-needed': t('Model required'),
  'downloading-model': t('Downloading...'),
  installed: t('Installed'),
  starting: t('Starting...'),
  ready: t('Running locally'),
  error: t('Error'),
};

export function MuscriptorFeatureSettings() {
  const state = useMuscriptorStore();
  const busy = state.isProcessing || ['installing', 'downloading-model', 'starting'].includes(state.setupStatus);

  return (
    <div className="settings-group">
      <div className="settings-group-title">{t('Music to MIDI — MuScriptor')}</div>
      <p className="settings-hint">
        {t('Runs locally through Native Helper and creates one General MIDI track per detected instrument.')}
      </p>

      <div className="settings-row">
        <span className="settings-label">{t('Status')}</span>
        <span style={{ fontSize: 11, color: state.setupStatus === 'ready' ? '#22c55e' : 'var(--text-secondary)' }}>
          {STATUS_LABELS[state.setupStatus]}
        </span>
      </div>
      <label className="settings-row">
        <span className="settings-label">{t('Model')}</span>
        <select
          className="settings-select"
          value={state.variant}
          disabled={busy || state.setupStatus === 'ready'}
          onChange={event => state.setVariant(event.target.value as MuscriptorModelVariant)}
        >
          <option value="small">{t('Small · 103M (default)')}</option>
          <option value="medium">{t('Medium · 307M')}</option>
          <option value="large">{t('Large · 1.4B')}</option>
        </select>
      </label>
      <label className="settings-row">
        <span className="settings-label">{t('Device')}</span>
        <select
          className="settings-select"
          value={state.device}
          disabled={busy || state.setupStatus === 'ready'}
          onChange={event => state.setDevice(event.target.value as MuscriptorDevice)}
        >
          <option value="auto">{t('Auto')}</option>
          <option value="cpu">{t('CPU')}</option>
          <option value="cuda">{t('CUDA GPU')}</option>
        </select>
      </label>

      {state.errorMessage && <p className="settings-hint" style={{ color: '#ef4444' }}>{state.errorMessage}</p>}
      <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', padding: '4px 0' }}>
        <button className="settings-button" disabled={busy} onClick={() => openMuscriptorDialog()}>
          {t('Setup / Models...')}
        </button>
        <button className="settings-button" disabled={busy} onClick={() => void getMuscriptorService().checkStatus()}>
          {t('Refresh')}
        </button>
        {state.setupStatus === 'installed' && (
          <button className="settings-button" disabled={busy} onClick={() => void getMuscriptorService().start()}>
            {t('Start server')}
          </button>
        )}
        {state.setupStatus === 'ready' && (
          <button className="settings-button" disabled={busy} onClick={() => void getMuscriptorService().stop()}>
            {t('Stop server')}
          </button>
        )}
      </div>
      <p className="settings-hint">
        {t('Kyutai × Mirelo model weights are CC BY-NC 4.0 (non-commercial use).')}{' '}
        <a href={`https://huggingface.co/MuScriptor/muscriptor-${state.variant}`} target="_blank" rel="noreferrer">{t('Model page / license')}</a>
      </p>
    </div>
  );
}
