import { IconCheck, IconSparkles } from '@tabler/icons-react';

import type { SeedancePreproductionRun, SeedanceStoryIdea } from '../services/seedancePreproduction/contracts';
import type {
  FinalVisualStoryConcept,
  VisualStoryConcept,
  VisualStoryConceptReview,
} from '../services/seedancePreproduction/orchestrationContracts';
import './seedanceConceptWorkshop.css';
import { plural, t } from '../i18n';

function visualSummary(concept: VisualStoryConcept): string {
  return concept.visualSummary?.join(' ') ?? concept.visualCohesion;
}

function DraftCard({ concept, index, review }: {
  concept?: VisualStoryConcept;
  index: number;
  review?: VisualStoryConceptReview;
}) {
  if (!concept) {
    return (
      <article className="seedance-workshop-draft is-pending" aria-label={t('Concept draft {number} pending', { number: index + 1 })}>
        <span>{String(index + 1).padStart(2, '0')}</span>
        <div><small>{t('Draft pending')}</small><strong>{t('A distinct direction will appear here')}</strong></div>
      </article>
    );
  }
  return (
    <article className="seedance-workshop-draft">
      <span>{String(index + 1).padStart(2, '0')}</span>
      <div className="seedance-workshop-draft-copy">
        <small>{t('Original visual concept')}</small><strong>{concept.title}</strong>
        {concept.deliverableFormat && <span className="seedance-workshop-format">{concept.deliverableFormat}</span>}
        <p>{visualSummary(concept)}</p>
        <details>
          <summary>{t('Read visual dramaturgy and production logic')}</summary>
          {concept.visualDramaturgy && <ol className="seedance-workshop-dramaturgy-list">{concept.visualDramaturgy.map((sentence, sentenceIndex) => <li key={`${concept.id}-${sentenceIndex}`}>{sentence}</li>)}</ol>}
          <dl>
            <div><dt>{t('Story relationship')}</dt><dd>{concept.premise} {concept.summary}</dd></div>
            <div><dt>{t('Production')}</dt><dd>{concept.productionApproach}</dd></div>
          </dl>
        </details>
        <section className={`seedance-workshop-review ${review ? 'is-ready' : 'is-pending'}`}>
          <header>
            <span>{review ? <IconCheck aria-hidden="true" /> : <IconSparkles aria-hidden="true" />}</span>
            <div><small>{t('Independent review')}</small><strong>{review ? review.recommendation : t('Waiting for the direction set')}</strong></div>
          </header>
          {review && <>
            <p>{review.summary}</p>
            {review.requiredImprovements.length > 0 && <ul>{review.requiredImprovements.map((item) => <li key={item}>{item}</li>)}</ul>}
            {review.alternative && <details><summary>{t('Reviewer alternative')}</summary><strong>{review.alternative.title}</strong><p>{visualSummary(review.alternative)}</p></details>}
          </>}
        </section>
      </div>
    </article>
  );
}

function FinalCard({ concept, chooseIdea, inactiveLabel, selectable }: {
  concept: FinalVisualStoryConcept;
  chooseIdea: (idea: SeedanceStoryIdea) => Promise<void>;
  inactiveLabel: string;
  selectable: boolean;
}) {
  const idea: SeedanceStoryIdea = {
    id: concept.id,
    title: concept.title,
    summary: visualSummary(concept),
    tone: concept.visualCohesion,
    targetDurationSeconds: concept.targetDurationSeconds,
  };
  return (
    <article className="seedance-workshop-final">
      <header className="seedance-workshop-final-header">
        <div className="seedance-workshop-final-kicker">
          <span className="seedance-card-number">{String(concept.rank).padStart(2, '0')}</span>
          <small>{concept.targetDurationSeconds === undefined
            ? t('Final option')
            : t('Final option · {seconds}s', { seconds: concept.targetDurationSeconds })}</small>
        </div>
        <h3>{concept.title}</h3>
        {concept.deliverableFormat && <span className="seedance-workshop-format">{concept.deliverableFormat}</span>}
      </header>
      <section className="seedance-workshop-final-visual" aria-label={t('Visual direction')}>
        <h4>{t('Visual direction')}</h4>
        <p>{visualSummary(concept)}</p>
      </section>
      <details className="seedance-workshop-final-more">
        <summary><span>{t('Open full visual concept')}</span><small>{t('Visual dramaturgy, story relationship and production')}</small></summary>
        <div className="seedance-workshop-final-more-content">
          {concept.visualDramaturgy && (
            <section className="seedance-workshop-final-dramaturgy" aria-label={t('Visual concept and dramaturgy')}>
              <h4>{t('Visual concept & dramaturgy')}</h4>
              <ol>{concept.visualDramaturgy.map((sentence, sentenceIndex) => <li key={`${concept.id}-detail-${sentenceIndex}`}>{sentence}</li>)}</ol>
            </section>
          )}
          <section className="seedance-workshop-final-story" aria-label={t('Story direction')}>
            <h4>{t('Story relationship')}</h4>
            <p className="seedance-workshop-premise">{concept.premise}</p>
            <p>{concept.summary}</p>
          </section>
          <dl className="seedance-workshop-final-details">
            <div className="is-production"><dt>{t('Production approach')}</dt><dd>{concept.productionApproach}</dd></div>
            <div className="is-opportunity"><dt>{t('Strongest opportunity')}</dt><dd>{concept.strongestOpportunity}</dd></div>
            <div className="is-risk"><dt>{t('Largest risk')}</dt><dd>{concept.largestRisk}</dd></div>
            <div className="is-change"><dt>{t('What the orchestrator changed')}</dt><dd>{concept.changeSummary}</dd></div>
          </dl>
        </div>
      </details>
      <button className="seedance-primary-action" disabled={!selectable} type="button" onClick={() => void chooseIdea(idea)}>
        {selectable ? t('Choose direction') : inactiveLabel}
      </button>
    </article>
  );
}

export function SeedanceConceptWorkshop({ chooseIdea, resume, run }: {
  chooseIdea: (idea: SeedanceStoryIdea) => Promise<void>;
  resume: () => void;
  run: SeedancePreproductionRun;
}) {
  const orchestration = run.orchestration;
  if (!orchestration) return null;
  const hasFinalConcepts = orchestration.finalConcepts.length > 0;
  const wasIndependentlyReviewed = orchestration.reviews.length > 0;
  const reviewByConcept = new Map(orchestration.reviews.map((review) => [review.conceptId, review]));
  const activeReviewers = orchestration.agents.filter((agent) => agent.role === 'concept-reviewer' && agent.status === 'running').length;
  const statusEvent = run.orchestrationEvents.toReversed().find((event) => event.kind === 'orchestrator.status');
  const resolvedDirectionCount = orchestration.finalConcepts.length
    || orchestration.drafts.length
    || (run.preferences.directionCount === 'one' ? 1 : 5);
  const directionTargetOpen = run.preferences.directionCount === 'auto'
    && orchestration.drafts.length === 0;
  const status = orchestration.phase === 'ideating'
    ? directionTargetOpen
      ? t('{ready} / 1 or 5 drafts ready', { ready: orchestration.drafts.length })
      : t('{ready} / {target} drafts ready', { ready: orchestration.drafts.length, target: resolvedDirectionCount })
    : orchestration.phase === 'reviewing'
      ? t('{ready} / {total} reviews ready · {active} active', {
        active: activeReviewers,
        ready: orchestration.reviews.length,
        total: resolvedDirectionCount,
      })
      : orchestration.phase === 'synthesizing'
        ? statusEvent?.kind === 'orchestrator.status' ? statusEvent.payload.message : t('The root is editing the final set.')
        : orchestration.phase === 'awaiting-selection'
          ? plural(resolvedDirectionCount, '{count} final direction is ready.', '{count} final directions are ready.')
          : orchestration.phase === 'failed'
            ? orchestration.error ?? t('The orchestration failed.')
            : orchestration.phase === 'cancelled'
              ? orchestration.error ?? t('The orchestration stopped.')
              : t('Preparing the next preproduction stage.');
  const inactiveLabel = orchestration.phase === 'failed'
    ? t('Run failed')
    : orchestration.phase === 'cancelled'
      ? t('Run stopped')
      : t('Orchestrator is still ordering');
  return (
    <section className="seedance-concept-workshop" aria-live="polite">
      <header>
        {hasFinalConcepts
          ? <div><span>{t('01 · Visual direction')}</span><h2>{resolvedDirectionCount === 1 ? t('The visual direction') : t('Choose the visual direction')}</h2><p>{wasIndependentlyReviewed
            ? plural(resolvedDirectionCount, '{count} independently reviewed directions, revised and ordered by the persistent root.', '{count} independently reviewed directions, revised and ordered by the persistent root.')
            : plural(resolvedDirectionCount, '{count} committed direction from the persistent creative root.', '{count} distinct directions from the persistent creative root.')}</p></div>
          : <div><span>{t('01 · Visual dramaturgy')}</span><h2>{run.preferences.directionCount === 'one' ? t('Developing the strongest visual direction') : run.preferences.directionCount === 'five' ? t('Five visual concepts for you to choose from') : t('Developing the right number of visual directions')}</h2><p>{t('The persistent creative root interprets every source and continues into story and treatment without reloading the project context.')}</p></div>}
        <div className="seedance-workshop-status">
          <strong>{status}</strong>
          {orchestration.phase === 'failed' && (
            <button className="seedance-secondary-action" type="button" onClick={resume}>{t('Resume run')}</button>
          )}
        </div>
      </header>
      {!hasFinalConcepts && (
        <section className="seedance-workshop-originals" aria-label={t('Original concepts and reviews')}>
          <div className="seedance-workshop-section-title"><small>{t('Live workshop')}</small><strong>{t('Original drafts and independent reviews')}</strong></div>
          <div className="seedance-workshop-draft-grid">
            {Array.from({ length: run.preferences.directionCount === 'one' ? 1 : 5 }, (_, index) => {
              const concept = orchestration.drafts[index];
              return <DraftCard concept={concept} index={index} key={concept?.id ?? `pending-${index}`} review={concept ? reviewByConcept.get(concept.id) : undefined} />;
            })}
          </div>
        </section>
      )}
      {hasFinalConcepts && (
        <section className="seedance-workshop-finals" aria-label={t('Final concept options')}>
          <div className="seedance-workshop-section-title"><small>{wasIndependentlyReviewed ? t('Revised by the root') : t('From the persistent root')}</small><strong>{resolvedDirectionCount === 1 ? t('Direction committed; continuing automatically') : t('{count} directions, ready to choose', { count: resolvedDirectionCount })}</strong></div>
          <div className="seedance-workshop-final-grid">
            {orchestration.finalConcepts.toSorted((left, right) => left.rank - right.rank).map((concept) => (
              <FinalCard
                chooseIdea={chooseIdea}
                concept={concept}
                inactiveLabel={inactiveLabel}
                key={concept.id}
                selectable={orchestration.phase === 'awaiting-selection'}
              />
            ))}
          </div>
        </section>
      )}
    </section>
  );
}
