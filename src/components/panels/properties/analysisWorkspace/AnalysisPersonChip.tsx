import type { AnalysisScenePerson, AnalysisSpeakerState } from './analysisSceneViewModel';
import { formatNumber, t } from '../../../../i18n';

export interface AnalysisPersonChipProps {
  person: AnalysisScenePerson;
  speakerState?: AnalysisSpeakerState;
  selected?: boolean;
  onSelect?: (person: AnalysisScenePerson) => void;
}

function confidenceLabel(confidence: number | undefined): string | undefined {
  return Number.isFinite(confidence)
    ? t('{confidence} confidence', { confidence: formatNumber(confidence as number, { style: 'percent', maximumFractionDigits: 0 }) })
    : undefined;
}

/** Deliberately textual: a crop is resolved lazily by the parent workspace. */
export function AnalysisPersonChip({ person, speakerState, selected = false, onSelect }: AnalysisPersonChipProps) {
  const stateLabel = speakerState === 'active' ? t('active speaker') : speakerState === 'offscreen' ? t('off-screen speaker') : undefined;
  const details = [stateLabel, confidenceLabel(person.confidence)].filter(Boolean).join(', ');
  return (
    <button
      aria-label={`${person.label}${details ? `, ${details}` : ''}`}
      aria-pressed={selected}
      className={[
        'AnalysisScenePersonChip',
        selected ? 'AnalysisScenePersonChip--selected' : '',
        speakerState ? `AnalysisScenePersonChip--${speakerState}` : '',
      ].filter(Boolean).join(' ')}
      onClick={() => onSelect?.(person)}
      title={details || person.label}
      type="button"
    >
      <span aria-hidden="true" className="AnalysisScenePersonChip__marker" />
      <span>{person.label}</span>
      {details && <span className="AnalysisScenePersonChip__detail">{details}</span>}
    </button>
  );
}
