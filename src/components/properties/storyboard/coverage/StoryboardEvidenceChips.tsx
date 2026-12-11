import type { StoryboardGenerationBrief } from '../../../../services/storyboard/contracts';
import type {
  StoryboardEvidenceResolution,
} from '../../../../services/storyboard/coverage';
import { t } from '../../../../i18n';

export interface StoryboardEvidenceChipsProps {
  readonly evidence: readonly StoryboardEvidenceResolution[];
  readonly latestBrief?: StoryboardGenerationBrief;
  readonly onOpenEvidence?: (resolution: StoryboardEvidenceResolution) => void;
  readonly onRepairEvidence?: (resolution: StoryboardEvidenceResolution) => void;
}
function referenceRole(
  resolution: StoryboardEvidenceResolution,
  brief: StoryboardGenerationBrief | undefined,
): string {
  if (resolution.ref.kind !== 'reference-image' || !brief) return '';
  if (brief.startFrameMediaFileId === resolution.ref.mediaFileId) return t('Start frame');
  if (brief.endFrameMediaFileId === resolution.ref.mediaFileId) return t('End frame');
  return brief.referenceMediaFileIds.includes(resolution.ref.mediaFileId)
    ? t('Visual reference')
    : t('Reference');
}

function kindLabel(resolution: StoryboardEvidenceResolution): string {
  if (resolution.ref.kind === 'transcript-moment') return t('Transcript');
  if (resolution.ref.kind === 'source-range') return t('Source range');
  if (resolution.ref.kind === 'generated-candidate') return t('Candidate');
  return t('Reference image');
}

export function StoryboardEvidenceChips({
  evidence,
  latestBrief,
  onOpenEvidence,
  onRepairEvidence,
}: StoryboardEvidenceChipsProps) {
  return (
    <section className="storyboard-insights-section" aria-label={t('Scene evidence')}>
      <h4>{t('Evidence')}</h4>
      {evidence.length === 0 ? (
        <p className="storyboard-insights-empty">{t('No pinned evidence.')}</p>
      ) : (
        <ul className="storyboard-evidence-list">
          {evidence.map((resolution) => {
            const role = referenceRole(resolution, latestBrief);
            const statusText = resolution.status === 'current'
              ? t('Current')
              : resolution.status === 'repairable'
                ? t('Stale, verified repair available')
                : resolution.status === 'stale'
                  ? t('Stale, refresh required')
                  : resolution.status === 'missing'
                    ? t('Missing')
                    : t('Invalid');
            const canOpen = resolution.status === 'current' && (
              !!resolution.mediaFileId || !!resolution.candidateId
            );
            return (
              <li key={resolution.ref.id} className={`storyboard-evidence-chip is-${resolution.status}`}>
                <div className="storyboard-evidence-chip-copy">
                  <span className="storyboard-evidence-kind">
                    {kindLabel(resolution)}{role ? ` · ${role}` : ''}
                  </span>
                  <strong>{resolution.label}</strong>
                  <span>{t(resolution.detail)}</span>
                  <span className="storyboard-evidence-status">{statusText}</span>
                  {resolution.moment?.facts?.map(fact => (
                    <span key={fact} className="storyboard-evidence-fact">{t('Analysis fact: {fact}', { fact })}</span>
                  ))}
                </div>
                <div className="storyboard-evidence-actions">
                  {canOpen && (
                    <button
                      type="button"
                      onClick={() => onOpenEvidence?.(resolution)}
                      aria-label={t('Open evidence {label}', { label: resolution.label })}
                    >
                      {t('Open')}
                    </button>
                  )}
                  {(resolution.status === 'repairable' || resolution.status === 'stale') && (
                    <button
                      type="button"
                      onClick={() => onRepairEvidence?.(resolution)}
                      aria-label={t('Repair evidence {label}', { label: resolution.label })}
                    >
                      {resolution.status === 'repairable' ? t('Repair reference') : t('Refresh to repair')}
                    </button>
                  )}
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
