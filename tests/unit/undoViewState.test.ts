import { afterEach, describe, expect, it, vi } from 'vitest';

// View state never belongs to Undo (decision 2026-12-09): track height, zoom, scroll, the dock layout, open media
// folders, the FlashBoard prompt draft and the export panel stay where the user put them while Undo and Redo take
// back the edit. Checked in both history paths: a repository session (revisions over entities) and a session
// without a repository (legacy snapshots). A pure view change is no undo step in either.
vi.unmock('../../src/stores/mediaStore');
vi.unmock('../../src/services/fileSystemService');
vi.mock('../../src/stores/mediaStore/init', () => ({ triggerTimelineSave: vi.fn(), establishTimelineCompositionSaveBaseline: vi.fn() }));
vi.mock('../../src/services/project/repository/artifacts/queueSourceIdentity', () => ({ queueSourceIdentity: vi.fn(() => new Promise(() => {})) }));

import { useTimelineStore, DEFAULT_TRANSFORM } from '../../src/stores/timeline';
import { useMediaStore } from '../../src/stores/mediaStore';
import { create } from 'zustand';
import { useHistoryStore, initHistoryStoreRefs, setHistoryCallbacks } from '../../src/stores/historyStore';
import { HISTORY_VIEW_FIELDS } from '../../src/stores/historyStore/historyViewState';
import { createHistorySnapshot } from '../../src/stores/historyStore/snapshotCapture';
import { TRACK_VIEW_FIELDS, tracksMatchIgnoringView } from '../../src/services/project/repository/domains/trackViewFields';
import { ProjectExportStoreDataFields, ProjectFileFields, ProjectFlashBoardStateFields } from '../../src/services/project/repository/domains/fieldClassifications';
import { ProjectTransactionCoordinator, type CoordinatorStorage, type LogicalRevision } from '../../src/services/project/repository/transaction/ProjectTransactionCoordinator';
import { installEditorRepositorySession } from '../../src/services/project/repository/transaction/editorMutationRuntime';
import { createEditorRepositoryActivation } from '../../src/services/project/repository/transaction/editorProjectionActivation';
import { navigateEditorHistory } from '../../src/services/project/repository/transaction/editorHistory';
import { withRepositoryHydration } from '../../src/services/project/repository/transaction/storeMutationBoundary';
import { encodeProjectDomains } from '../../src/services/project/repository/domains/projectDomains';
import { convertMediaFiles } from '../../src/services/project/projectMediaSerialization';
import { convertCompositions } from '../../src/services/project/projectCompositionSerialization';
import { createSerializableTimelineState } from '../../src/stores/timeline/serialization/serializableTimelineState';
import type { RepositorySession } from '../../src/services/project/repository/RepositorySession';
import type { EntityDTO } from '../../src/services/project/repository/contracts';
import type { Composition, MediaFile } from '../../src/stores/mediaStore/types';
import type { TimelineClip, TimelineTrack } from '../../src/types/timeline';

const initialTimeline = useTimelineStore.getState(), initialMedia = useMediaStore.getState();
let cleanup: (() => void) | undefined;
afterEach(() => { cleanup?.(); cleanup = undefined; useTimelineStore.setState(initialTimeline); useMediaStore.setState(initialMedia); useHistoryStore.getState().clearHistory?.(); });

const media = { id: 'm1', name: 'm1.mp4', type: 'video', parentId: null, createdAt: 0, file: new File(['x'], 'm1.mp4', { type: 'video/mp4' }), url: 'blob:m1',
  duration: 20, width: 64, height: 64, fps: 25, fileSize: 1, hasAudio: false } as unknown as MediaFile;
const tracks = [{ id: 'v1', name: 'Video 1', type: 'video', height: 60, muted: false, visible: true, solo: false }] as TimelineTrack[];
const clip = { id: 'v', trackId: 'v1', name: 'm1.mp4', mediaFileId: 'm1', startTime: 0, duration: 5, inPoint: 0, outPoint: 5,
  source: { type: 'video', mediaFileId: 'm1', naturalDuration: 20 }, transform: structuredClone(DEFAULT_TRANSFORM), effects: [] } as unknown as TimelineClip;

function seedStores(): Composition {
  withRepositoryHydration(() => useTimelineStore.setState({ tracks, clips: [clip], clipKeyframes: new Map(), selectedClipIds: new Set(), zoom: 50, scrollX: 0 }));
  const owner: Composition = { id: 'comp', name: 'C', type: 'composition', parentId: null, createdAt: 0, width: 1920, height: 1080, frameRate: 25, duration: 30,
    backgroundColor: '#000', timelineData: createSerializableTimelineState(useTimelineStore.getState()) };
  withRepositoryHydration(() => useMediaStore.setState({ files: [media], compositions: [owner], activeCompositionId: owner.id }));
  return owner;
}

async function openRepositoryProject() {
  const owner = seedStores();
  const encoded = encodeProjectDomains({ version: 1, name: 'View', createdAt: '2026-12-09', updatedAt: '2026-12-09',
    settings: { width: 1920, height: 1080, frameRate: 25, sampleRate: 48000 }, media: convertMediaFiles([media]), folders: [],
    compositions: convertCompositions([owner]), activeCompositionId: owner.id, openCompositionIds: [owner.id], expandedFolderIds: [] });
  const revisions: LogicalRevision[] = [], projections = new Map<string, ReadonlyMap<string, EntityDTO>>();
  const storage = {
    publishRevision: async (revision: LogicalRevision) => {
      const entities = new Map(revision.parentRevisionId ? projections.get(revision.parentRevisionId) : []);
      for (const change of revision.changes) { if (change.after) entities.set(change.entityKey, change.after); else entities.delete(change.entityKey); }
      revisions.push(revision); projections.set(revision.revisionId, entities);
    },
    publishNavigation: async () => {}, publishMetadata: async () => {}, publishJournal: async () => {},
    loadProjection: async (id: string) => projections.get(id) ?? new Map(),
    getRevision: async (id: string) => revisions.find(revision => revision.revisionId === id) ?? null,
    getRedoChild: async (id: string) => revisions.filter(revision => revision.parentRevisionId === id).at(-1)?.revisionId ?? null,
    flushViews: async () => {}, assertOwned: () => {},
  } as unknown as CoordinatorStorage;
  const coordinator = new ProjectTransactionCoordinator('view', 'editor', storage, createEditorRepositoryActivation());
  const seed = coordinator.begin('Initial', 'import');
  for (const [key, entity] of encoded.entities) coordinator.write(seed, key, entity);
  await coordinator.flush(coordinator.commit(seed).receipt);
  const session = { opening: { writable: true }, coordinator, updateView: async () => 1, readView: async () => null,
    client: { readJournal: async () => null, readView: async () => null } } as unknown as RepositorySession;
  cleanup = installEditorRepositorySession(session, {});
  return { userRevisions: async () => { await coordinator.flush(); return revisions.filter(revision => revision.source !== 'background').length; } };
}

const T = () => useTimelineStore.getState();
const view = () => ({ height: T().tracks[0]!.height, zoom: T().zoom, scrollX: T().scrollX });
const effects = () => T().clips.find(item => item.id === 'v')!.effects.length;
const changeView = () => { T().setTrackHeight('v1', 120); T().setZoom(77); T().setScrollX(33); };
const tick = () => new Promise(resolve => setTimeout(resolve, 0));

describe('view state stays out of Undo', () => {
  it('in a repository session: Undo and Redo take back the edit and leave height, zoom and scroll; a view change is no revision', async () => {
    const project = await openRepositoryProject();
    const before = await project.userRevisions();
    changeView();
    await tick();
    expect(await project.userRevisions(), 'a pure view change').toBe(before);
    T().addClipEffect('v', 'blur');
    await tick();
    expect(effects()).toBe(1);
    await navigateEditorHistory('undo');
    expect({ effects: effects(), ...view() }).toEqual({ effects: 0, height: 120, zoom: 77, scrollX: 33 });
    T().setTrackHeight('v1', 90);
    await navigateEditorHistory('redo');
    expect({ effects: effects(), ...view() }).toEqual({ effects: 1, height: 90, zoom: 77, scrollX: 33 });
  });

  it('without a repository: Undo and Redo take back the edit and leave every view field where the user put it', () => {
    seedStores();
    // Small stand-ins for the dock, FlashBoard and export stores: only the fields a snapshot carries.
    const dock = create(() => ({ layout: { root: 'A' } as unknown }));
    const flashboard = create(() => ({ activeGenerationRecords: [], selectedActiveGenerationRecordIds: [], composer: { prompt: '' } as unknown }));
    const exports = create(() => ({ settings: { width: 1 }, presets: [], selectedPresetId: 'p1',
      batch: { enabled: false, useSharedSettings: true, selectedJobId: 'j1', jobs: [{ id: 'j1' }, { id: 'j2' }] } }));
    setHistoryCallbacks({ flushPendingCapture: () => undefined, suppressCaptures: () => undefined });
    initHistoryStoreRefs({ timeline: useTimelineStore, media: useMediaStore, dock, flashboard, export: exports } as never);
    useHistoryStore.getState().captureSnapshot('initial');
    // View: height, zoom, scroll, layout, open folder, prompt draft, export preset and batch job.
    changeView();
    dock.setState({ layout: { root: 'B' } });
    withRepositoryHydration(() => useMediaStore.setState({ expandedFolderIds: ['f1'] }));
    flashboard.setState({ composer: { prompt: 'Ein Wal im Nebel' } });
    exports.setState(state => ({ selectedPresetId: 'p2', batch: { ...state.batch, selectedJobId: 'j2' } }));
    // The edit: an export setting, then an effect, which records the step itself.
    exports.setState({ settings: { width: 2 } });
    T().addClipEffect('v', 'blur');
    expect(Object.keys(useHistoryStore.getState().nodes)).toHaveLength(2);
    const viewNow = () => ({ ...view(), layout: dock.getState().layout, folders: useMediaStore.getState().expandedFolderIds,
      composer: flashboard.getState().composer, preset: exports.getState().selectedPresetId, job: exports.getState().batch.selectedJobId });
    T().setTrackHeight('v1', 140); T().setZoom(80);
    const expected = viewNow();
    useHistoryStore.getState().undo();
    expect({ effects: effects(), settings: exports.getState().settings, ...viewNow() }).toEqual({ effects: 0, settings: { width: 1 }, ...expected });
    T().setScrollX(12);
    useHistoryStore.getState().redo();
    expect({ effects: effects(), settings: exports.getState().settings, ...viewNow() }).toEqual({ effects: 1, settings: { width: 2 }, ...expected, scrollX: 12 });
  });

  it('a track change that only touches view fields is no history step; any other track change is one', () => {
    expect(TRACK_VIEW_FIELDS).toEqual(['height']);
    const before = [{ id: 'v1', name: 'Video 1', height: 60, muted: false }];
    expect(tracksMatchIgnoringView([{ ...before[0]!, height: 120 }], before)).toBe(true);
    expect(tracksMatchIgnoringView([{ ...before[0]!, muted: true }], before)).toBe(false);
    expect(tracksMatchIgnoringView([...before, { id: 'v2', name: 'Video 2', height: 60, muted: false }], before)).toBe(false);
  });
});

// The rule lives in the repository's classification: a snapshot field it stores per device ('workspace') never comes
// back through Undo. A new workspace field of these stores fails here until it is bound in historyViewState.ts.
describe('view fields follow the repository classification', () => {
  it('binds only workspace fields', () => {
    for (const [path, field] of Object.entries(HISTORY_VIEW_FIELDS)) expect(field.class, path).toBe('workspace');
  });

  it('leaves no workspace field of a captured store unbound', () => {
    const snapshot = createHistorySnapshot('check', {
      getTimelineState: useTimelineStore.getState, getMediaState: useMediaStore.getState,
      getDockState: () => ({ layout: null }),
    } as never); // export and FlashBoard fall back to their defaults
    const workspace = (fields: Record<string, { class: string }>) => Object.keys(fields).filter(name => fields[name]!.class === 'workspace');
    const captured = [
      ...workspace(ProjectFileFields).filter(name => name in (snapshot.media as object)).map(name => `media.${name}`),
      ...workspace(ProjectFlashBoardStateFields).filter(name => name in (snapshot.flashboard ?? {})).map(name => `flashboard.${name}`),
      ...workspace(ProjectExportStoreDataFields).filter(name => name in (snapshot.export ?? {})).map(name => `export.${name}`),
    ];
    expect(captured.filter(path => !(path in HISTORY_VIEW_FIELDS))).toEqual([]);
  });
});
