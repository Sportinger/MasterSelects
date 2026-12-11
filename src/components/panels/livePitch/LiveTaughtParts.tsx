// Taught parts of one Live Notes analysis: teach a part by playing it once, then
// see which one plays, rename or delete it.

import { useState } from 'react';
import { ResolveInspectorIconButton, ResolveInspectorRow } from '../properties/resolveInspector/ResolveInspectorPrimitives';
import { livePitchManager } from '../../../services/livePitch/livePitchManager';
import { LIVE_NOTES_CC } from '../../../services/livePitch/liveNotesMidiDevice';
import { isReadablePart, MAX_TAUGHT_PARTS, type TaughtPart, type TaughtPartStatus } from '../../../services/livePitch/parts/taughtParts';
import type { LivePitchAnalysisSettings } from '../../../services/livePitch/livePitchTypes';
import { useLivePitchStore, type LivePitchRuntimeStatus } from '../../../stores/livePitchStore';
import { t } from '../../../i18n';

function TaughtPartRow({ analysisId, part, status }: { analysisId: string; part: TaughtPart; status: TaughtPartStatus | undefined }) {
  const renameTaughtPart = useLivePitchStore((state) => state.renameTaughtPart);
  const removeTaughtPart = useLivePitchStore((state) => state.removeTaughtPart);
  const [draft, setDraft] = useState<string | null>(null);
  const [confirming, setConfirming] = useState(false);
  const playing = status?.playing ?? false;
  const percent = Math.round((playing ? status!.position : status?.match ?? 0) * 100);
  const readable = isReadablePart(part);

  const commit = () => {
    const name = draft?.trim();
    if (name && name !== part.name) renameTaughtPart(analysisId, part.id, name);
    setDraft(null);
  };

  return (
    <div className={`live-notes-taught-row${playing ? ' is-playing' : ''}`} data-testid={`live-notes-part-${part.slot}`}>
      <input
        type="text"
        className="resolve-inspector-text-input"
        aria-label={t('Name of {part}', { part: part.name })}
        value={draft ?? part.name}
        onChange={(event) => setDraft(event.target.value)}
        onBlur={commit}
        onKeyDown={(event) => {
          event.stopPropagation();
          if (event.key === 'Enter') event.currentTarget.blur();
          if (event.key === 'Escape') setDraft(null);
        }}
      />
      <div
        className="live-notes-meter"
        role="progressbar"
        aria-label={playing ? t('Position in {part}', { part: part.name }) : t('Match of {part}', { part: part.name })}
        aria-valuenow={percent}
        title={playing
          ? t('Playing, {percent} % through the part', { percent })
          : t('Not playing, {percent} % of the match it needs', { percent })}
      >
        <div className="live-notes-meter-fill" style={{ width: `${percent}%` }} />
      </div>
      <span
        className="live-notes-muted"
        title={t('CC {playing} playing, CC {position} position', {
          playing: LIVE_NOTES_CC.taughtPlayingBase + part.slot,
          position: LIVE_NOTES_CC.taughtPositionBase + part.slot,
        })}
      >
        {readable ? t('{seconds} s', { seconds: part.seconds }) : t('saved by a newer version')}
      </span>
      <ResolveInspectorIconButton
        ariaLabel={confirming ? t('Really delete {part}', { part: part.name }) : t('Delete {part}', { part: part.name })}
        className="resolve-inspector-text-button"
        title={confirming ? t('Click again to delete this part') : t('Delete this part (asks once)')}
        onClick={(event) => {
          event.currentTarget.blur();
          if (confirming) {
            removeTaughtPart(analysisId, part.id);
            return;
          }
          setConfirming(true);
          globalThis.setTimeout(() => setConfirming(false), 3000);
        }}
      >
        {confirming ? t('Sure?') : t('Delete')}
      </ResolveInspectorIconButton>
    </div>
  );
}

interface LiveTaughtPartsProps {
  analysis: LivePitchAnalysisSettings;
  status: LivePitchRuntimeStatus;
}

export function LiveTaughtParts({ analysis, status }: LiveTaughtPartsProps) {
  const parts = analysis.taughtParts.toSorted((a, b) => a.slot - b.slot);
  const { teaching } = status;
  const running = status.state === 'running';
  const full = parts.length >= MAX_TAUGHT_PARTS;
  const hint = teaching
    ? t('Play the part once: {seconds} s, {notes} notes', { seconds: teaching.seconds, notes: teaching.notes })
    : full ? t('All eight parts are taken')
      : !running ? t('Start the analysis to teach a part')
        : parts.length === 0 ? t('Press, play a part once, press Finish') : '';

  return (
    <div className="live-notes-taught" data-testid={`live-notes-taught-${analysis.id}`}>
      <ResolveInspectorRow label={t('Taught parts')} title={t('Play a melody or section once; Live Notes recognises it when it comes back')}>
        <div className="live-notes-taught-actions">
          <button
            type="button"
            className={`live-notes-button${teaching ? ' is-teaching' : ''}`}
            disabled={!teaching && (!running || full)}
            onClick={(event) => {
              event.currentTarget.blur();
              if (teaching) livePitchManager.finishTeaching(analysis.id);
              else livePitchManager.startTeaching(analysis.id);
            }}
          >
            {teaching ? t('Finish') : t('Learn part')}
          </button>
          {teaching && (
            <button
              type="button"
              className="live-notes-button live-notes-button--quiet"
              onClick={(event) => {
                event.currentTarget.blur();
                livePitchManager.cancelTeaching(analysis.id);
              }}
            >
              {t('Cancel')}
            </button>
          )}
          <span className="live-notes-muted">{hint}</span>
        </div>
      </ResolveInspectorRow>
      {status.teachingNote && <div className="live-notes-error" role="alert">{status.teachingNote}</div>}
      {parts.map((part) => (
        <TaughtPartRow key={part.id} analysisId={analysis.id} part={part} status={running ? status.taught.find(({ id }) => id === part.id) : undefined} />
      ))}
    </div>
  );
}
