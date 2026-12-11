import type { BlobReference, JsonValue } from '../contracts';
import type { RepositorySession } from '../RepositorySession';
import { RepositoryError, SHARED_CAPABILITY } from '../contracts';
import { getRepositoryStore, withRepositoryHydration } from '../transaction/storeMutationBoundary';
import type { MediaState } from '../../../../stores/mediaStore/types';
import type { TimelineStore } from '../../../../stores/timeline/types';
import { scheduleMediaSourceArtifactProjectionForClips } from '../../../mediaArtifacts/mediaSourceArtifacts';
import { setProjectLoadProgress, completeProjectLoadProgress, failProjectLoadProgress } from '../../load/loadProgress';
import { editorRepositoryLifecycle as createLifecycle, isSupersededScratchOpen, type PreparedRepository, type PrepareRepository, type RepositoryOpenKind, type RepositoryOpenOptions } from './RepositoryLifecycle';
import { startProjectLoadMeasurement } from '../../load/projectLoadTelemetry';
import { Logger } from '../../../logger';
import { activateRepositoryProjection } from '../transaction/editorProjectionActivation';
import { startScheduledLinkedMediaConnection } from '../transaction/editorLinkedMediaConnection';
import { captureEditorProjectDomains, decodeEditorProject, flushEditorRepositoryViews, readEditorRepositoryWorkspace, installEditorRepositorySession, getEditorRepositorySourceVersion, applyEditorRepositoryResult } from '../transaction/editorRepositorySession';
import { holdEditorContentPublication, publishEditorContentProjection } from '../transaction/editorPublication';
import { createRepositoryDomainPublication } from '../artifacts/createRepositoryDomainPublication';
import { prepareArtifactSourceVersion } from '../artifacts/prepareArtifactSourceVersion';
import { setRepositoryDomainPublication } from '../artifacts/RepositoryDomainPublication';
import { createWorkerRepositoryArtifactStore } from '../artifacts/WorkerRepositoryArtifactStore';
import { decodeAggregate, entityKey } from '../domains/jsonBoundary';
import { PROJECT_FOLDERS } from '../../core/constants';
import type { ProjectFile } from '../../types/project.types';
import { directoryForOpfs } from './repositoryLocations';
import { getActiveRepositorySession, registerActiveRepositorySource } from './activeRepositorySession';
import { splitProjectWorkspace, readProjectWorkspace } from './workspaceProjection';
import { retryTransientStorage } from '../../core/browserStorageFailure';
import { finishProjectMediaCopiesBeforeSwitch } from '../../mediaCopy/projectSwitchCopyWait';
import { reportInterruptedProjectMediaCopies } from '../../mediaCopy/pendingProjectCopyMarker';
import { formatNumber, msg, t } from '../../../../i18n';

let installedCleanup = (import.meta.hot?.data?.repositoryInstalledCleanup as (() => void) | undefined) ?? null;
let projectWorkspace: JsonValue = (import.meta.hot?.data?.repositoryWorkspace as JsonValue | undefined) ?? {};
let activeDirectory = (import.meta.hot?.data?.repositoryDirectory as FileSystemDirectoryHandle | undefined) ?? null;
const publications = (import.meta.hot?.data?.repositoryPublications as WeakMap<RepositorySession, ReturnType<typeof createRepositoryDomainPublication>> | undefined) ?? new WeakMap<RepositorySession, ReturnType<typeof createRepositoryDomainPublication>>();
const workspaceId = (() => {
  // Render workers import this module through shared code but never open a repository.
  if (typeof sessionStorage === 'undefined') return crypto.randomUUID();
  // One workspace per browser, not per tab: saved media locations, layout and playhead live in it, and
  // a closed tab must not orphan them. Only one tab owns a repository for writing at a time.
  const key = 'ms.repository.workspace';
  const read = (storage: Storage) => { try { return storage.getItem(key); } catch { return null; } };
  const id = read(localStorage) ?? read(sessionStorage) ?? crypto.randomUUID();
  for (const storage of [localStorage, sessionStorage]) { try { storage.setItem(key, id); } catch { /* storage unavailable */ } }
  return id;
})();
export const repositoryWorkspaceId = workspaceId;
function publicationFor(session: RepositorySession) {
  let host = publications.get(session); if (host) return host;
  host = createRepositoryDomainPublication({ coordinator: session.coordinator, artifacts: createWorkerRepositoryArtifactStore(session),
    readJournal: id => session.client.request<JsonValue | null>({ type: 'journal-read', id }),
    sourceVersion: target => getEditorRepositorySourceVersion(session, target),
    prepareSourceVersion: target => {
      const mediaId = target.endsWith('.json') ? target.slice(0, -5) : target;
      return prepareArtifactSourceVersion(session, mediaId, {
        isActive: () => lifecycle.getSession() === session,
        readVersion: () => getEditorRepositorySourceVersion(session, target),
        readFile: () => (getRepositoryStore('media')?.getState() as MediaState | undefined)
          ?.files.find(file => file.id === mediaId)?.file,
      });
    },
    applyResult: (domain, target, version, manifest, reference) => applyEditorRepositoryResult(session, domain, target, version, manifest, reference),
    async readLegacyFile(folder, name) {
      const path = PROJECT_FOLDERS[folder] + '/' + name;
      const entities = session.coordinator.getProjection().entities;
      const key = entityKey('legacyFile', 'project', path); if (!entities.has(key)) return null;
      const value = decodeAggregate(key, entities) as unknown as { identity: BlobReference; sourcePath: string; sourceId: string };
      const semantic = entityKey('legacySidecar', value.sourceId, path);
      if (path.endsWith('.json') && entities.has(semantic)) {
        const sidecar = decodeAggregate(semantic, entities) as { value: JsonValue };
        return new File([JSON.stringify(sidecar.value)], name, { type: 'application/json' });
      }
      const blob = await session.client.request<Blob | null>({ type: 'blob-read', reference: value.identity });
      if (!blob) throw new RepositoryError('corrupt', `Required legacy file ${path} is missing`);
      return new File([blob], name, { type: blob.type });
    },
  }); publications.set(session, host); return host;
}
const log = Logger.create('EditorRepositoryLifecycle');

/**
 * What each opening stage is doing, shown under the progress bar together with how long it has run.
 * A stage that waited silently (the storage worker took minutes to start after a system restart,
 * 2026-11-17) looked like a hang; now the card says what it waits for and that it is still waiting.
 */
const LOAD_STAGE_HINTS: Partial<Record<string, string>> = {
  opening: t('Checking the project folder'),
  source: t('Reading the project description and backups'),
  storage: t('Waiting for the browser to start the background reader'),
  importing: t('Converting old project files'),
  recovery: t('Replaying the saved history'),
  projection: t('Reading clips, media and compositions'),
  activation: t('Building timeline and preview'),
};
const SLOW_STAGE_HINTS: Partial<Record<string, string>> = {
  storage: t('Right after a computer restart or under heavy load the browser can take minutes to start it.'),
  recovery: t('Large histories take longer the first time after a restart.'),
};
let loadStageTicker: ReturnType<typeof setInterval> | null = null;
function stopLoadStageTicker(): void { if (loadStageTicker) clearInterval(loadStageTicker); loadStageTicker = null; }
function showLoadStage(stage: Parameters<typeof setProjectLoadProgress>[0] & object, phase: string, detail?: string): void {
  stopLoadStageTicker();
  const startedAt = Date.now();
  const render = () => {
    const seconds = Math.floor((Date.now() - startedAt) / 1000);
    const parts = [detail ?? LOAD_STAGE_HINTS[phase]];
    if (seconds >= 2) parts.push(`${seconds} s`);
    if (seconds >= 10 && SLOW_STAGE_HINTS[phase]) parts.push(SLOW_STAGE_HINTS[phase]);
    // Load progress is editor UI state, never a project change.
    withRepositoryHydration(() => setProjectLoadProgress({ ...stage, detail: parts.filter(Boolean).join(' · ') }));
  };
  render();
  loadStageTicker = setInterval(render, 1000);
}
/** Set when a project open cancelled the background scratch open; a failed open brings it back. */
let scratchSuperseded = false;
let startTabs: ((session: RepositorySession) => () => void) | null = null;
/** A shared project connects with the installed editor, before the first edit can happen. */
let sharedStart: { session: RepositorySession; start(): () => void } | null = null;
const lifecycle = createLifecycle({
  measure: startProjectLoadMeasurement,
  progress(progress) {
    withRepositoryHydration(() => {
      if (progress.phase === 'ready') {
        stopLoadStageTicker();
        completeProjectLoadProgress();
        startScheduledLinkedMediaConnection();
        // A copy into this project that a closed page interrupted is reported now (after hydration: it writes a view).
        queueMicrotask(reportInterruptedProjectMediaCopies);
        const timeline = getRepositoryStore('timeline')?.getState() as TimelineStore | undefined;
        if (timeline) scheduleMediaSourceArtifactProjectionForClips(timeline.clips);
        return;
      }
      if (progress.phase === 'failed') { stopLoadStageTicker(); failProjectLoadProgress(new Error(progress.error ?? msg('Project could not be opened'))); return; }
      const stages = {
        opening: { phase: 'opening', percent: 8, message: msg('Opening saved project') },
        source: { phase: 'opening', percent: 10, message: msg('Reading selected project') },
        storage: { phase: 'opening', percent: 15, message: msg('Starting project storage') },
        importing: { phase: 'opening', percent: 12, message: msg('Importing legacy project') },
        recovery: { phase: 'opening', percent: 25, message: msg('Restoring project history') },
        projection: { phase: 'media', percent: 60, message: msg('Reading saved project') },
        activation: { phase: 'timeline', percent: 80, message: msg('Restoring editor') },
      } as const;
      const count = progress.processedRecords ? formatNumber(progress.processedRecords) : '';
      const detail = !progress.processedRecords ? undefined : progress.phase === 'recovery' ? t('{count} saved items recovered', { count })
        : progress.phase === 'importing' ? t('{count} project files converted', { count }) : undefined;
      showLoadStage({ ...stages[progress.phase], blocking: true }, progress.phase, detail);
    });
  },
  async beforeReceipt(session) {
    if (session.opening.writable) await (await import('../../projectSave')).syncStoresToProject();
    await flushEditorRepositoryViews();
  },
  async barrier() {
    const release = holdEditorContentPublication();
    return { release() { const projection = lifecycle.getSession()?.coordinator.getProjection();
      publishEditorContentProjection({ generation: projection?.generation ?? 0, revisionId: projection?.revisionId ?? null }); release(); } };
  },
  async activate(session, workspace) {
    const old = lifecycle.getSession(); setRepositoryDomainPublication(publicationFor(session));
    try { const merged = await readEditorRepositoryWorkspace(session, workspace ?? {});
      await activateRepositoryProjection(session, merged); projectWorkspace = merged;
      sharedStart = session.opening.writable && !session.follower && session.descriptor.requiredReaderCapabilities.includes(SHARED_CAPABILITY) ? await (await import('../../../collab/editorCollab')).prepareSharedEditor(session) : null;
      if (session.follower || session.writerSeat) startTabs = (await import('../../../collab/tabCollab')).startTabs;
      activeDirectory = session.location.kind === 'fsa' ? session.location.handle : session.location.kind === 'opfs' ? await directoryForOpfs(session.location.path, session.location.store) : null;
      if (session.location.kind === 'opfs' && !session.location.path.startsWith('repository-scratch/')) sessionStorage.setItem('ms.repository.last-opfs-path', session.location.path);
      else sessionStorage.removeItem('ms.repository.last-opfs-path');
    }
    catch (error) { setRepositoryDomainPublication(old ? publicationFor(old) : null); throw error; }
  },
  install(session) {
    installedCleanup?.(); installedCleanup = null;
    if (session) {
      const uninstall = installEditorRepositorySession(session, { workspace: projectWorkspace }), stopSharing = sharedStart?.session === session ? sharedStart.start() : null, stopTabs = startTabs?.(session);
      installedCleanup = () => { stopTabs?.(); stopSharing?.(); uninstall(); }; setRepositoryDomainPublication(publicationFor(session));
    }
    else { setRepositoryDomainPublication(null); activeDirectory = null; }
  },
});
registerActiveRepositorySource({ session: () => lifecycle.getSession(), directory: () => activeDirectory });
export { getActiveRepositoryDirectory, getActiveRepositorySession } from './activeRepositorySession';
export function subscribeRepositoryLifecycle(listener: () => void): () => void { return lifecycle.subscribe(listener); }
export const getRepositoryLifecycleState = () => lifecycle.getState();
export async function openEditorRepository(prepare: PrepareRepository, kind: RepositoryOpenKind = 'open', signal?: AbortSignal, options: RepositoryOpenOptions = {}): Promise<RepositorySession> {
  // Copies still running into the current project are recorded there first, never dropped by the switch
  // (unless the person continues without them); `signal` (the caller's Cancel) also ends that wait.
  await finishProjectMediaCopiesBeforeSwitch(signal);
  try { const session = await lifecycle.open(prepare, kind, options); scratchSuperseded = false; return session; }
  catch (error) {
    // The open cancelled the scratch workspace and then failed itself: edits made now need it again.
    if (scratchSuperseded && !lifecycle.getSession()) {
      scratchSuperseded = false;
      void ensureEditorScratchRepository().catch(scratchError => log.warn('Scratch recovery could not be reopened after a failed project open', scratchError));
    }
    throw error;
  }
}
export async function closeEditorRepository(): Promise<void> { await finishProjectMediaCopiesBeforeSwitch(); await lifecycle.close(); }
export async function flushEditorRepository(): Promise<boolean> {
  if (!getActiveRepositorySession()?.opening.writable) throw new RepositoryError('ownership', 'Read-only project cannot publish a save');
  await lifecycle.flush({ retry: true, measure: true }); return true;
}
export async function retryEditorRepository(): Promise<void> { await lifecycle.flush({ retry: true }); }
// Decoding the whole project is costly in large projects (~30 ms at 950 clips) and the toolbar
// asks every two seconds; an unchanged projection returns the previous decode.
let decodedProject: { entities: unknown; workspace: unknown; project: ProjectFile } | null = null;
export function readEditorRepositoryProject(): ProjectFile | null {
  const session = getActiveRepositorySession(); if (!session) return null;
  const entities = session.coordinator.getProjection().entities;
  if (decodedProject && decodedProject.entities === entities && decodedProject.workspace === projectWorkspace) return decodedProject.project;
  const project = decodeEditorProject(entities, projectWorkspace);
  decodedProject = { entities, workspace: projectWorkspace, project };
  return project;
}
export async function flushEditorWorkspace(project: ProjectFile): Promise<void> {
  const session = getActiveRepositorySession(); if (!session || !session.opening.writable) return;
  const encoded = captureEditorProjectDomains(project); projectWorkspace = encoded.workspace;
  for (const part of splitProjectWorkspace(encoded.workspace)) await session.updateView(part.key, part.value);
}
export async function reactivateEditorRepository(): Promise<void> {
  const session = getActiveRepositorySession(); if (session) await activateRepositoryProjection(session, await readEditorRepositoryWorkspace(session, await readProjectWorkspace(session) ?? {}));
}

export function isScratchRepository(): boolean { const session = getActiveRepositorySession(); return session?.location.kind === 'opfs' && session.location.path.startsWith('repository-scratch/'); }
export async function ensureEditorScratchRepository(): Promise<void> {
  if (getActiveRepositorySession()) return;
  // Open-or-create is idempotent (an existing descriptor reopens), so one retry is safe.
  await retryTransientStorage(() => lifecycle.ensureScratch(scratchPrepare), 'Opening scratch recovery').catch(error => {
    if (!isSupersededScratchOpen(error)) throw error;
    // The person opened or created a project meanwhile; it replaces the scratch workspace.
    scratchSuperseded = true; log.info('Scratch recovery open gave way to a project open');
  });
}
async function scratchPrepare(): Promise<PreparedRepository> {
  const unsupported = () => new RepositoryError('unsupported', msg('Browser recovery is unavailable. Update your browser before creating or editing projects.'));
  // OPFS, or the temporary IndexedDB store as last resort on browsers without it.
  const { isBrowserProjectStorageAvailable } = await import('../../core/browserStorageRoot');
  if (!isBrowserProjectStorageAvailable()) throw unsupported();
  const { backendForLocation, prepareNewRepository, prepareRepositoryOpen } = await import('./repositoryLocations');
  const location = { kind: 'opfs' as const, path: 'repository-scratch/' + repositoryWorkspaceId };
  // OPFS without writable streams stays read-only; the IndexedDB fallback can always write.
  const backend = await backendForLocation(location);
  if (!backend.capabilities.immutableWrites) throw unsupported();
  if (await backend.stat('project.msrepo.json')) return prepareRepositoryOpen(location, repositoryWorkspaceId);
  const prepared = await prepareNewRepository(location, repositoryWorkspaceId);
  const { createRepositoryProject } = await import('./defaultProject');
  const domains = captureEditorProjectDomains(createRepositoryProject('Untitled Project'));
  prepared.initialize = { entities: domains.entities, journals: domains.journals,
    workspace: Object.fromEntries(splitProjectWorkspace(domains.workspace).map(part => [part.key, part.value])) };
  return prepared;
}
if (import.meta.hot) {
  import.meta.hot.dispose(data => { data.repositoryInstalledCleanup = installedCleanup; data.repositoryWorkspace = projectWorkspace;
    data.repositoryDirectory = activeDirectory; data.repositoryPublications = publications; });
  import.meta.hot.accept();
}
