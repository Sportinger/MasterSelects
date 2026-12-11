import { useSettingsStore, type TranscriptionProvider } from '../../../stores/settingsStore';
import { hasHostedAiSession, useAccountStore } from '../../../stores/accountStore';
import { describeTranscriptionBlock, knownHostedCreditBalance, resolveTranscriptionProvider } from '../../../services/transcription/effectiveTranscriptionProvider';
import { t } from '../../../i18n';

const providers: { id: TranscriptionProvider; label: string; description: string }[] = [
  { id: 'local', label: t('Local Whisper Base'), description: t('Private browser transcription, no API key needed. Slower than cloud.') },
  { id: 'openai', label: t('Hosted OpenAI Whisper'), description: t('High-accuracy transcription through MasterSelects credits.') },
  { id: 'deepgram', label: t('Hosted Deepgram'), description: t('Nova-3 transcription through MasterSelects credits.') },
  {
    id: 'hybrid',
    label: t('Best Quality — Deepgram Text + OpenAI Speakers'),
    description: t('Deepgram supplies the exact text, word timing, and confidence; OpenAI supplies only the speaker separation.'),
  },
];

export function TranscriptionSettings() {
  const { transcriptionProvider, setTranscriptionProvider } = useSettingsStore();
  const isSignedIn = useAccountStore((state) => hasHostedAiSession(state.session));
  // Show exactly the stored choice: Local Whisper stays selected (and local) with a session.
  const activeProvider = transcriptionProvider;
  const creditBalance = useAccountStore((state) => knownHostedCreditBalance(state));
  const resolution = resolveTranscriptionProvider(transcriptionProvider, isSignedIn, creditBalance);

  return (
    <div className="settings-category-content">
      <h2>{t('Transcription')}</h2>

      <div className="settings-group">
        <div className="settings-group-title">{t('Provider')}</div>

        <div className="provider-list">
          {providers.map((provider) => {
            const hostedProvider = provider.id === 'openai'
              || provider.id === 'deepgram'
              || provider.id === 'hybrid';
            const disabled = !isSignedIn && hostedProvider;
            const description = isSignedIn && hostedProvider
              ? t('Uses your MasterSelects credits.')
              : provider.description;

            return (
              <label
                key={provider.id}
                className={[
                  'provider-option',
                  activeProvider === provider.id ? 'active' : '',
                  disabled ? 'disabled' : '',
                ].filter(Boolean).join(' ')}
              >
                <input
                  type="radio"
                  name="transcriptionProvider"
                  value={provider.id}
                  checked={activeProvider === provider.id}
                  disabled={disabled}
                  onChange={() => setTranscriptionProvider(provider.id)}
                />
                <div className="provider-info">
                  <span className="provider-label">{provider.label}</span>
                  <span className="provider-description">{description}</span>
                </div>
                {hostedProvider && isSignedIn && (
                  <span className="provider-status">{t('CR')}</span>
                )}
              </label>
            );
          })}
        </div>
        {resolution.kind !== 'ready' && (
          <p className="settings-hint settings-hint-warning" role="status">{describeTranscriptionBlock(resolution)}</p>
        )}
        <p className="settings-hint">
          {isSignedIn
            ? t('OpenAI, Deepgram, and automatic Best Quality transcription use MasterSelects credits. Timeline clip menus show the active provider before transcription starts.')
            : t('Choose a plan for hosted transcription, or select Local Whisper to run on this device.')}
        </p>
      </div>
    </div>
  );
}
