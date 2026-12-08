import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

// Real stores and a real repository coordinator: transaction membership only exists there.
vi.unmock('../../src/stores/mediaStore');
vi.unmock('../../src/services/fileSystemService');
vi.mock('../../src/stores/mediaStore/init', () => ({
  triggerTimelineSave: vi.fn(), establishTimelineCompositionSaveBaseline: vi.fn(),
}));

import { createTimelineTutorialSandbox } from '../../src/components/common/tutorial/timelineTutorialSandbox';
import { openTutorialEditScope } from '../../src/components/common/tutorial/tutorialEditScope';
import { useTimelineStore } from '../../src/stores/timeline';
import { useMediaStore } from '../../src/stores/mediaStore';
import { useDockStore } from '../../src/stores/dockStore';
import { initHistoryStoreRefs, setHistoryCallbacks, startBatch, useHistoryStore } from '../../src/stores/historyStore';
import { createMockTrack } from '../helpers/mockData';
import { ProjectTransactionCoordinator, type CoordinatorStorage, type LogicalRevision } from '../../src/services/project/repository/transaction/ProjectTransactionCoordinator';
import { installEditorRepositorySession } from '../../src/services/project/repository/transaction/editorMutationRuntime';
import { runEditorBackgroundWrite } from '../../src/services/project/repository/transaction/editorTransactionBinding';
import { settleOpenEdits } from '../../src/services/project/repository/transaction/openEditSettlement';
import { encodeProjectDomains } from '../../src/services/project/repository/domains/projectDomains';
import { convertCompositions } from '../../src/services/project/projectCompositionSerialization';
import { createSerializableTimelineState } from '../../src/stores/timeline/serialization/serializableTimelineState';
import type { RepositorySession } from '../../src/services/project/repository/RepositorySession';
import type { EntityDTO } from '../../src/services/project/repository/contracts';
import type { Composition } from '../../src/stores/mediaStore/types';

const initialTimeline = useTimelineStore.getState();
const initialMedia = useMediaStore.getState();
let uninstall: (() => void) | undefined;

async function installRepository(owned = true) {
  const composition: Composition = { id: 'composition', name: 'Main', type: 'composition', parentId: null, createdAt: 0,
    width: 1920, height: 1080, frameRate: 25, duration: 30, backgroundColor: '#000',
    timelineData: createSerializableTimelineState(useTimelineStore.getState()) };
  useMediaStore.setState({ files: [], solidItems: [], compositions: [composition], activeCompositionId: composition.id });
  const encoded = encodeProjectDomains({ version: 1, name: 'Tutorial', createdAt: '2026-12-08', updatedAt: '2026-12-08',
    settings: { width: 1920, height: 1080, frameRate: 25, sampleRate: 48000 }, media: [], folders: [],
    compositions: convertCompositions([composition]), activeCompositionId: composition.id, openCompositionIds: [composition.id], expandedFolderIds: [] });
  const revisions: LogicalRevision[] = [];
  const access = { owned: true };
  const storage = {
    publishRevision: async (revision: LogicalRevision) => { revisions.push(revision); },
    publishNavigation: async () => {}, publishMetadata: async () => {}, publishJournal: async () => {},
    loadProjection: async () => new Map<string, EntityDTO>(), getRevision: async () => null,
    getRedoChild: async () => null, flushViews: async () => {},
    assertOwned: () => { if (!access.owned) throw new Error('This project is read-only in this tab'); },
  } as unknown as CoordinatorStorage;
  const coordinator = new ProjectTransactionCoordinator('tutorial', 'editor', storage, { canActivate: () => true, activate: async () => {} });
  const seed = coordinator.begin('Initial project', 'import');
  for (const [key, entity] of encoded.entities) coordinator.write(seed, key, entity);
  await coordinator.flush(coordinator.commit(seed).receipt);
  access.owned = owned;
  uninstall = installEditorRepositorySession({ opening: { writable: true }, coordinator, updateView: async () => 1 } as unknown as RepositorySession);
  return { coordinator, savedRevisions: async () => { await coordinator.flush(); return revisions.slice(1).map(revision => revision.label); } };
}

/** Runs `action` while a click on a fresh button is being dispatched, like a React handler or its effects. */
function click(action: () => void): void {
  const button = document.createElement('button'); document.body.append(button);
  let failure: unknown;
  button.addEventListener('click', () => { try { action(); } catch (error) { failure = error; } });
  button.dispatchEvent(new MouseEvent('click', { bubbles: true })); button.remove();
  if (failure) throw failure;
}
const clipIds = () => useTimelineStore.getState().clips.map(clip => clip.id);
const solidIds = () => useMediaStore.getState().solidItems.map(item => item.id);

beforeEach(() => {
  useTimelineStore.setState({ clips: [], tracks: [createMockTrack({ id: 'video-1', name: 'V1' })], layers: [], clipKeyframes: new Map(), isExporting: false });
  initHistoryStoreRefs({ timeline: { getState: useTimelineStore.getState, setState: useTimelineStore.setState },
    media: { getState: useMediaStore.getState, setState: () => {} }, dock: { getState: useDockStore.getState, setState: () => {} } });
  setHistoryCallbacks({ flushPendingCapture: () => {}, suppressCaptures: () => {} });
  useHistoryStore.setState({ batchId: null, batchLabel: null, isApplying: false });
});
afterEach(() => {
  settleOpenEdits(); uninstall?.(); uninstall = undefined;
  useTimelineStore.setState(initialTimeline); useMediaStore.setState(initialMedia);
});

// Production 3.4.3/3.4.4: "Entity clip/... belongs to another transaction", then every "New project" failed with
// "Editor transaction remains open during session cleanup".
describe('tutorial edits with an open project', () => {
  it('keeps one scope across the clicks of the tour and leaves nothing open, saved or on the timeline', async () => {
    const { coordinator, savedRevisions } = await installRepository();
    let sandbox!: NonNullable<ReturnType<typeof createTimelineTutorialSandbox>>;
    let step!: NonNullable<ReturnType<typeof openTutorialEditScope>>;
    click(() => { sandbox = createTimelineTutorialSandbox()!; step = openTutorialEditScope('Step 1')!; });
    sandbox.ensureClip();
    click(() => { step.discard(); step = openTutorialEditScope('Step 2')!; sandbox.moveClipTo(4); });
    sandbox.trimClipToDuration(2);
    expect(sandbox.getClipBounds()).toMatchObject({ startTime: 4, duration: 2 });
    click(() => { sandbox.cleanup(); step.discard(); });
    expect(clipIds()).toEqual([]); expect(solidIds()).toEqual([]);
    expect(coordinator.getEntities().size).toBeGreaterThan(0);
    await expect(coordinator.handoff(async () => {})).resolves.toBeUndefined();
    expect(await savedRevisions()).toEqual([]);
    // The next tour starts clean; this threw inside the React effect before.
    click(() => { createTimelineTutorialSandbox()!.cleanup(); });
  });

  it('a project switch removes the demo content, and later demo steps write nothing', async () => {
    const { coordinator, savedRevisions } = await installRepository();
    const sandbox = createTimelineTutorialSandbox()!;
    sandbox.ensureClip();
    settleOpenEdits();
    expect(clipIds()).toEqual([]); expect(sandbox.isDisposed()).toBe(true);
    expect(sandbox.ensureClip()).toBeNull(); sandbox.moveClipTo(9);
    await expect(coordinator.handoff(async () => {})).resolves.toBeUndefined();
    sandbox.cleanup();
    expect(await savedRevisions()).toEqual([]);
  });

  it('a background result that arrives during the tour stays', async () => {
    const { savedRevisions } = await installRepository();
    const sandbox = createTimelineTutorialSandbox()!;
    sandbox.ensureClip();
    runEditorBackgroundWrite('Background job', () => useTimelineStore.getState().renameTrack('video-1', 'Analysed'));
    sandbox.cleanup();
    expect(useTimelineStore.getState().tracks.map(track => track.name)).toEqual(['Analysed']);
    expect(await savedRevisions()).toHaveLength(1);
  });

  it('a read-only project gets the tour without its demo clip instead of a crash', async () => {
    await installRepository(false);
    expect(createTimelineTutorialSandbox()).toBeNull();
  });

  it('a project switch saves a drag that is still open', async () => {
    const { coordinator, savedRevisions } = await installRepository();
    click(() => { startBatch('Rename track'); useTimelineStore.getState().renameTrack('video-1', 'Dragged'); });
    settleOpenEdits();
    await expect(coordinator.handoff(async () => {})).resolves.toBeUndefined();
    expect(await savedRevisions()).toEqual(['Rename track']);
  });
});
