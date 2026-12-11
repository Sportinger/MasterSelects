// Gather project files → Collect into project folder: options, the overview of what goes where,
// the confirm click (which also asks for removal access), progress, cancel, continue and the log.

import { useCallback, useEffect, useRef, useState } from 'react';
import { IconArrowsMove, IconCopy, IconAlertTriangle } from '@tabler/icons-react';
import type { RepositorySession } from '../../../services/project/repository/RepositorySession';
import type { GatherSourceScan } from '../../../services/project/gather/gatherSources';
import { formatGatherBytes } from '../../../services/project/gather/gatherFormat';
import { prepareCollect, requestCollectAccess, startCollect, COLLECT_LOG_FOLDER, type CollectChoices, type CollectPreparation } from '../../../services/project/gather/collect/collectProject';
import { collectLogLines, type CollectProgress, type CollectResult } from '../../../services/project/gather/collect/collectRun';
import type { CollectPlanEntry } from '../../../services/project/gather/collect/collectPlan';
import { Logger } from '../../../services/logger';
import { t, plural } from '../../../i18n';

const log = Logger.create('GatherCollectPanel');
const LIST_LIMIT = 300;

type Phase = { kind: 'preparing' } | { kind: 'ready'; preparation: CollectPreparation } | { kind: 'running'; progress: CollectProgress | null }
  | { kind: 'done'; result: CollectResult } | { kind: 'stopped'; message: string };

interface Props {
  session: RepositorySession | null;
  scan: GatherSourceScan | null;
  /** The dialog cancels a running collect through this controller (Close, Escape). */
  controller: React.MutableRefObject<AbortController | null>;
  onBusyChange(busy: boolean): void;
  onDone(): void;
}

const blurOnPointer = (event: React.PointerEvent<HTMLElement>) => event.currentTarget.blur();

function EntryList({ entries }: { entries: readonly CollectPlanEntry[] }) {
  return (
    <ul className="gather-missing-list gather-collect-list">
      {entries.slice(0, LIST_LIMIT).map(entry => (
        <li key={entry.entryId}>
          <strong>{entry.target}</strong>
          <span className="ms-menu-sub">{entry.action === 'move' ? t('from {source}', { source: entry.sourceLabel }) : t('copied from {source}', { source: entry.sourceLabel })}{entry.keepReason ? ` · ${t(entry.keepReason)}` : ''}</span>
        </li>
      ))}
      {entries.length > LIST_LIMIT && <li className="ms-menu-sub">{t('… and {count} more', { count: entries.length - LIST_LIMIT })}</li>}
    </ul>
  );
}

export function GatherCollectPanel({ session, scan, controller, onBusyChange, onDone }: Props) {
  const mounted = useRef(true);
  const [choices, setChoices] = useState<CollectChoices>({ structure: 'panel', rename: false, mode: 'move', includeProjectFiles: false });
  const [phase, setPhase] = useState<Phase>({ kind: 'preparing' });
  const [showList, setShowList] = useState(false);
  const [showLog, setShowLog] = useState(false);
  const running = phase.kind === 'running';

  useEffect(() => { mounted.current = true; return () => { mounted.current = false; }; }, []);
  useEffect(() => { onBusyChange(running); }, [running, onBusyChange]);

  const prepare = useCallback(async () => {
    if (!scan) return;
    setPhase({ kind: 'preparing' });
    try {
      const preparation = await prepareCollect(session, scan, choices);
      if (mounted.current) setPhase({ kind: 'ready', preparation });
    } catch (error) {
      log.error('Collect could not be prepared', error);
      if (mounted.current) setPhase({ kind: 'stopped', message: error instanceof Error ? error.message : String(error) });
    }
  }, [session, scan, choices]);
  useEffect(() => { void prepare(); }, [prepare]);

  async function start(preparation: CollectPreparation) {
    if (!session || preparation.kind === 'unavailable') return;
    // Asking for access needs this click, so it comes before anything long.
    const denied = await requestCollectAccess(preparation.accessHandles);
    if (denied.length) log.info('Some sources stay because removing them was not allowed', { denied: denied.length });
    const abort = new AbortController(); controller.current = abort;
    setPhase({ kind: 'running', progress: null });
    try {
      const result = await startCollect(session, preparation.kind === 'plan' ? preparation.plan : null, {
        signal: abort.signal, onProgress: progress => { if (mounted.current) setPhase({ kind: 'running', progress }); },
      });
      if (mounted.current) setPhase({ kind: 'done', result });
    } catch (error) {
      log.warn('Collect stopped', error);
      if (mounted.current) setPhase({ kind: 'stopped', message: error instanceof Error ? error.message : String(error) });
    } finally { if (controller.current === abort) controller.current = null; }
  }

  const set = (patch: Partial<CollectChoices>) => setChoices(previous => ({ ...previous, ...patch }));

  if (!scan || phase.kind === 'preparing') return <p className="ms-menu-note" role="status">{t('Working out what goes where…')}</p>;

  if (phase.kind === 'ready' && phase.preparation.kind === 'unavailable') {
    return <div className="ms-menu-message is-error" role="alert">{t(phase.preparation.reason)}</div>;
  }

  if (phase.kind === 'running') {
    const progress = phase.progress;
    const percent = progress && progress.total > 0 ? Math.min(100, Math.round(progress.written / progress.total * 100)) : 0;
    return (
      <div className="gather-progress" role="status" aria-live="polite">
        <div className="gather-progress-bar" aria-hidden="true"><span style={{ width: `${percent}%` }} /></div>
        <span className="ms-menu-sub">{progress ? t('Copying {name} · {written} of {total}', { name: progress.entry.names[0], written: formatGatherBytes(progress.written), total: formatGatherBytes(progress.total) }) : t('Starting…')}</span>
        <span className="ms-menu-sub">{t('Originals are removed only after every copy is checked and the project is saved.')}</span>
        <div className="ms-menu-row gather-actions">
          <button className="ms-menu-secondary" type="button" onPointerUp={blurOnPointer} onClick={() => controller.current?.abort()}>{t('Cancel')}</button>
        </div>
      </div>
    );
  }

  if (phase.kind === 'done') {
    const { result } = phase;
    const lines = collectLogLines(result.journal);
    return (
      <>
        <div className={`ms-menu-message ${result.failed.length ? 'is-error' : 'is-success'}`} role="status">
          {result.failed.length
            ? t('{moved} moved, {copied} copied, {failed} failed (their originals stay).', { moved: result.moved.length, copied: result.copied.length, failed: result.failed.length })
            : t('{moved} moved, {copied} copied.', { moved: result.moved.length, copied: result.copied.length })}
          {' '}{t('The log is in the project folder under “{folder}”.', { folder: COLLECT_LOG_FOLDER })}
        </div>
        <button className="ms-menu-link" type="button" aria-expanded={showLog} onPointerUp={blurOnPointer} onClick={() => setShowLog(value => !value)}>
          {showLog ? t('Hide log') : t('Show log')}
        </button>
        {showLog && <ul className="gather-missing-list gather-collect-list">{lines.slice(0, LIST_LIMIT).map((line, index) => <li key={index} className="ms-menu-sub">{line}</li>)}</ul>}
        <div className="ms-menu-row gather-actions">
          <button className="ms-menu-primary" type="button" onPointerUp={blurOnPointer} onClick={onDone}>{t('Done')}</button>
        </div>
      </>
    );
  }

  if (phase.kind === 'stopped') {
    return (
      <>
        <div className="ms-menu-message is-error" role="alert">{t(phase.message)}</div>
        <div className="ms-menu-row gather-actions">
          <button className="ms-menu-primary" type="button" onPointerUp={blurOnPointer} onClick={() => { void prepare(); }}>{t('Check again')}</button>
        </div>
      </>
    );
  }

  const preparation = phase.preparation;
  if (preparation.kind === 'unfinished') {
    const { journal } = preparation;
    const done = journal.entries.filter(entry => entry.state !== 'planned' && entry.state !== 'copying').length;
    return (
      <>
        <div className="ms-menu-glass is-gold gather-mode">
          <IconAlertTriangle size={20} stroke={1.8} aria-hidden="true" />
          <div>
            <strong>{t('An earlier collect did not finish')}</strong>
            <span className="ms-menu-sub">{t('{done} of {total} files are through. Nothing was lost: continue it to finish safely, then you can collect again.', { done, total: journal.entries.length })}</span>
          </div>
        </div>
        <div className="ms-menu-row gather-actions">
          <button className="ms-menu-primary" type="button" onPointerUp={blurOnPointer} onClick={() => { void start(preparation); }}>{t('Continue')}</button>
        </div>
      </>
    );
  }

  if (preparation.kind !== 'plan') return null;
  const { plan } = preparation;
  const moving = plan.entries.filter(entry => entry.action === 'move');
  const copying = plan.entries.filter(entry => entry.action === 'copy');
  return (
    <>
      <div className="gather-choice" role="radiogroup" aria-label={t('Folder structure')}>
        <span className="ms-menu-sub">{t('Folders')}</span>
        {(['panel', 'type'] as const).map(structure => (
          <button key={structure} type="button" role="radio" aria-checked={choices.structure === structure} className={`ms-menu-pill ${choices.structure === structure ? 'is-blue' : ''}`}
            onPointerUp={blurOnPointer} onClick={() => set({ structure })}>
            {structure === 'panel' ? t('Like the Media panel') : t('By type (Video, Audio, Images, 3D)')}
          </button>
        ))}
      </div>
      <label className="gather-option"><input type="checkbox" checked={choices.rename} onChange={event => set({ rename: event.target.checked })} /><span>{t('Rename files after their Media panel names')}</span></label>
      <label className="gather-option"><input type="checkbox" checked={choices.mode === 'copy'} onChange={event => set({ mode: event.target.checked ? 'copy' : 'move' })} /><span>{t('Copy instead of move (originals stay where they are)')}</span></label>
      <label className="gather-option"><input type="checkbox" checked={choices.includeProjectFiles} onChange={event => set({ includeProjectFiles: event.target.checked })} /><span>{t('Also re-sort files already in the project folder')}</span></label>

      <ul className="ms-menu-tiles gather-counts" aria-label={t('Collect overview')}>
        <li className="ms-menu-glass is-green ms-menu-tile">
          <IconArrowsMove size={16} stroke={1.9} aria-hidden="true" />
          <strong>{t('{count} to move', { count: moving.length })}</strong>
          <span className="ms-menu-sub">{plan.renamed ? t('{count} renamed', { count: plan.renamed }) : t('Names stay')}</span>
        </li>
        <li className="ms-menu-glass is-blue ms-menu-tile">
          <IconCopy size={16} stroke={1.9} aria-hidden="true" />
          <strong>{t('{count} only copied', { count: copying.length })}</strong>
          <span className="ms-menu-sub">{choices.mode === 'copy' ? t('As chosen') : t('Their originals stay')}</span>
        </li>
        <li className={`ms-menu-glass ms-menu-tile ${plan.skipped.length ? 'is-gold' : ''}`}>
          <IconAlertTriangle size={16} stroke={1.9} aria-hidden="true" />
          <strong>{t('{count} left out', { count: plan.skipped.length })}</strong>
          <span className="ms-menu-sub">{t('Missing or already in place')}</span>
        </li>
      </ul>
      <p className="ms-menu-note">{t('Needs about {size} free on the disk of the project folder. Every copy is checked before its original is removed, and only after the project was saved.', { size: formatGatherBytes(plan.bytes) })}</p>

      <button className="ms-menu-link" type="button" aria-expanded={showList} onPointerUp={blurOnPointer} onClick={() => setShowList(value => !value)}>
        {showList ? t('Hide what goes where') : t('Show what goes where')}
      </button>
      {showList && (
        <>
          <EntryList entries={plan.entries} />
          {plan.skipped.length > 0 && (
            <ul className="gather-missing-list">
              {plan.skipped.slice(0, LIST_LIMIT).map(item => <li key={item.mediaId}><strong>{item.name}</strong><span className="ms-menu-sub">{t(item.reason)}</span></li>)}
            </ul>
          )}
        </>
      )}

      <div className="ms-menu-row gather-actions">
        <button className="ms-menu-primary" type="button" disabled={!plan.entries.length} onPointerUp={blurOnPointer} onClick={() => { void start(preparation); }}>
          {choices.mode === 'copy'
            ? plural(plan.entries.length, 'Copy {count} file', 'Copy {count} files')
            : plural(plan.entries.length, 'Collect {count} file', 'Collect {count} files')}
        </button>
      </div>
    </>
  );
}
