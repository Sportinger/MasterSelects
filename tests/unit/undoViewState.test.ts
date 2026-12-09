import { afterEach, describe, expect, it, vi } from 'vitest';

// View state never belongs to Undo (decision 2026-12-09): track height, zoom, scroll, the dock layout, open media
// folders, the FlashBoard prompt draft and the export panel stay where the user put them while Undo and Redo take
// back the edit. Checked in both history paths: a repository session (revisions over entities) and a session
// without a repository (legacy snapshots). A pure view change is no undo step in either.
vi.unmock('../../src/stores/mediaStore');
vi.unmock('../../src/services/fileSystemService');
vi.mock('../../src/stores/mediaStore/init', () => ({ triggerTimelineSave: vi.fn(), establishTimelineCompositionSaveBaseline: vi.fn() }));
vi.mock('../../src/services/project/repository/artifacts/queueSourceIdentity', () => ({ queueSourceIdentity: vi.fn(() => new Promise(() => {})) }));

import { useTimelineStore } from '../../src/stores/timeline';
import { openRepositoryProject as openProject, seedStores } from '../helpers/repositoryUndoProject';
import { useMediaStore } from '../../src/stores/mediaStore';
import { create } from 'zustand';
import { useHistoryStore, initHistoryStoreRefs, setHistoryCallbacks } from '../../src/stores/historyStore';
import { HISTORY_VIEW_FIELDS } from '../../src/stores/historyStore/historyViewState';
import { createHistorySnapshot } from '../../src/stores/historyStore/snapshotCapture';
import { TRACK_VIEW_FIELDS, tracksMatchIgnoringView } from '../../src/services/project/repository/domains/trackViewFields';
import { ProjectExportStoreDataFields, ProjectFileFields, ProjectFlashBoardStateFields } from '../../src/services/project/repository/domains/fieldClassifications';
import { navigateEditorHistory } from '../../src/services/project/repository/transaction/editorHistory';
import { withRepositoryHydration } from '../../src/services/project/repository/transaction/storeMutationBoundary';

const initialTimeline = useTimelineStore.getState(), initialMedia = useMediaStore.getState();
let cleanup: (() => void) | undefined;
afterEach(() => { cleanup?.(); cleanup = undefined; useTimelineStore.setState(initialTimeline); useMediaStore.setState(initialMedia); useHistoryStore.getState().clearHistory?.(); });

const T = () => useTimelineStore.getState();
const view = () => ({ height: T().tracks[0]!.height, zoom: T().zoom, scrollX: T().scrollX });
const effects = () => T().clips.find(item => item.id === 'v')!.effects.length;
const changeView = () => { T().setTrackHeight('v1', 120); T().setZoom(77); T().setScrollX(33); };
const tick = () => new Promise(resolve => setTimeout(resolve, 0));

describe('view state stays out of Undo', () => {
  it('in a repository session: Undo and Redo take back the edit and leave height, zoom and scroll; a view change is no revision', async () => {
    const project = await openProject();
    cleanup = project.cleanup;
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
