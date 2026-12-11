import { useEffect, useState, useSyncExternalStore } from 'react';
import { readEditStory, type EditStory, type StoryStep } from '../../../services/project/repository/history/editStory';
import { revisionSourceDisplayLabel } from '../../../services/project/repository/history/revisionSourceLabel';
import { getEditorRepositorySession, subscribeEditorRepositorySession } from '../../../services/project/repository/transaction/editorRepositorySession';
import { useCollabStore } from '../../../stores/collabStore';
import { useMediaStore } from '../../../stores/mediaStore';
import { HistoryViewSelect } from './HistoryViewSelect';
import { t, getLanguage } from '../../../i18n';

const STEP_MS = 350;
const when = new Intl.DateTimeFormat(getLanguage(), { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' });
const who = ({ author, agent }: StoryStep): string => agent ? author ? t('{author}’s assistant', { author }) : t('Assistant') : author || t('You');

/** The open composition as it grew: every edit in order, with who made it. Looking changes nothing. */
export function EditStoryView() {
  const session = useSyncExternalStore(subscribeEditorRepositorySession, getEditorRepositorySession, () => null);
  const composition = useMediaStore(state => state.compositions.find(comp => comp.id === state.activeCompositionId)), id = composition?.id;
  const together = useCollabStore(state => state.together);
  const [story, setStory] = useState<EditStory | null>(null), [from, setFrom] = useState<string | null>(null), [reload, setReload] = useState(0);
  const [at, setAt] = useState(0), [playing, setPlaying] = useState(false), [note, setNote] = useState<string | null>(null);
  useEffect(() => { setFrom(null); }, [session, id]);
  useEffect(() => {
    if (!session || !id) return;
    const controller = new AbortController();
    setStory(null); setPlaying(false); setNote(null);
    void (async () => {
      if (!from) await session.coordinator.flush();
      const revisionId = from ?? session.coordinator.getStatus().revisionId;
      const next = revisionId ? await readEditStory(session.client, revisionId, id, controller.signal) : { steps: [], older: null };
      if (!controller.signal.aborted) { setStory(next); setAt(Math.max(0, next.steps.length - 1)); }
    })().catch(error => { if (!controller.signal.aborted) setNote(error instanceof Error ? error.message : String(error)); });
    return () => controller.abort();
  }, [session, id, from, reload]);
  const last = (story?.steps.length ?? 0) - 1, step = story?.steps[at];
  useEffect(() => {
    if (!playing) return;
    const timer = setTimeout(() => { if (at >= last) setPlaying(false); else setAt(at + 1); }, STEP_MS);
    return () => clearTimeout(timer);
  }, [playing, at, last]);
  const restore = async () => {
    if (!session || !step) return;
    try {
      const result = await session.coordinator.checkout(step.revisionId);
      setNote(result.status === 'applied' ? t('The project is back at this edit. Undo or the list of changes brings you forward again.') : result.error ?? t('This version could not be restored.'));
    } catch (error) { setNote(error instanceof Error ? error.message : String(error)); }
  };
  // One scale for all steps: the picture must not jump while it plays.
  const length = Math.max(1, ...(story?.steps ?? []).flatMap(item => item.clips.map(clip => clip.start + clip.duration)));
  return (
    <div className="history-panel" onPointerUpCapture={event => (event.target as HTMLElement).closest<HTMLElement>('button, input')?.blur()}>
      <div className="history-panel-toolbar">
        <div className="history-panel-heading"><h2>{t('Replay')}</h2><span>{composition ? composition.name : t('Open a composition')}</span></div>
        <div className="history-panel-actions">
          <button type="button" disabled={!story?.older} onClick={() => setFrom(story!.older)}>{t('Older')}</button>
          <button type="button" disabled={!session || !id} onClick={() => { setFrom(null); setReload(reload + 1); }}>{t('Newest')}</button>
        </div>
      </div>
      <div className="history-query">
        <HistoryViewSelect />
        <button type="button" disabled={last < 1} onClick={() => { if (!playing && at >= last) setAt(0); setPlaying(!playing); }}>{playing ? t('Pause') : t('Play')}</button>
        <input type="range" aria-label={t('Edit')} min={0} max={Math.max(0, last)} value={at} disabled={last < 1} onChange={event => { setPlaying(false); setAt(Number(event.target.value)); }} />
      </div>
      {note && <div className="history-status" role="status">{note}</div>}
      {!step ? <div className="history-panel-empty"><strong>{story || !session || !id ? t('No edits yet') : t('Reading the history…')}</strong></div> : (
        <>
          <div className="history-story" role="img" aria-label={t('Timeline after {label}', { label: revisionSourceDisplayLabel(step.label) })}>
            {step.tracks.map(track => (
              <div key={track} className="history-story-track">
                {step.clips.filter(clip => clip.track === track).map(clip => (
                  <span key={clip.key} title={clip.name} data-changed={step.changed.has(clip.key)} style={{ left: `${clip.start / length * 100}%`, width: `${clip.duration / length * 100}%` }}>{clip.name}</span>
                ))}
              </div>
            ))}
          </div>
          <div className="history-list-footer history-story-footer">
            <div className="history-list-main"><span>{revisionSourceDisplayLabel(step.label)}</span><small>{who(step)} · {when.format(new Date(step.at))} · {t('{position} of {total}', { position: at + 1, total: last + 1 })}</small></div>
            <button type="button" disabled={!session?.opening.writable || together} title={together ? t('Not while others edit this project too: it would take back their work') : t('Takes the whole project back to this edit')} onClick={() => void restore()}>{t('Restore')}</button>
          </div>
        </>
      )}
    </div>
  );
}
