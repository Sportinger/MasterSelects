import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

// Real stores and a real repository coordinator: a write after an await outside the tool's transaction is
// refused only there ("belongs to another transaction"), never with the mocked stores of the other tests.
vi.unmock('../../src/stores/mediaStore');
vi.unmock('../../src/services/fileSystemService');
vi.mock('../../src/stores/mediaStore/init', () => ({
  triggerTimelineSave: vi.fn(), establishTimelineCompositionSaveBaseline: vi.fn(),
}));

import { executeAITool } from '../../src/services/aiTools';
import { useTimelineStore } from '../../src/stores/timeline';
import { useMediaStore } from '../../src/stores/mediaStore';
import { useDockStore } from '../../src/stores/dockStore';
import { initHistoryStoreRefs, setHistoryCallbacks, useHistoryStore } from '../../src/stores/historyStore';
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
  const owner: Composition = { id: 'composition', name: 'Test composition', type: 'composition', parentId: null, createdAt: 0,
    width: 1920, height: 1080, frameRate: 25, duration: 5, backgroundColor: '#000',
    timelineData: createSerializableTimelineState(useTimelineStore.getState()) };
  useMediaStore.setState({ files: [], compositions: [owner], activeCompositionId: owner.id });
  const encoded = encodeProjectDomains({ version: 1, name: 'Create clip tool', createdAt: '2026-10-04', updatedAt: '2026-10-04',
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
  const coordinator = new ProjectTransactionCoordinator('create-clip-tool', 'editor', storage, { canActivate: () => true, activate: async () => {} });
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

describe('createClip inside a project repository', () => {
  it('writes name and properties after the creator\'s await in the tool\'s own transaction: one revision', async () => {
    const { coordinator, revisionsAfterSeed } = await installRepository();
    const result = await executeAITool('createClip', {
      type: 'light', startTime: 0, duration: 2, name: 'Key', properties: { 'light.intensity': 3, 'light.color': '#ffcc88' },
    }, 'devBridge', { guidedReplay: false });
    expect(result, JSON.stringify(result)).toMatchObject({ success: true });
    const clip = useTimelineStore.getState().clips.find(candidate => candidate.id === (result.data as { clipId: string }).clipId);
    expect(clip?.name).toBe('Key');
    expect(clip?.source?.lightSettings).toMatchObject({ intensity: 3, color: '#ffcc88' });
    await coordinator.flush();
    expect(revisionsAfterSeed()).toHaveLength(1);
  });

  it('rolls the new clip back when a property is refused: no clip, no revision', async () => {
    const { coordinator, revisionsAfterSeed } = await installRepository();
    const result = await executeAITool('createClip', {
      type: 'model', meshType: 'cube', startTime: 0, duration: 2, properties: { 'rotation.y': 30, 'material.nope': 1 },
    }, 'devBridge', { guidedReplay: false });
    expect(result.success).toBe(false);
    expect(result.error).toContain('material.nope');
    expect(useTimelineStore.getState().clips).toHaveLength(0);
    await coordinator.flush();
    expect(revisionsAfterSeed()).toHaveLength(0);
  });

  it('setKeyframes replaces an animation as one revision', async () => {
    const { coordinator, revisionsAfterSeed } = await installRepository();
    const created = await executeAITool('createClip', { type: 'light', startTime: 0, duration: 4 }, 'devBridge', { guidedReplay: false });
    const clipId = (created.data as { clipId: string }).clipId;
    for (const keyframes of [[[0, 0], [2, 5]], [[0, 1], [1, 2], [3, 4]]]) {
      const result = await executeAITool('setKeyframes', { clipId, property: 'light.intensity', keyframes }, 'devBridge', { guidedReplay: false });
      expect(result, JSON.stringify(result)).toMatchObject({ success: true });
    }
    expect((useTimelineStore.getState().clipKeyframes.get(clipId) ?? []).map(key => key.value)).toEqual([1, 2, 4]);
    await coordinator.flush();
    expect(revisionsAfterSeed()).toHaveLength(3);
  });
});
