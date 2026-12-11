import { t } from '../../../i18n';
interface TranscribeBlockedNoticeProps {
  reason: string;
  onGetCredits: () => void;
  onUseLocalWhisper: () => void;
  onDismiss: () => void;
}

/** Says in place why a hosted transcription did not start, with the two ways forward. */
export function TranscribeBlockedNotice({ reason, onGetCredits, onUseLocalWhisper, onDismiss }: TranscribeBlockedNoticeProps) {
  return (
    <div className="analysis-transcribe-blocked" role="status">
      <p>{reason}</p>
      <div className="analysis-transcribe-blocked__actions">
        <button type="button" className="btn btn-sm" onClick={onGetCredits}>{t('Get credits')}</button>
        <button type="button" className="btn btn-sm" onClick={onUseLocalWhisper}>{t('Use Local Whisper')}</button>
        <button type="button" className="btn btn-sm" onClick={onDismiss} aria-label={t('Dismiss')}>×</button>
      </div>
    </div>
  );
}
