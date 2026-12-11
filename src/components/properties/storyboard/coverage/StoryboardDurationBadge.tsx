import { useState } from 'react';
import type { StoryboardDurationAssessment } from '../../../../services/storyboard/coverage';
import { t, plural } from '../../../../i18n';

export function StoryboardDurationBadge({
  assessment,
}: {
  readonly assessment: StoryboardDurationAssessment;
}) {
  const [expanded, setExpanded] = useState(false);
  return (
    <section className="storyboard-insights-section" aria-label={t('Scene target and actual duration')}>
      <h4>{t('Target / actual')}</h4>
      <button
        type="button"
        className={`storyboard-duration-badge is-${assessment.tone}`}
        aria-expanded={expanded}
        aria-label={assessment.accessibleLabel}
        onClick={() => setExpanded(current => !current)}
      >
        <strong>{assessment.badgeLabel}</strong>
        <span>{assessment.toneLabel}</span>
      </button>
      {expanded && (
        <div className="storyboard-duration-details">
          <p>
            {t('The actual duration is the union of accepted filled clips inside this scene. Overlaps count once. Tolerance: ±{tolerance}s.', { tolerance: assessment.toleranceSeconds.toFixed(2) })}
          </p>
          {assessment.unionSegments.length === 0 ? (
            <p>{t('No valid filled-clip interval is inside the scene scope.')}</p>
          ) : (
            <ol aria-label={t('Actual duration union segments')}>
              {assessment.unionSegments.map(segment => (
                <li key={`${segment.startTime}:${segment.endTime}`}>
                  {segment.startTime.toFixed(2)}–{segment.endTime.toFixed(2)}s
                  {' · '}
                  {plural(segment.clipIds.length, '{count} clip', '{count} overlapping clips')}
                </li>
              ))}
            </ol>
          )}
          {assessment.constraint && (
            <p>
              {t('Constraint {label}: {min}–{max}s.', {
                label: assessment.constraint.label || t('format'),
                min: assessment.constraint.minSeconds ?? t('no minimum'),
                max: assessment.constraint.maxSeconds ?? t('no maximum'),
              })}
            </p>
          )}
        </div>
      )}
    </section>
  );
}
