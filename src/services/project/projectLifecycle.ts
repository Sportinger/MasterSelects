import { beginOperationTrace, type OperationTrace } from '../productAnalytics/operationTrace';
import { ensureEditorScratchRepository } from './repository/lifecycle/editorRepositoryLifecycle';
import { installEditorWriterHandover } from './repository/lifecycle/editorWriterHandover';
import { isBrowserStorageUnavailableError } from './core/browserStorageFailure';
import { isWorkerLoadFailure } from '../../runtime/workerLoadFailure';
import { withBrowserStorageProjectRoot, type ProjectStorageTarget } from './core/projectRootAccess';
import { RepositoryError } from './repository/contracts';
import { discardStoredProjectArchive, releaseRestoredProjectArchive, storeProjectArchiveInBrowser } from './browserProjectArchive';
import { isRepositoryHydrating } from './repository/transaction/storeMutationBoundary';
// Project Lifecycle — create, open, close, auto-sync

import { Logger } from '../logger';
import { hasPendingProjectMediaCopies } from './mediaCopy/projectMediaCopyNotices';
import { preserveUnsavedProjectOnChunkFailure } from '../../runtime/chunkReloadGuard';
import { saveProjectBeforeDevFullReload } from '../../runtime/devFullReloadSave';
import { useMediaStore, type MediaFile, type Composition, type MediaFolder } from '../../stores/mediaStore';
import type { MediaState } from '../../stores/mediaStore/types';
import type { NewProjectComposition } from './repository/lifecycle/defaultProject';
import { useTimelineStore } from '../../stores/timeline';
import { useDockStore } from '../../stores/dockStore';
import { useSettingsStore } from '../../stores/settingsStore';
import {
  getFlashBoardChatMessages,
  resetFlashBoardActiveGenerationState,
  restoreFlashBoardActiveGenerationRecordsFromRecovery,
  subscribeFlashBoardActiveGenerationRecords,
  subscribeFlashBoardChatMessages,
  subscribeFlashBoardComposerState,
  subscribeFlashBoardPromptHistory,
} from '../../stores/flashboardStore/activeGenerationRecords';
import { useExportStore } from '../../stores/exportStore';
import { useMIDIStore } from '../../stores/midiStore';
import { projectFileService } from './ProjectFileService';
import {
  isProjectStoreDirtyMarkSuppressed,
  saveCurrentProject,
  syncStoresToProject,
} from './projectSave';
import { loadProjectToStores } from './projectLoad';
import { setupTimelineSelectionReloadRecovery } from './timelineSelectionRecovery';
import {
  resetStoryboardProjectState,
  useStoryboardStore,
} from '../../stores/storyboardStore';
import { useSeedancePreproductionStore } from '../../stores/seedancePreproductionStore';
import { useTrackingStore } from '../../stores/trackingStore';
import { useDocumentsStore } from '../../stores/documentsStore';
import {
  bucketRuntime,
  classifyProductAnalyticsFailure,
  productAnalytics,
  type ProductAnalyticsFailureCode,
  type ProductAnalyticsProjectFailureStage,
} from '../productAnalytics';

const log = Logger.create('ProjectSync');

let autoSyncDisposers: Array<() => void> = [];
let beforeUnloadHandler: ((event: BeforeUnloadEvent) => void) | null = null;
let hasProjectlessEdits = Boolean(import.meta.hot?.data?.hasProjectlessEdits);

function hasUnsavedWorkspace(): boolean {
  if (projectFileService.isProjectOpen()) {
    hasProjectlessEdits = false;
    return projectFileService.hasUnsavedChanges();
  }
  return hasProjectlessEdits
    || projectFileService.hasUnsavedChanges()
    || useMediaStore.getState().files.length > 0
    || useTimelineStore.getState().clips.length > 0
    || getFlashBoardChatMessages().length > 0;
}

type TimelineCanvasSmokeGlobal = typeof globalThis & {
  __TIMELINE_CANVAS_SMOKE_ACTIVE__?: boolean;
};

type MediaAutoSyncSelection = Pick<
  MediaState,
  'files' | 'compositions' | 'folders' | 'slotAssignments' | 'slotClipSettings'
>;

function shallowTupleEqual<T extends readonly unknown[]>(a: T, b: T): boolean {
  if (a === b) return true;
  if (a.length !== b.length) return false;
  return a.every((value, index) => Object.is(value, b[index]));
}

function isTimelineCanvasSmokeActive(): boolean {
  return Boolean((globalThis as TimelineCanvasSmokeGlobal).__TIMELINE_CANVAS_SMOKE_ACTIVE__);
}

function isPersistedMediaFileEqual(a: MediaFile, b: MediaFile): boolean {
  return a.id === b.id
    && a.name === b.name
    && a.type === b.type
    && a.parentId === b.parentId
    && a.createdAt === b.createdAt
    && a.filePath === b.filePath
    && a.projectPath === b.projectPath
    && a.fileHash === b.fileHash
    && a.duration === b.duration
    && a.width === b.width
    && a.height === b.height
    && a.fps === b.fps
    && a.codec === b.codec
    && a.videoCodecId === b.videoCodecId
    && a.codedWidth === b.codedWidth
    && a.codedHeight === b.codedHeight
    && a.rotation === b.rotation
    && a.pixelAspectRatio?.numerator === b.pixelAspectRatio?.numerator
    && a.pixelAspectRatio?.denominator === b.pixelAspectRatio?.denominator
    && a.videoColorSpace?.primaries === b.videoColorSpace?.primaries
    && a.videoColorSpace?.transfer === b.videoColorSpace?.transfer
    && a.videoColorSpace?.matrix === b.videoColorSpace?.matrix
    && a.videoColorSpace?.fullRange === b.videoColorSpace?.fullRange
    && a.hasHighDynamicRange === b.hasHighDynamicRange
    && a.canBeTransparent === b.canBeTransparent
    && a.audioCodec === b.audioCodec
    && a.container === b.container
    && a.bitrate === b.bitrate
    && a.fileSize === b.fileSize
    && a.hasAudio === b.hasAudio
    && a.splatCount === b.splatCount
    && a.totalSplatCount === b.totalSplatCount
    && a.splatFrameCount === b.splatFrameCount
    && a.proxyStatus === b.proxyStatus
    && a.proxyFrameCount === b.proxyFrameCount
    && a.proxyFps === b.proxyFps
    && a.sceneCutAnalysis === b.sceneCutAnalysis
    && a.hasProxyAudio === b.hasProxyAudio
    && a.audioProxyStatus === b.audioProxyStatus
    && a.audioProxyStorageKey === b.audioProxyStorageKey
    && a.labelColor === b.labelColor
    && a.vectorAnimation === b.vectorAnimation
    && a.modelSequence === b.modelSequence
    && a.gaussianSplatSequence === b.gaussianSplatSequence;
}

function arePersistedMediaFilesEqual(a: MediaFile[], b: MediaFile[]): boolean {
  if (a === b) return true;
  if (a.length !== b.length) return false;
  return a.every((file, index) => isPersistedMediaFileEqual(file, b[index]!));
}

function areCompositionsEqual(a: Composition[], b: Composition[]): boolean {
  return a === b;
}

function areFoldersEqual(a: MediaFolder[], b: MediaFolder[]): boolean {
  return a === b;
}

function selectMediaAutoSyncState(state: MediaState): MediaAutoSyncSelection {
  return {
    files: state.files,
    compositions: state.compositions,
    folders: state.folders,
    slotAssignments: state.slotAssignments,
    slotClipSettings: state.slotClipSettings,
  };
}

function isMediaAutoSyncSelectionEqual(a: MediaAutoSyncSelection, b: MediaAutoSyncSelection): boolean {
  return arePersistedMediaFilesEqual(a.files, b.files)
    && areCompositionsEqual(a.compositions, b.compositions)
    && areFoldersEqual(a.folders, b.folders)
    && a.slotAssignments === b.slotAssignments
    && a.slotClipSettings === b.slotClipSettings;
}

function registerAutoSyncDisposer(disposer: unknown): void {
  if (typeof disposer === 'function') {
    autoSyncDisposers.push(disposer as () => void);
  }
}

function trackProjectActionFailure(
  action: 'create' | 'open' | 'save',
  startedAt: number,
  trace: OperationTrace,
  reason: 'cancelled' | 'storage_error' | 'unknown',
  failureCode: ProductAnalyticsFailureCode,
  failureStage: ProductAnalyticsProjectFailureStage,
): void {
  const cancelled = reason === 'cancelled' || failureCode === 'cancelled';
  trace.stage(failureStage);
  trace.finish(cancelled ? 'cancelled' : 'failed', cancelled ? 'picker_cancel' : 'exception', failureCode);
  productAnalytics.track(cancelled ? 'project_action_cancelled' : 'project_action_failed', {
    action,
    backend: projectFileService.activeBackend,
    failure_code: cancelled ? 'cancelled' : failureCode,
    failure_stage: failureStage,
    reason: cancelled ? 'cancelled' : reason,
    runtime_bucket: bucketRuntime(Date.now() - startedAt),
  });
}

/**
 * Create a new project
 */
export async function createNewProject(name: string, options: { storage?: ProjectStorageTarget } = {}): Promise<boolean> {
  const startedAt = Date.now();
  const trace = beginOperationTrace('project_create', 'create');
  let failureStage: ProductAnalyticsProjectFailureStage = 'create';
  try {
    // Create project folder on filesystem first
    const success = await inStorage(options.storage, () => projectFileService.createProject(name, true));
    if (!success) {
      trackProjectActionFailure('create', startedAt, trace, 'cancelled', 'cancelled', 'selection');
      return false;
    }

    // Now sync current store state into the newly created project
    // This overwrites the empty initial project data with actual user edits
    failureStage = 'sync'; trace.stage('sync');
    await syncStoresToProject();
    failureStage = 'save'; trace.stage('save');
    const saved = await projectFileService.saveProject();
    if (saved) {
      trace.finish('completed');
      productAnalytics.track('project_created', {
        backend: projectFileService.activeBackend,
        runtime_bucket: bucketRuntime(Date.now() - startedAt),
      });
    } else {
      trackProjectActionFailure('save', startedAt, trace, 'storage_error', 'storage_unavailable', 'save');
    }
    return saved;
  } catch (error) {
    trackProjectActionFailure(
      failureStage === 'save' ? 'save' : 'create',
      startedAt,
      trace,
      failureStage === 'save' ? 'storage_error' : 'unknown',
      classifyProductAnalyticsFailure(error),
      failureStage,
    );
    throw error;
  }
}

export type BlankProjectCreationResult = 'created' | 'not-created' | 'save-failed';

/**
 * Create a named, empty project after the user has chosen its local parent folder.
 * The current editor state is only cleared after the project folder exists, so
 * cancelling the system folder picker leaves the current project untouched.
 */
export async function createBlankProject(
  name: string,
  options: { composition?: NewProjectComposition; storage?: ProjectStorageTarget } = {},
): Promise<BlankProjectCreationResult> {
  const { composition } = options;
  return createBlankProjectWith(name, () => inStorage(options.storage, () => (
    composition ? projectFileService.createProject(name, false, composition) : projectFileService.createProject(name)
  )));
}

/** `storage: 'browser'` creates in browser storage without a folder dialog, even where a picker exists. */
function inStorage<T>(storage: ProjectStorageTarget | undefined, create: () => Promise<T>): Promise<T> {
  return storage === 'browser' ? withBrowserStorageProjectRoot(create) : create();
}

/**
 * Same as createBlankProject, inside a parent folder the app can already
 * access (e.g. a workspace root grant), so no picker is shown.
 */
export async function createBlankProjectInFolder(
  parent: FileSystemDirectoryHandle,
  name: string,
): Promise<BlankProjectCreationResult> {
  return createBlankProjectWith(name, () => projectFileService.createProjectInFolder(parent, name));
}

/**
 * Save As inside a parent folder the app can already access: a new project with the current content (new
 * repository identity), which stays open; the project it came from keeps its last saved state.
 */
export async function saveProjectAsInFolder(parent: FileSystemDirectoryHandle, name: string): Promise<boolean> {
  if (!await projectFileService.createProjectInFolder(parent, name, true)) return false;
  await syncStoresToProject();
  return projectFileService.saveProject();
}

async function createBlankProjectWith(
  name: string,
  createFolder: () => Promise<boolean>,
): Promise<BlankProjectCreationResult> {
  const startedAt = Date.now();
  const trace = beginOperationTrace('project_create', 'create');
  let failureStage: ProductAnalyticsProjectFailureStage = 'create';
  try {
    const folderCreated = await createFolder();
    if (!folderCreated) {
      trackProjectActionFailure('create', startedAt, trace, 'cancelled', 'cancelled', 'selection');
      return 'not-created';
    }

    // Every reader of the media store (phone top bar, AI audit, agent control) sees the new name,
    // not only the desktop toolbar that tracks it locally.
    useMediaStore.getState().setProjectName(name);
    failureStage = 'save'; trace.stage('save');
    const saved = await projectFileService.saveProject();
    if (saved) {
      trace.finish('completed');
      productAnalytics.track('project_created', {
        backend: projectFileService.activeBackend,
        runtime_bucket: bucketRuntime(Date.now() - startedAt),
      });
    } else {
      trackProjectActionFailure('save', startedAt, trace, 'storage_error', 'storage_unavailable', 'save');
    }
    return saved ? 'created' : 'save-failed';
  } catch (error) {
    trackProjectActionFailure(
      failureStage === 'save' ? 'save' : 'create',
      startedAt,
      trace,
      failureStage === 'save' ? 'storage_error' : 'unknown',
      classifyProductAnalyticsFailure(error),
      failureStage,
    );
    throw error;
  }
}

/**
 * Open an existing project
 */
export async function openExistingProject(): Promise<boolean> {
  const startedAt = Date.now();
  const trace = beginOperationTrace('project_open', 'selection');
  let failureStage: ProductAnalyticsProjectFailureStage = 'selection';
  try {
    const success = await projectFileService.openProject();
    if (!success) {
      trackProjectActionFailure('open', startedAt, trace, 'cancelled', 'cancelled', 'selection');
      return false;
    }

    // Load project data to stores
    failureStage = 'load'; trace.stage('load');
    await loadProjectToStores();

    trace.finish('completed');
    productAnalytics.track('project_opened', {
      backend: projectFileService.activeBackend,
      runtime_bucket: bucketRuntime(Date.now() - startedAt),
      source: 'picker',
    });

    return true;
  } catch (error) {
    trackProjectActionFailure(
      'open',
      startedAt,
      trace,
      failureStage === 'load' ? 'storage_error' : 'unknown',
      classifyProductAnalyticsFailure(error),
      failureStage,
    );
    throw error;
  }
}

/**
 * Open a project by name from browser storage. WebKit offers no folder
 * picker, so the app lists the stored projects and opens the chosen one.
 */
export async function openStoredProject(name: string, options: { signal?: AbortSignal } = {}): Promise<boolean> {
  const startedAt = Date.now();
  const trace = beginOperationTrace('project_open', 'load');
  try {
    const success = await projectFileService.openStoredProject(name, options);
    if (!success) {
      trackProjectActionFailure('open', startedAt, trace, 'storage_error', 'storage_unavailable', 'load');
      return false;
    }

    await loadProjectToStores();

    trace.finish('completed');
    productAnalytics.track('project_opened', {
      backend: projectFileService.activeBackend,
      runtime_bucket: bucketRuntime(Date.now() - startedAt),
      source: 'browser_storage',
    });

    return true;
  } catch (error) {
    trackProjectActionFailure(
      'open',
      startedAt,
      trace,
      'storage_error',
      classifyProductAnalyticsFailure(error),
      'load',
    );
    throw error;
  }
}

/**
 * Copy an exported .msproj archive into browser storage and open it there.
 * Browsers without a folder picker or Native Helper restore projects this way;
 * an import that does not open, fails or is cancelled through `signal` leaves
 * no half-imported project behind.
 */
export async function openProjectArchive(file: File, signal?: AbortSignal): Promise<boolean> {
  const name = await storeProjectArchiveInBrowser(file, signal);
  try {
    if (await openStoredProject(name, { signal })) {
      // The restored project now stands on its own; reopening it never imports again.
      await releaseRestoredProjectArchive(name).catch(error => log.warn('Restored archive copy cleanup failed', { name, error }));
      return true;
    }
  } catch (error) {
    await discardStoredProjectArchive(name);
    throw error;
  }
  await discardStoredProjectArchive(name);
  return false;
}

/**
 * Close current project
 */
export async function closeCurrentProject(): Promise<void> {
  productAnalytics.track('project_closed', {
    backend: projectFileService.activeBackend,
  });
  await projectFileService.closeProject();
  resetFlashBoardActiveGenerationState();
  resetStoryboardProjectState();
  useSeedancePreproductionStore.getState().reset();
  useDocumentsStore.getState().reset();
  useExportStore.getState().reset();
  useTrackingStore.getState().reset();
  useMediaStore.getState().newProject();
  hasProjectlessEdits = false;
}

/**
 * Mark project as dirty when stores change.
 * Canonical domain transactions persist continuously; explicit Save waits for a receipt.
 */
export function setupAutoSync(): void {
  teardownAutoSync();
  // Unavailable or unsupported browser storage is the environment (the save status says so), not a code error.
  void ensureEditorScratchRepository().catch(error => isBrowserStorageUnavailableError(error)
    ? log.warn('Scratch recovery unavailable: browser storage could not be opened', error)
    : error instanceof RepositoryError && error.code === 'unsupported'
    ? log.warn('Scratch recovery unavailable: this browser has no writable project storage', error)
    // A stale build whose worker file a deploy removed: the chunk recovery reloads it, or reports a real failure.
    : isWorkerLoadFailure(error)
    ? log.warn('Scratch recovery could not be opened: the project storage worker did not start', error)
    : log.error('Scratch recovery could not be opened', error));
  // Answer write-access requests from other tabs, and let this tab request them.
  registerAutoSyncDisposer(installEditorWriterHandover());
  registerAutoSyncDisposer(setupTimelineSelectionReloadRecovery());
  registerAutoSyncDisposer(preserveUnsavedProjectOnChunkFailure(hasUnsavedWorkspace));
  // Source edits force dev full reloads; keep timed-save projects from losing pending work.
  registerAutoSyncDisposer(saveProjectBeforeDevFullReload({
    shouldSave: () => projectFileService.isProjectOpen()
      && projectFileService.hasUnsavedChanges(),
    save: () => saveCurrentProject(),
    onResult: result => log.info(`Dev full reload save: ${result}`),
  }));
  restoreFlashBoardActiveGenerationRecordsFromRecovery();

  const markProjectDirty = () => {
    if (isProjectStoreDirtyMarkSuppressed()) {
      return;
    }
    if (isTimelineCanvasSmokeActive()) {
      log.debug('Project dirty mark skipped during timeline canvas smoke');
      return;
    }
    if (!projectFileService.isProjectOpen()) {
      // Restoring the scratch workspace or switching projections at startup is
      // not an edit; counting it vetoed chunk recovery and prompted on leave for
      // every untouched editor.
      if (isRepositoryHydrating()) return;
      // Keep unsaved store edits safe even before a project file exists.
      // Repeated setup and HMR must not forget this navigation veto.
      hasProjectlessEdits = true;
      return;
    }
    hasProjectlessEdits = false;
    projectFileService.markDirty();
  };

  // Subscribe to store changes and mark project dirty
  registerAutoSyncDisposer(useMediaStore.subscribe(
    selectMediaAutoSyncState,
    () => markProjectDirty(),
    { equalityFn: isMediaAutoSyncSelectionEqual },
  ));

  registerAutoSyncDisposer(useTimelineStore.subscribe(
    (state) => [
      state.clips,
      state.tracks,
      state.markers,
      state.inPoint,
      state.outPoint,
      state.loopPlayback,
      state.durationLocked,
      state.sharedSceneGraphs,
      state.compositionGraph,
    ] as const,
    () => {
      markProjectDirty();
    },
    { equalityFn: shallowTupleEqual },
  ));

  registerAutoSyncDisposer(useTrackingStore.subscribe(
    (state) => state.assets,
    () => markProjectDirty(),
  ));

  registerAutoSyncDisposer(useTimelineStore.subscribe(
    (state) => state.clipKeyframes,
    () => {
      markProjectDirty();
    }
  ));

  const handleMIDIProjectStateChange = () => {
    markProjectDirty();
  };

  registerAutoSyncDisposer(useMIDIStore.subscribe((state) => state.isEnabled, handleMIDIProjectStateChange));
  registerAutoSyncDisposer(useMIDIStore.subscribe((state) => state.transportBindings, handleMIDIProjectStateChange));
  registerAutoSyncDisposer(useMIDIStore.subscribe((state) => state.slotBindings, handleMIDIProjectStateChange));
  registerAutoSyncDisposer(useMIDIStore.subscribe((state) => state.parameterBindings, handleMIDIProjectStateChange));

  registerAutoSyncDisposer(subscribeFlashBoardActiveGenerationRecords(() => {
    markProjectDirty();
  }));
  registerAutoSyncDisposer(subscribeFlashBoardComposerState(() => {
    markProjectDirty();
  }));
  registerAutoSyncDisposer(subscribeFlashBoardPromptHistory(() => {
    markProjectDirty();
  }));
  registerAutoSyncDisposer(subscribeFlashBoardChatMessages(() => {
    markProjectDirty();
  }));
  registerAutoSyncDisposer(useStoryboardStore.subscribe((state, previous) => {
    if (
      state.plans !== previous.plans
      || state.scenes !== previous.scenes
      || state.generationBriefs !== previous.generationBriefs
      || state.candidates !== previous.candidates
      || state.evidenceRefs !== previous.evidenceRefs
      || state.coverageBySceneId !== previous.coverageBySceneId
      || state.variantSets !== previous.variantSets
      || state.variantOptions !== previous.variantOptions
      || state.decisions !== previous.decisions
      || state.templates !== previous.templates
    ) {
      markProjectDirty();
    }
  }));
  registerAutoSyncDisposer(useSeedancePreproductionStore.subscribe((state, previous) => {
    if (
      state.activeRunId !== previous.activeRunId
      || state.documents !== previous.documents
      || state.runs !== previous.runs
      || state.sourceBundle !== previous.sourceBundle
    ) {
      markProjectDirty();
    }
  }));
  registerAutoSyncDisposer(useDocumentsStore.subscribe(
    state => state.documents,
    () => markProjectDirty(),
  ));
  registerAutoSyncDisposer(useDocumentsStore.subscribe(
    state => state.activeDocumentId,
    () => markProjectDirty(),
  ));

  registerAutoSyncDisposer(useExportStore.subscribe(
    (state) => [state.settings, state.presets, state.selectedPresetId, state.batch] as const,
    () => {
      markProjectDirty();
    },
    { equalityFn: shallowTupleEqual },
  ));

  // Subscribe to dock layout changes
  let prevDockLayout = useDockStore.getState().layout;
  registerAutoSyncDisposer(useDockStore.subscribe((state) => {
    if (state.layout !== prevDockLayout) {
      prevDockLayout = state.layout;
      markProjectDirty();
    }
  }));

  // Development refreshes are frequent; keep the unload warning for production only.
  beforeUnloadHandler = event => {
    // A media copy still running into the project is lost on reload (a picked phone file cannot be
    // reopened), so it asks before leaving in development too.
    if (hasPendingProjectMediaCopies() || (!import.meta.env.DEV && hasUnsavedWorkspace())) {
      event.preventDefault();
      event.returnValue = '';
    }
  };
  window.addEventListener('beforeunload', beforeUnloadHandler);

  log.info(`Auto-sync setup complete (saveMode: ${useSettingsStore.getState().saveMode})`);
}

export function teardownAutoSync(): void {

  for (const dispose of autoSyncDisposers) {
    dispose();
  }
  autoSyncDisposers = [];

  if (beforeUnloadHandler) {
    window.removeEventListener('beforeunload', beforeUnloadHandler);
    beforeUnloadHandler = null;
  }
}

if (import.meta.hot) {
  import.meta.hot.dispose((data) => {
    data.hasProjectlessEdits = hasProjectlessEdits;
    teardownAutoSync();
  });
}
