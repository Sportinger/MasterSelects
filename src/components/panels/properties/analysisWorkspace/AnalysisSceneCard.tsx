import { AnalysisPersonChip } from './AnalysisPersonChip';
import { AnalysisSceneTranscript } from './AnalysisSceneTranscript';
import { formatAnalysisSceneTime, type AnalysisCoverageState, type AnalysisScenePerson, type AnalysisSceneTranscriptWord, type AnalysisSceneView } from './analysisSceneViewModel';
import './AnalysisScene.css';
import { formatNumber, t } from '../../../../i18n';

export interface AnalysisSceneCardProps {
  scene: AnalysisSceneView;
  playheadTime?: number;
  selectedPersonId?: string;
  /** The host resolves this opaque reference only after the card is visible. */
  onRequestKeyframe?: (keyframeRef: string, scene: AnalysisSceneView) => void;
  onPersonSelect?: (person: AnalysisScenePerson, scene: AnalysisSceneView) => void;
  onWordClick?: (word: AnalysisSceneTranscriptWord, scene: AnalysisSceneView) => void;
  onDescriptionRequest?: (scene: AnalysisSceneView) => void;
}

const COVERAGE_STATE_LABELS: Record<AnalysisCoverageState, string> = {
  complete: t('complete'),
  partial: t('partial'),
  missing: t('missing'),
  unavailable: t('unavailable'),
};

/** Coverage channel ids are shown as lower-case words; unknown ids stay as they are. */
const COVERAGE_CHANNEL_LABELS: Readonly<Record<string, string>> = {
  scenes: t('scenes'),
  cuts: t('cuts'),
  speech: t('speech'),
  people: t('people'),
  motion: t('motion'),
  focus: t('focus'),
  quality: t('quality'),
  audio: t('audio'),
  text: t('text'),
};

function coverageChannelLabel(channel: string): string {
  return COVERAGE_CHANNEL_LABELS[channel] ?? channel;
}

function summaryLabel(title: string, value: { label: string; detail?: string } | undefined) {
  if (!value) return null;
  return <div className="AnalysisSceneCard__fact"><dt>{title}</dt><dd>{value.label}{value.detail ? ` · ${value.detail}` : ''}</dd></div>;
}

export function AnalysisSceneCard({
  scene,
  playheadTime,
  selectedPersonId,
  onRequestKeyframe,
  onPersonSelect,
  onWordClick,
  onDescriptionRequest,
}: AnalysisSceneCardProps) {
  const duration = Math.max(0, scene.range.end - scene.range.start);
  const activeSpeaker = scene.speakerTurns.find(turn => playheadTime !== undefined && playheadTime >= turn.start && playheadTime < turn.end);
  const coverage = Object.entries(scene.coverage).filter(([, item]) => item && item.state !== 'complete');
  return (
    <article aria-label={t('Scene {scene}', { scene: scene.index ?? scene.id })} className="AnalysisSceneCard">
      <header className="AnalysisSceneCard__header">
        <div>
          <p className="AnalysisSceneCard__eyebrow">{scene.boundarySource === 'scene-block' ? t('Scene {scene}', { scene: scene.index ?? scene.id }) : t('Shot fallback {scene}', { scene: scene.index ?? scene.id })}</p>
          <h3>{formatAnalysisSceneTime(scene.range.start)}–{formatAnalysisSceneTime(scene.range.end)} <span>{t('{seconds}s', { seconds: formatNumber(duration, { minimumFractionDigits: 1, maximumFractionDigits: 1 }) })}</span></h3>
        </div>
        {scene.keyframe && (
          <button className="AnalysisSceneCard__keyframe" onClick={() => onRequestKeyframe?.(scene.keyframe!.ref, scene)} type="button">
            {t('Load keyframe')}
          </button>
        )}
      </header>

      <dl className="AnalysisSceneCard__facts">
        {summaryLabel(t('Setup'), scene.setup)}
        {summaryLabel(t('Camera'), scene.camera)}
        {summaryLabel(t('Focus'), scene.focus)}
        {summaryLabel(t('Motion'), scene.motion)}
        {summaryLabel(t('Audio'), scene.audio)}
      </dl>

      <section aria-label={t('Visible people')} className="AnalysisSceneCard__section">
        <h4>{t('People')}</h4>
        {scene.people.length === 0 ? <p className="AnalysisSceneCard__muted">{t('No verified people in this range.')}</p> : (
          <div className="AnalysisSceneCard__chips">
            {scene.people.map(person => <AnalysisPersonChip key={person.id} person={person} selected={person.id === selectedPersonId} speakerState={activeSpeaker?.personId === person.id ? activeSpeaker.state : undefined} onSelect={candidate => onPersonSelect?.(candidate, scene)} />)}
          </div>
        )}
        {activeSpeaker && <p className="AnalysisSceneCard__speaker">{t('{state}: {speaker}', { state: activeSpeaker.state === 'offscreen' ? t('Off-screen speaker') : activeSpeaker.state === 'active' ? t('Active speaker') : t('Speaker mapping unknown'), speaker: activeSpeaker.speakerLabel })}</p>}
      </section>

      {(scene.description || onDescriptionRequest) && <section className="AnalysisSceneCard__section">
        <h4>{t('Description')}</h4>
        {scene.description ? <><p>{scene.description.text}</p>{scene.description.provenance && <p className="AnalysisSceneCard__muted">{t('Source: {source}', { source: scene.description.provenance })}</p>}</> : <button className="AnalysisSceneCard__action" onClick={() => onDescriptionRequest?.(scene)} type="button">{t('Describe this scene')}</button>}
      </section>}

      {scene.ocr.length > 0 && <section className="AnalysisSceneCard__section"><h4>{t('On-screen text')}</h4><ul className="AnalysisSceneCard__list">{scene.ocr.map(item => <li key={item.id}><span>{item.text}</span><small>{item.kind ?? t('unknown')} · {formatAnalysisSceneTime(item.start)}–{formatAnalysisSceneTime(item.end)}</small></li>)}</ul></section>}
      {scene.qualityIssues.length > 0 && <section className="AnalysisSceneCard__section"><h4>{t('Quality')}</h4><ul className="AnalysisSceneCard__list">{scene.qualityIssues.map(issue => <li className={`AnalysisSceneCard__issue AnalysisSceneCard__issue--${issue.severity}`} key={issue.id}><span>{issue.label}</span>{issue.detail && <small>{issue.detail}</small>}</li>)}</ul></section>}
      {coverage.length > 0 && <section aria-label={t('Analysis coverage')} className="AnalysisSceneCard__coverage"><strong>{t('Partial analysis')}</strong>{coverage.map(([channel, item]) => <span key={channel}>{item!.detail
        ? t('{channel}: {state} — {detail}', { channel: coverageChannelLabel(channel), state: COVERAGE_STATE_LABELS[item!.state], detail: item!.detail })
        : t('{channel}: {state}', { channel: coverageChannelLabel(channel), state: COVERAGE_STATE_LABELS[item!.state] })}</span>)}</section>}

      <AnalysisSceneTranscript sceneRange={scene.range} words={scene.transcript} speakerTurns={scene.speakerTurns} playheadTime={playheadTime} onWordClick={word => onWordClick?.(word, scene)} />
    </article>
  );
}
