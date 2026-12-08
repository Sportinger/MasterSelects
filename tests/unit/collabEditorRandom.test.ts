import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.unmock('../../src/stores/mediaStore');
vi.unmock('../../src/services/fileSystemService');
vi.mock('../../src/stores/mediaStore/init', () => ({ triggerTimelineSave: vi.fn(), establishTimelineCompositionSaveBaseline: vi.fn() }));

import { aggregateWrites, readAggregate } from '../../src/collab/operations/aggregate';
import { deriveOperation } from '../../src/collab/operations/deriveOperation';
import { orderHere } from '../../src/collab/sequencer/orderHere';
import { projectSharedChanges } from '../../src/services/collab/editorProjection';
import { SharedProject } from '../../src/services/collab/SharedProject';
import { convertCompositions } from '../../src/services/project/projectCompositionSerialization';
import type { EntityDTO, JsonValue } from '../../src/services/project/repository/contracts';
import { entityKey } from '../../src/services/project/repository/domains/jsonBoundary';
import { encodeProjectDomains } from '../../src/services/project/repository/domains/projectDomains';
import type { RepositorySession } from '../../src/services/project/repository/RepositorySession';
import { beginEditorTransaction, cancelEditorTransaction, commitEditorTransaction, installEditorRepositorySession, isEditorCancelling, runEditorTransaction } from '../../src/services/project/repository/transaction/editorMutationRuntime';
import { navigateEditorComposition } from '../../src/services/project/repository/transaction/editorCompositionNavigation';
import { readEditorContentPublication } from '../../src/services/project/repository/transaction/editorPublication';
import { ProjectTransactionCoordinator, type CoordinatorStorage, type TransactionToken } from '../../src/services/project/repository/transaction/ProjectTransactionCoordinator';
import { withRepositoryHydration } from '../../src/services/project/repository/transaction/storeMutationBoundary';
import { useMediaStore } from '../../src/stores/mediaStore';
import type { Composition } from '../../src/stores/mediaStore/types';
import { useTimelineStore } from '../../src/stores/timeline';
import { createSerializableTimelineState } from '../../src/stores/timeline/serialization/serializableTimelineState';
import type { TimelineClip } from '../../src/types/timeline';
import { seededRandom } from '../helpers/collab/simulatedNetwork';
import { createMockClip, createMockTrack } from '../helpers/mockData';

const initialTimeline = useTimelineStore.getState(), initialMedia = useMediaStore.getState();
const timeline = () => useTimelineStore.getState(), media = () => useMediaStore.getState();
const solid = (id: string, startTime: number, trackId: string) => createMockClip({ id, trackId, file: undefined, name: id, startTime, duration: 2, outPoint: 2, source: { type: 'solid', naturalDuration: 2 } as TimelineClip['source'], solidColor: '#ff0000' });
const composition = (id: string, timelineData: Composition['timelineData']): Composition => ({ id, name: id, type: 'composition', parentId: null, createdAt: 0, width: 1920, height: 1080, frameRate: 25, duration: 600, backgroundColor: '#000', timelineData });
const COMPS = ['main', 'other'], listKey = (comp: string) => entityKey('membership', comp, 'clips'), clipKey = (comp: string, id: string) => entityKey('clip', comp, id);
let cleanup: (() => void) | undefined, shared: SharedProject, coordinator: ProjectTransactionCoordinator, busy = false, rejected = 0;

beforeEach(() => {
  busy = false;
  const state = (comp: string) => ({ ...initialTimeline, clips: [solid(`${comp}-a`, 0, `${comp}-v`)], tracks: [createMockTrack({ id: `${comp}-v`, type: 'video' })], clipKeyframes: new Map(), duration: 600, durationLocked: true });
  withRepositoryHydration(() => useTimelineStore.setState(state('main')));
  const compositions = COMPS.map(comp => composition(comp, createSerializableTimelineState(state(comp))));
  withRepositoryHydration(() => useMediaStore.setState({ compositions, activeCompositionId: 'main', openCompositionIds: COMPS }));
  const encoded = encodeProjectDomains({ version: 1, name: 'Shared', createdAt: '2026-12-08', updatedAt: '2026-12-08', settings: { width: 1920, height: 1080, frameRate: 25, sampleRate: 48000 },
    media: [], folders: [], compositions: convertCompositions(compositions), activeCompositionId: 'main', openCompositionIds: COMPS, expandedFolderIds: [] });
  const storage = { publishRevision: async () => {}, publishNavigation: async () => {}, publishMetadata: async () => {}, publishJournal: async () => {}, loadProjection: async () => new Map(),
    getRevision: async () => null, getRedoChild: async () => null, flushViews: async () => {}, assertOwned: () => {} } as unknown as CoordinatorStorage;
  coordinator = new ProjectTransactionCoordinator('shared', 'editor', storage, { canActivate: () => true, activate: async () => {} });
  const seed = coordinator.begin('Initial project', 'import');
  for (const [key, entity] of encoded.entities) coordinator.write(seed, key, entity);
  coordinator.commit(seed);
  cleanup = installEditorRepositorySession({ opening: { writable: true }, coordinator, updateView: async () => 1 } as unknown as RepositorySession);
  shared = SharedProject.open(coordinator, 'me', { sequence: 0, ownOrdinal: 0, lineage: [{ term: 't', at: 0 }], devices: [] }, { outbox: [], nextOrdinal: 1 },
    { project: changes => projectSharedChanges(changes, coordinator.getEntities()), unshown: () => { throw new Error('A change could not be shown'); }, notice: notice => { if (notice.kind === 'rejected') rejected++; }, ready: () => !busy && !isEditorCancelling() && !readEditorContentPublication().blocked }, {}, 'local');
  orderHere(shared.client, [{ memberId: 'local', name: 'Me', kind: 'person', role: 'manage' }], 'local').connect();
});
afterEach(() => { shared.close(); cleanup?.(); cleanup = undefined; withRepositoryHydration(() => { useTimelineStore.setState(initialTimeline); useMediaStore.setState(initialMedia); }); });

/** Another tab changes the shared state through this one. */
function elsewhere(comp: string, change: (clips: string[]) => Record<string, JsonValue | null>): void {
  const state = shared.client.replica.entities, after = new Map<string, EntityDTO>(state), writes = [];
  const names = (readAggregate(state, listKey(comp))!.value as unknown as { $repositoryEntity: string }[]).map(item => item.$repositoryEntity);
  for (const [key, value] of Object.entries(change(names))) writes.push(...aggregateWrites(state, key, value === null ? null : { type: readAggregate(state, key)?.type ?? 'clip-aggregate', value, blobs: [], references: [] }));
  for (const { entityKey: key, after: value } of writes) if (value) after.set(key, value); else after.delete(key);
  const derived = deriveOperation(writes, after, { label: 'Elsewhere', source: 'user', createdAt: 0 });
  if (derived) shared.client.pass(crypto.randomUUID(), derived.body, 'edit', edited => shared.showEdited(edited));
}
const refs = (keys: string[]) => keys.map($repositoryEntity => ({ $repositoryEntity })) as unknown as JsonValue;
const stored = (comp: string) => (readAggregate(shared.client.replica.entities, listKey(comp))!.value as unknown as { $repositoryEntity: string }[]).map(item => { const value = readAggregate(shared.client.replica.entities, item.$repositoryEntity)?.value as { id: string; startTime: number } | undefined; return value ? `${value.id}@${value.startTime}` : `MISSING ${item.$repositoryEntity}`; }).toSorted();
const visible = (comp: string) => (media().activeCompositionId === comp ? timeline().clips : media().compositions.find(item => item.id === comp)!.timelineData!.clips).map(clip => `${clip.id}@${clip.startTime}`).toSorted();

describe('an editor that others edit at the same time', () => {
  it.each(Array.from({ length: Number(process.env.SEEDS ?? 40) }, (_, seed) => seed + 1))('shows and keeps exactly the shared project (seed %i)', async seed => {
    const random = seededRandom(seed), pick = <T>(list: readonly T[]): T => list[Math.floor(random() * list.length)]!, trail: string[] = [], undoing = seed % 2 === 0;
    const expected = new Map(COMPS.map(comp => [comp, new Set([`${comp}-a`])]));
    let open: { token: TransactionToken; comp: string; added: string[]; removed: string[] } | null = null, switching: Promise<void> | null = null, next = 0, start = 5;
    const settle = async (): Promise<void> => {
      await switching?.catch(() => {}); switching = null; busy = false; coordinator.releaseShared();
      if (open) return;
      for (const comp of COMPS) {
        const where = `${comp} after ${trail.slice(-40).join(', ')}`;
        // What an undo finds depends on what others did since: then only equality counts.
        if (!undoing) expect(stored(comp).map(item => item.split('@')[0]), `stored in ${where}`).toEqual([...expected.get(comp)!].toSorted());
        expect(visible(comp), `shown in ${where}; only shown: ${visible(comp).filter(item => !stored(comp).includes(item)).join()}; only stored: ${stored(comp).filter(item => !visible(comp).includes(item)).join()}`).toEqual(stored(comp));
        expect([...coordinator.getEntities().keys()].filter(key => key.startsWith('clip/')).toSorted(), `entities in ${where}`).toEqual([...shared.client.replica.entities.keys()].filter(key => key.startsWith('clip/')).toSorted());
      }
    };
    for (let step = 0; step < 120; step++) {
      const action = pick(['add', 'add', 'remove', 'move', 'other add', 'other add', 'other remove', 'other move', 'switch', 'busy', 'free', 'open', 'close', 'cancel', 'wait', 'settle', ...(undoing ? ['undo', 'redo'] : [])]);
      const comp = media().activeCompositionId!, id = `c${String(next++).padStart(3, '0')}`, time = start += 5, foreign = pick(COMPS);
      trail.push(`${action} ${id} in ${action.startsWith('other') ? foreign : comp}`);
      const before = rejected;
      // A real conflict (no room left where the clip should go) is refused and shown to its author.
      const own = (change: () => void): boolean => { try { if (open) runEditorTransaction(open.token, change); else change(); return rejected === before; } catch (error) { if (!/being activated|belongs to another/.test(String(error))) throw new Error(`${String(error)} at ${trail.slice(-40).join(', ')}`, { cause: error }); trail.push('refused'); return false; } };
      if (action === 'add') { if (own(() => useTimelineStore.setState({ clips: [...timeline().clips, solid(id, time, `${comp}-v`)] }))) if (open) open.added.push(`${comp}/${id}`); else expected.get(comp)!.add(id); }
      else if (action === 'remove' && timeline().clips.length) { const gone = pick(timeline().clips).id; if (own(() => useTimelineStore.setState({ clips: timeline().clips.filter(clip => clip.id !== gone) }))) if (open) open.removed.push(`${comp}/${gone}`); else expected.get(comp)!.delete(gone); }
      else if (action === 'move' && timeline().clips.length) { const moved = pick(timeline().clips).id; own(() => useTimelineStore.setState({ clips: timeline().clips.map(clip => clip.id === moved ? { ...clip, startTime: time } : clip) })); }
      else if (action === 'other add') { const value = readAggregate(shared.client.replica.entities, clipKey(foreign, `${foreign}-a`))?.value ?? TEMPLATE(foreign); elsewhere(foreign, names => ({ [clipKey(foreign, id)]: { ...(value as Record<string, JsonValue>), id, name: id, startTime: time }, [listKey(foreign)]: refs([...names, clipKey(foreign, id)]) })); expected.get(foreign)!.add(id); }
      else if (action === 'other remove') elsewhere(foreign, names => { if (!names.length) return {}; const gone = pick(names); expected.get(foreign)!.delete(gone.split('/').at(-1)!); return { [gone]: null, [listKey(foreign)]: refs(names.filter(name => name !== gone)) }; });
      else if (action === 'other move') elsewhere(foreign, names => { if (!names.length) return {}; const moved = pick(names); return { [moved]: { ...(readAggregate(shared.client.replica.entities, moved)!.value as Record<string, JsonValue>), startTime: time } }; });
      else if (action === 'switch') { if (!switching && !readEditorContentPublication().blocked) switching = navigateEditorComposition(comp === 'main' ? 'other' : 'main'); }
      else if (action === 'busy') busy = true;
      else if (action === 'free') busy = false;
      else if (action === 'open') { open ??= { token: beginEditorTransaction('Long edit'), comp, added: [], removed: [] }; }
      else if (action === 'cancel' && open) { cancelEditorTransaction(open.token); open = null; }
      else if (action === 'close' && open) {
        const { token, added, removed } = open; open = null; commitEditorTransaction(token); if (rejected !== before) continue;
        for (const item of added) { const [where, name] = item.split('/') as [string, string]; expected.get(where)!.add(name); }
        for (const item of removed) { const [where, name] = item.split('/') as [string, string]; expected.get(where)!.delete(name); }
      } else if (action === 'undo' && !open) await coordinator.undo();
      else if (action === 'redo' && !open) await coordinator.redoRevision();
      else if (action === 'wait') await new Promise(resolve => setTimeout(resolve, 0));
      else if (action === 'settle') await settle();
    }
    if (open) { cancelEditorTransaction((open as { token: TransactionToken }).token); open = null; }
    await settle();
  });
});
const templates = new Map<string, JsonValue>();
/** The first clip of a composition may be gone already. */
function TEMPLATE(comp: string): JsonValue { return templates.get(comp)!; }
beforeEach(() => { for (const comp of COMPS) templates.set(comp, readAggregate(shared.client.replica.entities, clipKey(comp, `${comp}-a`))!.value); });
