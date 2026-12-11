import type { ClipAudioEditOperation } from '../../../../types/audio';
import type { AudioRepairSuggestion } from '../../../../services/audio/audioRepairSuggestions';
import type { RepairPreviewUiState } from './audioEditStackTypes';
import {
  formatSuggestionEvidence,
  getPreviewButtonLabel,
  isSuggestionApplied,
} from './audioEditStackHelpers';
import { formatNumber, t } from '../../../../i18n';

const SEVERITY_LABELS: Record<AudioRepairSuggestion['severity'], string> = {
  info: t('info'),
  warning: t('warning'),
  critical: t('critical'),
};

interface RepairSuggestionsSectionProps {
  editStack: ClipAudioEditOperation[];
  repairPreview: RepairPreviewUiState | null;
  repairSuggestions: AudioRepairSuggestion[];
  onApplyRepairSuggestion: (suggestion: AudioRepairSuggestion) => void;
  onPreviewRepairSuggestion: (suggestion: AudioRepairSuggestion) => void;
}

export function RepairSuggestionsSection({
  editStack,
  repairPreview,
  repairSuggestions,
  onApplyRepairSuggestion,
  onPreviewRepairSuggestion,
}: RepairSuggestionsSectionProps) {
  return (
    <div className="audio-repair-suggestion-section">
      <div className="audio-repair-suggestion-header">
        <div>
          <h4>{t('Repair Suggestions')}</h4>
          <span>{repairSuggestions.length ? t('{count} available', { count: repairSuggestions.length }) : t('Run loudness, frequency, and phase analysis to populate suggestions')}</span>
        </div>
      </div>
      {repairSuggestions.length > 0 ? (
        <div className="audio-repair-suggestion-list">
          {repairSuggestions.map((suggestion) => {
            const applied = isSuggestionApplied(editStack, suggestion);
            const previewing = repairPreview?.suggestionId === suggestion.id;
            const evidence = formatSuggestionEvidence(suggestion);
            return (
              <div key={suggestion.id} className={`audio-repair-suggestion-card severity-${suggestion.severity} ${previewing ? 'previewing' : ''}`}>
                <div className="audio-repair-suggestion-main">
                  <div className="audio-repair-suggestion-title">
                    <strong>{t(suggestion.label)}</strong>
                    <span>{t('{severity} | {confidence}', { severity: SEVERITY_LABELS[suggestion.severity] ?? suggestion.severity, confidence: formatNumber(suggestion.confidence, { style: 'percent', maximumFractionDigits: 0 }) })}</span>
                  </div>
                  <p>{t(suggestion.reason)}</p>
                  {evidence && (
                    <span className="audio-repair-suggestion-evidence">{evidence}</span>
                  )}
                  {previewing && repairPreview?.message && (
                    <span className={`audio-repair-suggestion-preview phase-${repairPreview.phase}`}>
                      {t(repairPreview.message)}
                    </span>
                  )}
                </div>
                <div className="audio-repair-suggestion-actions">
                  <button
                    type="button"
                    className="btn btn-sm"
                    onClick={() => onPreviewRepairSuggestion(suggestion)}
                  >
                    {getPreviewButtonLabel(previewing, repairPreview?.phase)}
                  </button>
                  <button
                    type="button"
                    className="btn btn-sm"
                    disabled={applied}
                    onClick={() => onApplyRepairSuggestion(suggestion)}
                  >
                    {applied ? t('Applied') : t('Apply')}
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      ) : (
        <div className="audio-repair-suggestion-empty">
          {t('No repair suggestions from the current cached analysis.')}
        </div>
      )}
    </div>
  );
}
