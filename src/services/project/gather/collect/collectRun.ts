// Runs a collect plan so that no file can be lost. Every entry walks one way through
//   planned → copying → verified → switched → saved → removed | kept
// and the journal is written before each step starts (write-ahead). A source is removed only after its
// copy was read back with the right size and SHA-256 AND the project pointing to the copy was saved.
// A run that stops anywhere (tab closed, disk full, missing permission, cancel) continues from the journal.

import { RepositoryError } from '../../repository/contracts';
import { StreamHash } from '../../repository/segments/streamHash';
import type { CollectPlan, CollectPlanEntry } from './collectPlan';
import { formatNumber, msg, t } from '../../../../i18n';

export type CollectEntryState = 'planned' | 'copying' | 'verified' | 'switched' | 'saved' | 'removed' | 'kept' | 'failed';

export interface CollectJournalEntry extends CollectPlanEntry {
  state: CollectEntryState;
  /** Size and change time of the source when it was copied; a source that differs later is not removed. */
  source?: { size: number; lastModified: number };
  /** How the source was removed (helper, folder access, file access, browser storage). */
  removedHow?: string;
  /** Why the source stayed, or why the entry failed. */
  note?: string;
}

export interface CollectJournal {
  format: 'masterselects-collect-journal';
  formatVersion: 1;
  runId: string;
  startedAt: string;
  updatedAt: string;
  phase: 'copy' | 'switch' | 'remove' | 'done';
  options: CollectPlan['options'];
  entries: CollectJournalEntry[];
  skipped: CollectPlan['skipped'];
}

export interface CollectJournalStore {
  read(): Promise<CollectJournal | null>;
  write(journal: CollectJournal): Promise<void>;
}

export type SourceRemoval = { removed: true; how: string } | { removed: false; reason: string };

/** Everything the run touches. The browser wiring implements these with project-folder handles. */
export interface CollectPorts {
  /** The current bytes of the source (downloads a remote original first). */
  openSource(entry: CollectPlanEntry, signal?: AbortSignal): Promise<File | Blob>;
  /** Writes a new file at a project-relative path, creating folders. Replaces a partial file of this run. */
  writeTarget(path: string, chunks: AsyncIterable<Uint8Array>, signal?: AbortSignal): Promise<void>;
  readTarget(path: string): Promise<Blob | null>;
  removeTarget(path: string): Promise<void>;
  /** Points every media item of the entry to the copy (idempotent). */
  switchMedia(entry: CollectPlanEntry): Promise<void>;
  saveProject(): Promise<void>;
  /** Size and change time of the source now, or null when it is gone. */
  statSource(entry: CollectJournalEntry): Promise<{ size: number; lastModified: number } | null>;
  removeSource(entry: CollectPlanEntry): Promise<SourceRemoval>;
}

export interface CollectProgress { entry: CollectJournalEntry; written: number; total: number; }
export interface CollectRunOptions { signal?: AbortSignal; onProgress?: (progress: CollectProgress) => void; now?: () => Date; }
export interface CollectResult {
  journal: CollectJournal;
  moved: CollectJournalEntry[];
  copied: CollectJournalEntry[];
  failed: CollectJournalEntry[];
  /** True when the run continued a journal of an earlier, interrupted run. */
  resumed: boolean;
}

const READ_BYTES = 4 * 1024 * 1024;
const DONE_STATES: ReadonlySet<CollectEntryState> = new Set(['removed', 'kept', 'failed']);

/** A run stopped before it finished; the journal holds where to continue. */
export class CollectStopped extends Error {
  readonly reason: 'cancelled' | 'disk-full' | 'save-failed';
  constructor(reason: CollectStopped['reason'], message: string) { super(message); this.name = 'CollectStopped'; this.reason = reason; }
}

export function newCollectJournal(plan: CollectPlan, runId: string, now = new Date()): CollectJournal {
  const stamp = now.toISOString();
  return { format: 'masterselects-collect-journal', formatVersion: 1, runId, startedAt: stamp, updatedAt: stamp, phase: 'copy',
    options: plan.options, entries: plan.entries.map(entry => ({ ...entry, state: 'planned' })), skipped: plan.skipped };
}

/** An unfinished journal of an earlier run, which a new run must continue before planning again. */
export function isUnfinished(journal: CollectJournal | null): journal is CollectJournal {
  return Boolean(journal && journal.format === 'masterselects-collect-journal' && journal.phase !== 'done');
}

function isDiskFull(error: unknown): boolean {
  const name = error instanceof DOMException || error instanceof Error ? error.name : '';
  return name === 'QuotaExceededError' || /no space|disk full|quota/i.test(error instanceof Error ? error.message : String(error));
}
function message(error: unknown): string { return error instanceof Error ? error.message : String(error); }
function cancelled(signal?: AbortSignal): void {
  if (signal?.aborted) throw new CollectStopped('cancelled', t('Collecting was cancelled. Nothing is lost; run it again to continue.'));
}

async function* readChunks(blob: Blob, signal?: AbortSignal, onBytes?: (bytes: number) => void): AsyncGenerator<Uint8Array> {
  for (let offset = 0; offset < blob.size; offset += READ_BYTES) {
    cancelled(signal);
    const chunk = new Uint8Array(await blob.slice(offset, offset + READ_BYTES).arrayBuffer());
    onBytes?.(chunk.length); yield chunk;
  }
}

async function digest(blob: Blob, signal?: AbortSignal): Promise<string> {
  const hash = new StreamHash();
  for await (const chunk of readChunks(blob, signal)) hash.update(chunk);
  return hash.digest();
}

export async function runCollect(plan: CollectPlan | null, store: CollectJournalStore, ports: CollectPorts, options: CollectRunOptions = {}): Promise<CollectResult> {
  const { signal } = options;
  const now = options.now ?? (() => new Date());
  const previous = await store.read();
  const resumed = isUnfinished(previous);
  if (!resumed && !plan) throw new RepositoryError('corrupt', 'Nothing to collect and no unfinished run to continue');
  const journal: CollectJournal = resumed ? previous : newCollectJournal(plan!, crypto.randomUUID(), now());
  const save = async () => { journal.updatedAt = now().toISOString(); await store.write(journal); };
  const set = async (entry: CollectJournalEntry, state: CollectEntryState, extra: Partial<CollectJournalEntry> = {}) => {
    Object.assign(entry, extra, { state }); await save();
  };
  await save();
  const total = journal.entries.reduce((sum, entry) => sum + entry.bytes, 0);
  let written = journal.entries.filter(entry => entry.state !== 'planned' && entry.state !== 'copying' && entry.state !== 'failed').reduce((sum, entry) => sum + entry.bytes, 0);

  // 1. Copy and verify. A copy that is not proven identical is removed again; its source is never touched.
  if (journal.phase === 'copy') {
    for (const entry of journal.entries) {
      if (entry.state !== 'planned' && entry.state !== 'copying') continue;
      cancelled(signal);
      if (entry.state === 'copying') await ports.removeTarget(entry.target).catch(() => {});
      else if (await ports.readTarget(entry.target)) {
        await set(entry, 'failed', { note: msg('Another file appeared at the target meanwhile; nothing was copied.') }); continue;
      }
      let source: File | Blob;
      try { source = await ports.openSource(entry, signal); }
      catch (error) { cancelled(signal); await set(entry, 'failed', { note: `The source could not be read: ${message(error)}` }); continue; }
      if (source.size !== entry.identity.length) { await set(entry, 'failed', { note: msg('The source changed since import (different size).') }); continue; }
      await set(entry, 'copying', { source: { size: source.size, lastModified: source instanceof File ? source.lastModified : 0 } });
      try {
        await ports.writeTarget(entry.target, readChunks(source, signal, bytes => { written += bytes; options.onProgress?.({ entry, written, total }); }), signal);
      } catch (error) {
        await ports.removeTarget(entry.target).catch(() => {});
        if (signal?.aborted) { await set(entry, 'planned'); cancelled(signal); }
        if (isDiskFull(error)) {
          await set(entry, 'planned', { note: msg('The disk is full.') });
          throw new CollectStopped('disk-full', t('The disk is full while copying {name}. Free {size} GB or more, then run it again to continue.', { name: entry.names[0], size: formatNumber(Math.ceil((total - written) / 1e9)) }));
        }
        await set(entry, 'failed', { note: `The copy could not be written: ${message(error)}` }); continue;
      }
      const copy = await ports.readTarget(entry.target);
      let hash: string | null = null;
      try { hash = copy && copy.size === entry.identity.length ? await digest(copy, signal) : null; }
      catch (error) {
        // Cancelled while checking the copy: drop the unproven copy, so the journal says plainly "not copied yet".
        await ports.removeTarget(entry.target).catch(() => {});
        await set(entry, 'planned'); throw error;
      }
      if (hash !== entry.identity.hash) {
        await ports.removeTarget(entry.target).catch(() => {});
        await set(entry, 'failed', { note: msg('The copy did not match the original; it was removed and the original stays.') }); continue;
      }
      await set(entry, 'verified');
    }
    journal.phase = 'switch'; await save();
  }

  // 2. Point the project to the copies and save it. Until the save succeeded every source stays.
  if (journal.phase === 'switch') {
    cancelled(signal);
    for (const entry of journal.entries) {
      if (entry.state !== 'verified' && entry.state !== 'switched') continue;
      try { await ports.switchMedia(entry); await set(entry, 'switched'); }
      catch (error) { await set(entry, 'failed', { note: `The project could not be pointed to the copy: ${message(error)}. The original stays; the copy can be deleted.` }); }
    }
    try { await ports.saveProject(); }
    catch (error) { throw new CollectStopped('save-failed', t('The project could not be saved ({reason}). No original was removed; run it again to continue.', { reason: message(error) })); }
    for (const entry of journal.entries) if (entry.state === 'switched') entry.state = 'saved';
    journal.phase = 'remove'; await save();
  }

  // 3. Remove sources of moved entries, each only when its copy is still there and the source is unchanged.
  if (journal.phase === 'remove') {
    for (const entry of journal.entries) {
      if (entry.state !== 'saved') continue;
      cancelled(signal);
      if (entry.action !== 'move') { await set(entry, 'kept', { note: entry.keepReason ?? msg('Copied; the original stays.') }); continue; }
      const copy = await ports.readTarget(entry.target);
      if (!copy || copy.size !== entry.identity.length) { await set(entry, 'kept', { note: msg('The copy is no longer complete, so the original stays.') }); continue; }
      const current = await ports.statSource(entry);
      if (!current) { await set(entry, 'removed', { removedHow: 'already gone' }); continue; }
      if (entry.source && (current.size !== entry.source.size || (entry.source.lastModified && current.lastModified !== entry.source.lastModified))) {
        await set(entry, 'kept', { note: msg('The original changed after it was copied, so it stays.') }); continue;
      }
      let removal: SourceRemoval;
      try { removal = await ports.removeSource(entry); }
      catch (error) { removal = { removed: false, reason: message(error) }; }
      if (removal.removed) await set(entry, 'removed', { removedHow: removal.how });
      else await set(entry, 'kept', { note: `The original could not be removed: ${removal.reason}` });
    }
    journal.phase = 'done'; await save();
  }

  const finished = journal.entries.filter(entry => DONE_STATES.has(entry.state));
  return {
    journal, resumed,
    moved: finished.filter(entry => entry.state === 'removed'),
    copied: finished.filter(entry => entry.state === 'kept'),
    failed: finished.filter(entry => entry.state === 'failed'),
  };
}

/** One line per file, for the log a person reads: what went from where to where. */
export function collectLogLines(journal: CollectJournal): string[] {
  const verb: Record<CollectEntryState, string> = { planned: 'waiting', copying: 'copying', verified: 'copied', switched: 'copied', saved: 'copied',
    removed: 'moved', kept: 'copied', failed: 'failed' };
  return journal.entries.map(entry => `${verb[entry.state]}: ${entry.sourceLabel} → ${entry.target}${entry.note ? ` (${entry.note})` : ''}${entry.removedHow ? ` [removed via ${entry.removedHow}]` : ''}`);
}
