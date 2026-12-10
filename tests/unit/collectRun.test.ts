// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { hashBytes } from '../../src/services/project/repository/segments/canonical';
import { planCollect, type CollectSourceItem } from '../../src/services/project/gather/collect/collectPlan';
import { CollectStopped, collectLogLines, runCollect, type CollectJournal, type CollectPorts } from '../../src/services/project/gather/collect/collectRun';

// Collect = move into the project folder. Whatever stops a run, no original may be lost, and the next
// run continues where the journal says. Sources are removed only after the verified copy was saved.

interface Source { bytes: Uint8Array; lastModified: number }
async function fixture(count: number, options: { mode?: 'move' | 'copy' } = {}) {
  const sources = new Map<string, Source>(); const items: CollectSourceItem[] = [];
  for (let index = 0; index < count; index += 1) {
    const bytes = Uint8Array.from({ length: 5_000 + index * 1_000 }, (_, at) => (at * 7 + index) % 251);
    const key = `/footage/clip${index}.mov`; sources.set(key, { bytes, lastModified: 1000 + index });
    items.push({ mediaId: `m${index}`, name: `Clip ${index}`, fileName: `clip${index}.mov`, type: 'video', folderPath: ['Shoot'], bytes: bytes.length,
      identity: { hash: await hashBytes(bytes), length: bytes.length }, location: 'outside', sourceKey: key, sourceLabel: key });
  }
  const plan = planCollect(items, { structure: 'panel', rename: false, mode: options.mode ?? 'move', mediaFolder: 'Raw', includeProjectFiles: false });
  return { sources, plan };
}

/** An in-memory project folder, project and source disk with switchable failures. */
function world(sources: Map<string, Source>) {
  const targets = new Map<string, Uint8Array>(); const pointers = new Map<string, string>();
  const state = { saved: new Map<string, string>(), saves: 0, writes: 0, journal: null as CollectJournal | null, journalWrites: 0,
    failWriteAt: -1, diskFullAt: -1, corruptCopy: '', failSave: false, denyRemove: new Set<string>(), abortAfterWrites: -1, controller: new AbortController(), crashAfterJournalWrites: -1 };
  const ports: CollectPorts = {
    async openSource(entry) { const source = sources.get(entry.sourceKey!); if (!source) throw new Error('gone'); return new File([source.bytes.slice()], 'source', { lastModified: source.lastModified }); },
    async writeTarget(path, chunks) {
      state.writes += 1;
      if (state.writes === state.diskFullAt) throw new DOMException('The disk is full', 'QuotaExceededError');
      if (state.writes === state.failWriteAt) throw new Error('write failed');
      const parts: Uint8Array[] = []; for await (const chunk of chunks) parts.push(chunk.slice());
      if (state.writes === state.abortAfterWrites) state.controller.abort();
      const bytes = new Uint8Array(await new Blob(parts).arrayBuffer());
      if (path === state.corruptCopy) bytes[0] ^= 1;
      targets.set(path, bytes);
    },
    async readTarget(path) { const bytes = targets.get(path); return bytes ? new Blob([bytes.slice()]) : null; },
    async removeTarget(path) { targets.delete(path); },
    async switchMedia(entry) { for (const id of entry.mediaIds) pointers.set(id, entry.target); },
    async saveProject() { if (state.failSave) throw new Error('storage busy'); state.saves += 1; state.saved = new Map(pointers); },
    async statSource(entry) { const source = sources.get(entry.sourceKey!); return source ? { size: source.bytes.length, lastModified: source.lastModified } : null; },
    async removeSource(entry) {
      // The invariant under test: a source goes only when the saved project already points to its verified copy.
      for (const id of entry.mediaIds) expect(state.saved.get(id)).toBe(entry.target);
      expect(targets.get(entry.target)?.length).toBe(entry.identity.length);
      if (state.denyRemove.has(entry.sourceKey!)) return { removed: false, reason: 'No permission to change the folder "footage".' };
      sources.delete(entry.sourceKey!); return { removed: true, how: 'folder access' };
    },
  };
  const store = {
    async read() { return state.journal ? structuredClone(state.journal) : null; },
    async write(journal: CollectJournal) {
      state.journalWrites += 1;
      if (state.journalWrites === state.crashAfterJournalWrites) throw new Error('tab closed');
      state.journal = structuredClone(journal);
    },
  };
  return { ports, store, state, targets, pointers };
}

describe('collect run: move without loss', () => {
  it('copies, verifies, switches and saves, and only then removes the sources', async () => {
    const { sources, plan } = await fixture(3); const w = world(sources);
    const result = await runCollect(plan, w.store, w.ports);
    expect(result.moved).toHaveLength(3);
    expect(sources.size).toBe(0);
    expect([...w.targets.keys()]).toEqual(['Raw/Shoot/clip0.mov', 'Raw/Shoot/clip1.mov', 'Raw/Shoot/clip2.mov']);
    expect(w.state.saved.get('m1')).toBe('Raw/Shoot/clip1.mov');
    expect(w.state.journal?.phase).toBe('done');
    expect(collectLogLines(result.journal)[0]).toBe('moved: /footage/clip0.mov → Raw/Shoot/clip0.mov [removed via folder access]');
  });

  it('keeps every source with "copy instead of move"', async () => {
    const { sources, plan } = await fixture(2, { mode: 'copy' }); const w = world(sources);
    const result = await runCollect(plan, w.store, w.ports);
    expect(result.copied).toHaveLength(2); expect(sources.size).toBe(2); expect(w.targets.size).toBe(2);
  });

  it('a cancel in the middle of the copies loses nothing and the next run continues', async () => {
    const { sources, plan } = await fixture(3); const w = world(sources);
    w.state.abortAfterWrites = 2;
    await expect(runCollect(plan, w.store, w.ports, { signal: w.state.controller.signal })).rejects.toBeInstanceOf(CollectStopped);
    expect(sources.size).toBe(3);
    expect(w.state.saves).toBe(0);
    expect(w.state.journal?.entries.map(entry => entry.state)).toEqual(['verified', 'planned', 'planned']);
    const result = await runCollect(null, w.store, w.ports);
    expect(result.resumed).toBe(true); expect(result.moved).toHaveLength(3); expect(sources.size).toBe(0);
  });

  it('a closed tab during a copy leaves a journal from which the next run cleans up and continues', async () => {
    const { sources, plan } = await fixture(2); const w = world(sources);
    // Journal writes: start, e1 copying, e1 verified, e2 copying → the tab closes right after that.
    w.state.crashAfterJournalWrites = 5;
    await expect(runCollect(plan, w.store, w.ports)).rejects.toThrow('tab closed');
    expect(w.state.journal?.entries.map(entry => entry.state)).toEqual(['verified', 'copying']);
    w.targets.set('Raw/Shoot/clip1.mov', new Uint8Array(3)); // the partial copy
    w.state.crashAfterJournalWrites = -1;
    const result = await runCollect(null, w.store, w.ports);
    expect(result.moved).toHaveLength(2); expect(w.targets.get('Raw/Shoot/clip1.mov')?.length).toBe(6_000);
  });

  it('stops on a full disk before touching any source, and continues after space was freed', async () => {
    const { sources, plan } = await fixture(3); const w = world(sources);
    w.state.diskFullAt = 2;
    const error = await runCollect(plan, w.store, w.ports).catch(cause => cause);
    expect(error).toMatchObject({ reason: 'disk-full' });
    expect(error.message).toMatch(/disk is full while copying Clip 1/);
    expect(sources.size).toBe(3); expect(w.targets.has('Raw/Shoot/clip1.mov')).toBe(false);
    const result = await runCollect(null, w.store, w.ports);
    expect(result.moved).toHaveLength(3);
  });

  it('keeps a source it may not remove and says why', async () => {
    const { sources, plan } = await fixture(2); const w = world(sources);
    w.state.denyRemove.add('/footage/clip1.mov');
    const result = await runCollect(plan, w.store, w.ports);
    expect(result.moved.map(entry => entry.mediaIds[0])).toEqual(['m0']);
    expect(result.copied[0]).toMatchObject({ mediaIds: ['m1'], state: 'kept', note: expect.stringContaining('No permission') });
    expect(sources.has('/footage/clip1.mov')).toBe(true);
    expect(w.state.saved.get('m1')).toBe('Raw/Shoot/clip1.mov');
  });

  it('removes a bad copy, never its source, and leaves the item on its original', async () => {
    const { sources, plan } = await fixture(2); const w = world(sources);
    w.state.corruptCopy = 'Raw/Shoot/clip0.mov';
    const result = await runCollect(plan, w.store, w.ports);
    expect(result.failed[0]).toMatchObject({ mediaIds: ['m0'], note: expect.stringContaining('did not match') });
    expect(sources.has('/footage/clip0.mov')).toBe(true); expect(w.targets.has('Raw/Shoot/clip0.mov')).toBe(false);
    expect(w.state.saved.has('m0')).toBe(false);
    expect(result.moved.map(entry => entry.mediaIds[0])).toEqual(['m1']);
  });

  it('removes no source when the project cannot be saved', async () => {
    const { sources, plan } = await fixture(2); const w = world(sources);
    w.state.failSave = true;
    await expect(runCollect(plan, w.store, w.ports)).rejects.toMatchObject({ reason: 'save-failed' });
    expect(sources.size).toBe(2);
    w.state.failSave = false;
    expect((await runCollect(null, w.store, w.ports)).moved).toHaveLength(2);
  });

  it('keeps a source that changed after it was copied', async () => {
    const { sources, plan } = await fixture(1); const w = world(sources);
    const original = w.ports.switchMedia;
    w.ports.switchMedia = async entry => { await original(entry); sources.get('/footage/clip0.mov')!.lastModified = 9999; };
    const result = await runCollect(plan, w.store, w.ports);
    expect(result.copied[0]).toMatchObject({ note: 'The original changed after it was copied, so it stays.' });
    expect(sources.size).toBe(1);
  });

  it('does not overwrite a file that appeared at the target in the meantime', async () => {
    const { sources, plan } = await fixture(1); const w = world(sources);
    w.targets.set('Raw/Shoot/clip0.mov', Uint8Array.of(1, 2, 3));
    const result = await runCollect(plan, w.store, w.ports);
    expect(result.failed[0]?.note).toMatch(/Another file appeared/);
    expect(w.targets.get('Raw/Shoot/clip0.mov')).toEqual(Uint8Array.of(1, 2, 3)); expect(sources.size).toBe(1);
  });

  it('moves one shared file once for both media items that use it', async () => {
    const { sources, plan: single } = await fixture(1); const w = world(sources);
    const plan = planCollect([
      { mediaId: 'a', name: 'A', fileName: 'clip0.mov', type: 'video', folderPath: [], bytes: single.entries[0]!.bytes, identity: single.entries[0]!.identity, location: 'outside', sourceKey: '/footage/clip0.mov', sourceLabel: '/footage/clip0.mov' },
      { mediaId: 'b', name: 'B', fileName: 'clip0.mov', type: 'video', folderPath: [], bytes: single.entries[0]!.bytes, identity: single.entries[0]!.identity, location: 'outside', sourceKey: '/footage/clip0.mov', sourceLabel: '/footage/clip0.mov' },
    ], single.options);
    const result = await runCollect(plan, w.store, w.ports);
    expect(result.moved).toHaveLength(1); expect(w.state.writes).toBe(1);
    expect(w.state.saved.get('a')).toBe('Raw/clip0.mov'); expect(w.state.saved.get('b')).toBe('Raw/clip0.mov');
  });
});
