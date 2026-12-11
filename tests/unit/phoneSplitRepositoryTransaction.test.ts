import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

// Real stores and a real repository coordinator. A split from a tap runs inside an input dispatch: its startBatch opens
// the input gesture only after applyTimelineEditOperation's own action scope began. Writes of the actions nested in it
// joined the gesture, but the operation's own direct write (re-attaching the transition composition of the new pair)
// opened a second transaction over a clip the gesture already held: "Entity clip/… belongs to another transaction"
// (live test 3.9.0, /m Split on a clip with a transition, effects and keyframes; the desktop split runs the same
// operation). The gesture still committed the split, so the timeline and the saved project stayed equal.
vi.unmock('../../src/stores/mediaStore');
vi.unmock('../../src/services/fileSystemService');
vi.mock('../../src/stores/mediaStore/init', () => ({
  triggerTimelineSave: vi.fn(), establishTimelineCompositionSaveBaseline: vi.fn(),
}));

import { executeAITool } from '../../src/services/aiTools';
import { splitSelectedAtPlayhead } from '../../src/components/mobileSkin/actions/phoneCutActions';
import { runEditorAction } from '../../src/services/project/repository/transaction/editorMutationRuntime';
import { splitSelectedAtPlayhead } from '../../src/components/mobileSkin/actions/phoneCutActions';
import { useTimelineStore } from '../../src/stores/timeline';
import { useMediaStore } from '../../src/stores/mediaStore';
import { useDockStore } from '../../src/stores/dockStore';
import { endBatch, initHistoryStoreRefs, setHistoryCallbacks, startBatch, useHistoryStore } from '../../src/stores/historyStore';
import { createMockTrack } from '../helpers/mockData';
import { ProjectTransactionCoordinator, type CoordinatorStorage, type LogicalRevision } from '../../src/services/project/repository/transaction/ProjectTransactionCoordinator';
import { installEditorRepositorySession } from '../../src/services/project/repository/transaction/editorMutationRuntime';
import { encodeProjectDomains } from '../../src/services/project/repository/domains/projectDomains';
import { convertCompositions } from '../../src/services/project/projectCompositionSerialization';
import { createSerializableTimelineState } from '../../src/stores/timeline/serialization/serializableTimelineState';
import type { RepositorySession } from '../../src/services/project/repository/RepositorySession';
import type { EntityDTO } from '../../src/services/project/repository/contracts';
import type { Composition } from '../../src/stores/mediaStore/types';

const initialTimeline = useTimelineStore.getState();
const initialMedia = useMediaStore.getState();
let repositoryCleanup: (() => void) | undefined;

async function installRepository() {
  const owner: Composition = { id: 'composition', name: 'Phone split', type: 'composition', parentId: null, createdAt: 0,
    width: 1920, height: 1080, frameRate: 25, duration: 5, backgroundColor: '#000',
    timelineData: createSerializableTimelineState(useTimelineStore.getState()) };
  useMediaStore.setState({ files: [], compositions: [owner], activeCompositionId: owner.id });
  const encoded = encodeProjectDomains({ version: 1, name: 'Phone split', createdAt: '2026-10-04', updatedAt: '2026-10-04',
    settings: { width: 1920, height: 1080, frameRate: 25, sampleRate: 48000 }, media: [], folders: [],
    compositions: convertCompositions([owner]), activeCompositionId: owner.id, openCompositionIds: [owner.id], expandedFolderIds: [] });
  const revisions: LogicalRevision[] = [];
  const projections = new Map<string, ReadonlyMap<string, EntityDTO>>();
  const storage = {
    publishRevision: async (revision: LogicalRevision) => {
      const entities = new Map(revision.parentRevisionId ? projections.get(revision.parentRevisionId) : []);
      for (const change of revision.changes) {
        if (change.after) entities.set(change.entityKey, change.after); else entities.delete(change.entityKey);
      }
      revisions.push(revision); projections.set(revision.revisionId, entities);
    },
    publishNavigation: async () => {}, publishMetadata: async () => {}, publishJournal: async () => {},
    loadProjection: async (id: string) => projections.get(id) ?? new Map(), getRevision: async () => null,
    getRedoChild: async () => null, flushViews: async () => {}, assertOwned: () => {},
  } as unknown as CoordinatorStorage;
  const coordinator = new ProjectTransactionCoordinator('phone-split', 'editor', storage, { canActivate: () => true, activate: async () => {} });
  const seed = coordinator.begin('Initial project', 'import');
  for (const [key, entity] of encoded.entities) coordinator.write(seed, key, entity);
  await coordinator.flush(coordinator.commit(seed).receipt);
  const session = { opening: { writable: true }, coordinator, updateView: async () => 1 } as unknown as RepositorySession;
  repositoryCleanup = installEditorRepositorySession(session);
  return { coordinator, revisionsAfterSeed: () => revisions.slice(1) };
}

beforeEach(() => {
  useTimelineStore.setState({ clips: [], tracks: [createMockTrack({ id: 'video-1' })], layers: [], clipKeyframes: new Map(), isExporting: false });
  initHistoryStoreRefs({ timeline: { getState: useTimelineStore.getState, setState: useTimelineStore.setState },
    media: { getState: useMediaStore.getState, setState: () => {} }, dock: { getState: useDockStore.getState, setState: () => {} } });
  setHistoryCallbacks({ flushPendingCapture: () => {}, suppressCaptures: () => {} });
  useHistoryStore.setState({ batchId: null, batchLabel: null, isApplying: false });
  useHistoryStore.getState().clearHistory();
});
afterEach(() => {
  repositoryCleanup?.(); repositoryCleanup = undefined;
  useHistoryStore.getState().clearHistory(); useTimelineStore.setState(initialTimeline); useMediaStore.setState(initialMedia);
});

const tool = (name: string, args: Record<string, unknown>) => executeAITool(name, args, 'devBridge', { guidedReplay: false });

/** Runs `action` the way a tap does: inside a click dispatch, which the editor's input gesture tracking sees. */
function tap<T>(action: () => T): T {
  const button = document.createElement('button');
  let result: T | undefined, failure: unknown;
  button.addEventListener('click', () => { try { result = action(); } catch (error) { failure = error; } });
  document.body.appendChild(button);
  try { button.dispatchEvent(new MouseEvent('click', { bubbles: true })); } finally { button.remove(); }
  if (failure) throw failure;
  return result as T;
}

async function settle(coordinator: ProjectTransactionCoordinator) {
  for (let index = 0; index < 5; index += 1) await new Promise(resolve => setTimeout(resolve, 0));
  await coordinator.flush();
}

function savedClips(coordinator: ProjectTransactionCoordinator): Map<string, Record<string, unknown>> {
  return new Map([...coordinator.getEntities()].filter(([key]) => key.startsWith('clip/composition/'))
    .map(([key, entity]) => [key.split('/')[2], entity.value as Record<string, unknown>]));
}

describe('an action whose startBatch opens the tap gesture', () => {
  it('writes its own later changes into that gesture: one revision, no second transaction over its clips', async () => {
    const { coordinator, revisionsAfterSeed } = await installRepository();
    const created = await tool('createClip', { type: 'light', startTime: 0, duration: 4, name: 'Key' });
    const clipId = (created.data as { clipId: string }).clipId;
    await settle(coordinator);
    const before = revisionsAfterSeed().length;
    tap(() => runEditorAction('timeline', 'Split-like action', () => {
      const batch = startBatch('Split clip');
      try {
        useTimelineStore.getState().splitClip(clipId, 2); // a nested structural action: writes into the gesture
        useTimelineStore.setState(state => ({ clips: state.clips.map(clip => ({ ...clip, name: 'Own' })) }));
      } finally { if (batch.opened) endBatch(); }
    }));
    await settle(coordinator);
    const clips = useTimelineStore.getState().clips;
    expect(clips.map(clip => clip.name)).toEqual(['Own', 'Own']);
    expect([...savedClips(coordinator).values()].map(clip => clip.name)).toEqual(['Own', 'Own']);
    expect(revisionsAfterSeed().length - before).toBe(1);
  });
});

describe('splitting a clip with a transition, effects and keyframes in a project repository', () => {
  for (const [name, split] of [
    ['phone Split', () => splitSelectedAtPlayhead()],
    ['desktop split at playhead', () => { useTimelineStore.getState().splitClipAtPlayhead(); return { ok: true }; }],
  ] as const) {
    it(`${name} from a tap saves what the timeline shows, as one revision`, async () => {
      const { coordinator, revisionsAfterSeed } = await installRepository();
      // The transition maintenance reads the media store through this global, as the app registers it.
      (globalThis as { __mediaStoreModule?: unknown }).__mediaStoreModule = { useMediaStore };
      const first = await tool('createClip', { type: 'light', startTime: 0, duration: 6, name: 'A' });
      const second = await tool('createClip', { type: 'light', startTime: 6, duration: 6, name: 'B' });
      const a = (first.data as { clipId: string }).clipId, b = (second.data as { clipId: string }).clipId;
      expect(await tool('setKeyframes', { clipId: a, property: 'opacity', keyframes: [[1, 0.5], [2, 1]] })).toMatchObject({ success: true });
      useTimelineStore.getState().addClipEffect(a, 'gaussian-blur');
      useTimelineStore.getState().addClipEffect(a, 'contrast');
      useTimelineStore.getState().applyTransition(a, b, 'crossfade', 1);
      await settle(coordinator);
      const before = revisionsAfterSeed().length;
      useTimelineStore.getState().selectClip(a);
      useTimelineStore.setState({ playheadPosition: 3 });
      expect(tap(split)).toEqual({ ok: true });
      await settle(coordinator);
      const clips = useTimelineStore.getState().clips;
      expect(clips).toHaveLength(3);
      const saved = savedClips(coordinator);
      expect([...saved.keys()].toSorted()).toEqual(clips.map(clip => clip.id).toSorted());
      const outgoing = clips.find(clip => clip.startTime === 3)!;
      expect(outgoing.transitionOut?.linkedClipId).toBe(b);
      expect(saved.get(outgoing.id)?.transitionOut).toMatchObject({ linkedClipId: b, compositionId: outgoing.transitionOut?.compositionId });
      expect(revisionsAfterSeed().length - before).toBe(1);
    });
  }
});
