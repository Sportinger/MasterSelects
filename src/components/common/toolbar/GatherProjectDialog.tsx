// File → Gather project files…: one place to bring every file a project uses together.
// "Export as ZIP" writes the project and all reachable originals into one .msproj file (a ZIP that
// opens as a project). The overview comes first: what is ready, what is fetched, what is missing.

import { useCallback, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { IconAlertTriangle, IconCloudDownload, IconFileZip, IconFolderDown, IconPackage } from '@tabler/icons-react';
import { GatherCollectPanel } from './GatherCollectPanel';
import { MenuDialogHeader } from '../MenuDialogHeader';
import { useDialogKeys } from '../useDialogKeys';
import { getActiveRepositorySession } from '../../../services/project/repository/lifecycle/editorRepositoryLifecycle';
import { pickArchiveOutput, type ArchiveOutput } from '../../../services/project/repository/lifecycle/exportProjectArchive';
import { scanGatherSources, type GatherSourceScan } from '../../../services/project/gather/gatherSources';
import { exportGatheredArchive, type GatherArchiveResult } from '../../../services/project/gather/gatherArchive';
import { formatGatherBytes } from '../../../services/project/gather/gatherFormat';
import { Logger } from '../../../services/logger';
import '../WhatsNewDialog.css';
import '../menuDialogs.css';
import './GatherProjectDialog.css';
import { t, plural } from '../../../i18n';

const log = Logger.create('GatherProjectDialog');

type Phase = { kind: 'scanning' } | { kind: 'ready' } | { kind: 'exporting'; written: number } | { kind: 'done'; result: GatherArchiveResult };

/** Counts written bytes for the progress bar. */
function countingOutput(output: ArchiveOutput, onBytes: (bytes: number) => void): ArchiveOutput {
  let written = 0;
  return {
    write: async chunk => { await output.write(chunk); written += chunk.byteLength; onBytes(written); },
    patch: output.patch ? (position, bytes) => output.patch!(position, bytes) : undefined,
    close: () => output.close(),
    abort: error => output.abort(error),
  };
}

export function GatherProjectDialog({ onClose, projectName }: { onClose(): void; projectName?: string }) {
  const dialogRef = useRef<HTMLDivElement>(null);
  const controller = useRef<AbortController | null>(null);
  const mounted = useRef(true);
  const [phase, setPhase] = useState<Phase>({ kind: 'scanning' });
  const [scan, setScan] = useState<GatherSourceScan | null>(null);
  const [includeConversations, setIncludeConversations] = useState(false);
  const [showMissing, setShowMissing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [mode, setMode] = useState<'zip' | 'collect'>('zip');
  const [collectBusy, setCollectBusy] = useState(false);
  const collectController = useRef<AbortController | null>(null);
  const session = getActiveRepositorySession();
  const busy = phase.kind === 'exporting' || collectBusy;

  const runScan = useCallback(async () => {
    if (!session) { setError(t('Open a project first.')); return; }
    setPhase({ kind: 'scanning' }); setError(null);
    try {
      const result = await scanGatherSources(session);
      if (mounted.current) { setScan(result); setPhase({ kind: 'ready' }); }
    } catch (cause) {
      log.error('Gather scan failed', cause);
      if (mounted.current) { setError(cause instanceof Error ? cause.message : String(cause)); setPhase({ kind: 'ready' }); }
    }
  }, [session]);

  useEffect(() => {
    mounted.current = true;
    const focus = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    dialogRef.current?.focus();
    void runScan();
    return () => { mounted.current = false; if (focus?.isConnected) focus.focus(); };
  }, [runScan]);

  const close = useCallback(() => {
    if (busy) { controller.current?.abort(); collectController.current?.abort(); } else onClose();
  }, [busy, onClose]);
  useDialogKeys(dialogRef, close);

  async function startExport() {
    if (!session || !scan) return;
    setError(null);
    let output: ArchiveOutput | null = null;
    const abort = new AbortController(); controller.current = abort;
    try {
      // The save picker needs the click's user gesture, so it opens before anything else is awaited.
      output = await pickArchiveOutput(projectName ?? '');
      if (!output) return;
      if (getActiveRepositorySession() !== session) throw new Error(t('The project changed while choosing the destination. Gather again.'));
      setPhase({ kind: 'exporting', written: 0 });
      const counted = countingOutput(output, written => { if (mounted.current) setPhase({ kind: 'exporting', written }); });
      const result = await exportGatheredArchive(session, scan, counted, { includeConversations }, abort.signal);
      if (mounted.current) setPhase({ kind: 'done', result });
    } catch (cause) {
      await output?.abort(cause).catch(() => {});
      const cancelled = abort.signal.aborted;
      log.error('Gather export did not complete', cause);
      if (mounted.current) {
        setError(cancelled ? t('Export cancelled. Nothing was kept.') : cause instanceof Error ? cause.message : String(cause));
        setPhase({ kind: 'ready' });
      }
    } finally { if (controller.current === abort) controller.current = null; }
  }

  const missing = scan?.items.filter(item => item.status === 'missing') ?? [];
  const total = scan ? scan.totalBytes : 0;
  const percent = phase.kind === 'exporting' && total > 0 ? Math.min(100, Math.round(phase.written / total * 100)) : 0;
  const blurOnPointer = (event: React.PointerEvent<HTMLElement>) => event.currentTarget.blur();

  return createPortal(
    <div className="whats-new-backdrop" onMouseDown={event => { if (event.target === event.currentTarget && !busy) onClose(); }}>
      <div ref={dialogRef} className="welcome-overlay ms-menu-dialog gather-dialog" role="dialog" aria-modal="true" aria-label={t('Gather project files')} tabIndex={-1}>
        <MenuDialogHeader kicker={t('Gather project files')} onClose={close} />
        <div className="ms-menu-body">
          <div className="gather-modes" role="radiogroup" aria-label={t('What to do')}>
            <button type="button" role="radio" aria-checked={mode === 'zip'} disabled={busy} className={`ms-menu-glass gather-mode ${mode === 'zip' ? 'is-blue is-selected' : ''}`}
              onPointerUp={blurOnPointer} onClick={() => setMode('zip')}>
              <IconFileZip size={22} stroke={1.8} aria-hidden="true" />
              <span>
                <strong>{t('Export as ZIP')}</strong>
                <span className="ms-menu-sub">{t('The project and every original it uses, from all places, in one .msproj file (a ZIP). Open it with File → Open to continue on any computer.')}</span>
              </span>
            </button>
            <button type="button" role="radio" aria-checked={mode === 'collect'} disabled={busy} className={`ms-menu-glass gather-mode ${mode === 'collect' ? 'is-blue is-selected' : ''}`}
              onPointerUp={blurOnPointer} onClick={() => setMode('collect')}>
              <IconFolderDown size={22} stroke={1.8} aria-hidden="true" />
              <span>
                <strong>{t('Collect into project folder')}</strong>
                <span className="ms-menu-sub">{t("Moves every file into the project's media folder, sorted into folders. The project then uses the new places.")}</span>
              </span>
            </button>
          </div>

          {mode === 'collect' && phase.kind !== 'scanning' && (
            <GatherCollectPanel session={session} scan={scan} controller={collectController} onBusyChange={setCollectBusy} onDone={onClose} />
          )}

          {mode === 'zip' && <>
          {phase.kind === 'scanning' && <p className="ms-menu-note" role="status">{t('Checking where every media file is…')}</p>}

          {scan && phase.kind !== 'scanning' && (
            <ul className="ms-menu-tiles gather-counts" aria-label={t('Media overview')}>
              <li className="ms-menu-glass is-green ms-menu-tile">
                <IconPackage size={16} stroke={1.9} aria-hidden="true" />
                <strong>{t('{count} ready', { count: scan.counts.ready + scan.counts.embedded })}</strong>
                <span className="ms-menu-sub">{t('{size} in total', { size: formatGatherBytes(total) })}</span>
              </li>
              <li className="ms-menu-glass is-blue ms-menu-tile">
                <IconCloudDownload size={16} stroke={1.9} aria-hidden="true" />
                <strong>{t('{count} to fetch', { count: scan.counts.fetch })}</strong>
                <span className="ms-menu-sub">{t('From another device or the cloud')}</span>
              </li>
              <li className={`ms-menu-glass ms-menu-tile ${missing.length ? 'is-gold' : ''}`}>
                <IconAlertTriangle size={16} stroke={1.9} aria-hidden="true" />
                <strong>{t('{count} missing', { count: missing.length })}</strong>
                <span className="ms-menu-sub">{missing.length ? t('Stay offline in the ZIP') : t('Nothing missing')}</span>
              </li>
            </ul>
          )}

          {missing.length > 0 && phase.kind !== 'scanning' && (
            <div className="gather-missing">
              <div className="ms-menu-row">
                <button className="ms-menu-link" type="button" aria-expanded={showMissing} onPointerUp={blurOnPointer} onClick={() => setShowMissing(value => !value)}>
                  {showMissing ? t('Hide missing files') : t('Show missing files')}
                </button>
                <button className="ms-menu-link" type="button" disabled={busy} onPointerUp={blurOnPointer} onClick={() => { void runScan(); }}>{t('Scan again')}</button>
              </div>
              {showMissing && (
                <ul className="gather-missing-list">
                  {missing.map(item => <li key={item.id}><strong>{item.name}</strong><span className="ms-menu-sub">{item.reason && t(item.reason)}</span></li>)}
                </ul>
              )}
            </div>
          )}

          {phase.kind !== 'done' && (
            <label className="gather-option">
              <input type="checkbox" checked={includeConversations} disabled={busy} onChange={event => setIncludeConversations(event.target.checked)} />
              <span>{t('Include AI conversations and job journals')}</span>
            </label>
          )}

          {phase.kind === 'exporting' && (
            <div className="gather-progress" role="status" aria-live="polite">
              <div className="gather-progress-bar" aria-hidden="true"><span style={{ width: `${percent}%` }} /></div>
              <span className="ms-menu-sub">{t('Writing {written} of about {total}…', { written: formatGatherBytes(phase.written), total: formatGatherBytes(total) })}</span>
            </div>
          )}

          {phase.kind === 'done' && (
            <div className="ms-menu-message is-success" role="status">
              {plural(phase.result.originals, 'Saved. {count} original streamed ({size}).', 'Saved. {count} originals streamed ({size}).', { size: formatGatherBytes(phase.result.bytes) })}
              {phase.result.missing.length > 0 && <>{' '}{plural(phase.result.missing.length, '{count} missing file stays offline: {names}', '{count} missing files stay offline: {names}', {
                names: `${phase.result.missing.slice(0, 3).map(item => item.name).join(', ')}${phase.result.missing.length > 3 ? ' …' : ''}`,
              })}</>}
            </div>
          )}

          {error && <div className="ms-menu-message is-error" role="alert">{error}</div>}

          <div className="ms-menu-row gather-actions">
            {phase.kind === 'done'
              ? <button className="ms-menu-primary" type="button" onPointerUp={blurOnPointer} onClick={onClose}>{t('Done')}</button>
              : <>
                  <button className="ms-menu-secondary" type="button" onPointerUp={blurOnPointer} onClick={close}>{busy ? t('Cancel export') : t('Cancel')}</button>
                  <button className="ms-menu-primary" type="button" disabled={busy || phase.kind === 'scanning' || !scan || !session}
                    onPointerUp={blurOnPointer} onClick={() => { void startExport(); }}>
                    {busy ? t('Exporting…') : t('Export ZIP…')}
                  </button>
                </>}
          </div>
          <p className="ms-menu-note">{t('Suggested place: your Downloads folder. Large projects are written piece by piece; there must be room for the whole file.')}</p>
          </>}
          {mode === 'collect' && phase.kind === 'scanning' && <p className="ms-menu-note" role="status">{t('Checking where every media file is…')}</p>}
        </div>
      </div>
    </div>,
    document.body,
  );
}
