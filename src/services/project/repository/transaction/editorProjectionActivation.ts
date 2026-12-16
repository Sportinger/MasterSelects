import { TIMELINE_VIEW_FIELDS, restoredTrackFocus } from './timelineViewFields';
import { entityKey } from '../domains/jsonBoundary';
import type { CoordinatorActivation } from './ProjectTransactionCoordinator';
import { RepositoryError, type JsonValue, type RepositoryProjection } from '../contracts';
import type { RepositorySession } from '../RepositorySession';
import { decodeProjectDomains } from '../domains/projectDomains';
import { reportDanglingProjectEntry } from './projectRepairNotice';
import { decodeOwnedAggregate, object } from './domainAdapters/aggregatePlan';
import { getRepositoryStore, withRepositoryHydration } from './storeMutationBoundary';
import { getEditorRepositorySession, getEditorRepositoryWorkspace } from './editorMutationRuntime';
import { holdEditorContentPublication, readEditorContentPublication } from './editorPublication';
import { stageEditorTimeline } from './editorTimelineRestore';
import type { MediaState } from '../../../../stores/mediaStore/types';
import type { TimelineStore } from '../../../../stores/timeline/types';
import { convertProjectCompositionToStore } from '../../load/loadTimelineHydration';
import { convertProjectMediaToStore, convertProjectFolderToStore } from '../../load/loadMediaHydration';
import { createGeneratedMediaItemsForLoad, createSignalHydrationStateForLoad } from '../../load/loadSignalsHydration';
import { stopInternalPosition, updateInternalPosition } from '../../../layerBuilder/PlayheadState';
import { stopTimelineAudioPlayback } from '../../../audio/timelineAudioPlaybackStopper';
import { syncHistoryRehydratedTimelineRuntimeResources } from '../../../timeline/historyRuntimeRehydration';
import { scheduleMediaSourceArtifactProjectionForClips } from '../../../mediaArtifacts/mediaSourceArtifacts';
import { layerBuilder } from '../../../layerBuilder';
import { renderHostPort } from '../../../render/renderHostPort';
import { isExclusiveTimelineMutationLeaseActive, untilExclusiveTimelineMutationLeaseEnds } from '../../../../stores/timeline/exclusiveMutationLease';
import { readDocumentsManifest } from '../../../documents/documentArtifacts';
import { readEditorProjectionJournals, readInitialEditorFlashBoard, restoreEditorFlashBoardAuthoredFields } from './editorJournalHydration';
import { scheduleLinkedMediaConnection, startScheduledLinkedMediaConnection } from './editorLinkedMediaConnection';
import { navigateEditorComposition } from './editorCompositionNavigation';
import { decodeEntities, installProjectDomains, workspaceForDecode } from './editorDomainProjection';
import { keepTrackViewFields } from '../domains/trackViewFields';

export function createEditorRepositoryActivation(): CoordinatorActivation {
  return { canActivate() {
    const timeline = getRepositoryStore('timeline')?.getState() as TimelineStore | undefined;
    return !timeline?.isExporting && !isExclusiveTimelineMutationLeaseActive() && !readEditorContentPublication().blocked;
  }, activate(projection, previous, signal) { return activateEditorProjection(projection, previous, getEditorRepositoryWorkspace(), signal); } };
}
export async function activateRepositoryProjection(session: RepositorySession, workspace: JsonValue = {}, signal = new AbortController().signal): Promise<void> {
  const focus = object(workspace)['media/activeCompositionId'] ?? object(object(workspace).top).activeCompositionId;
  await activateEditorProjection(session.coordinator.getProjection(), { revisionId: null, generation: readEditorContentPublication().generation, entities: new Map() }, workspace, signal, typeof focus === 'string' ? focus : null, session, true);
}
export async function activateEditorComposition(id: string | null): Promise<void> {
  await navigateEditorComposition(id);
}
async function activateEditorProjection(projection: RepositoryProjection, previous: RepositoryProjection, workspace: JsonValue, signal: AbortSignal,
  desiredActiveId?: string | null, requestedSession = getEditorRepositorySession(), initialOpen = false): Promise<void> {
  const timelineStore = getRepositoryStore('timeline'), mediaStore = getRepositoryStore('media');
  if (!timelineStore || !mediaStore) throw new RepositoryError('ownership', 'Editor stores are not initialized');
  const timelineBefore = timelineStore.getState() as TimelineStore, mediaBefore = mediaStore.getState() as MediaState;
  if (timelineBefore.isExporting || isExclusiveTimelineMutationLeaseActive()) throw new RepositoryError('ownership', 'Cannot activate during export or a verified kernel operation');
  const release = holdEditorContentPublication(); stopInternalPosition(); withRepositoryHydration(stopTimelineAudioPlayback);
  const priorStores = new Map(['timeline', 'media', 'documents', 'tracking', 'storyboard', 'seedance', 'midi', 'export', 'dock', 'flashboard'].map(domain => [domain, getRepositoryStore(domain)?.getState()]));
  let staged: Awaited<ReturnType<typeof stageEditorTimeline>> | null = null, swapped = false;
  try {
    const journals = requestedSession ? await readEditorProjectionJournals(requestedSession, projection.entities) : [];
    const project = decodeProjectDomains(decodeEntities(projection.entities), workspaceForDecode(workspace), journals, undefined, reportDanglingProjectEntry);
    const journalFlashBoard = requestedSession ? await readInitialEditorFlashBoard(requestedSession, project) : null;
    const flashBoard = journalFlashBoard ? initialOpen ? journalFlashBoard : restoreEditorFlashBoardAuthoredFields(
      { ...journalFlashBoard, ...object(priorStores.get('flashboard')), aiWorkspaces: [
        ...(journalFlashBoard.aiWorkspaces as unknown[]), ...(object(priorStores.get('flashboard')).aiWorkspaces as unknown[] ?? []),
      ] }, journalFlashBoard.aiWorkspaces as unknown[]) : null;
    const documents = await readDocumentsManifest(project.documents);
    const compositionIds = new Set(project.compositions.map(comp => comp.id));
    // Keep workspace focus when navigating content, pruning removed objects.
    const wanted = object(workspace)['media/activeCompositionId'];
    const activeCompositionId = desiredActiveId !== undefined ? desiredActiveId && compositionIds.has(desiredActiveId) ? desiredActiveId : project.compositions[0]?.id ?? null : mediaBefore.activeCompositionId && compositionIds.has(mediaBefore.activeCompositionId)
      ? mediaBefore.activeCompositionId : typeof wanted === 'string' && compositionIds.has(wanted) ? wanted : project.activeCompositionId && compositionIds.has(project.activeCompositionId)
        ? project.activeCompositionId : project.compositions[0]?.id ?? null;
    const compositions = convertProjectCompositionToStore(project.compositions, project.uiState?.compositionViewState);
    const converted = await convertProjectMediaToStore(project.media, { hydrateFiles: false, deferCacheChecks: true });
    if (signal.aborted) throw new RepositoryError('cancelled', 'Project activation cancelled');
    const priorFiles = new Map(mediaBefore.files.map(file => [file.id, file]));
    const linkedMedia: typeof project.media = [];
    const files = await mapBounded(converted, MEDIA_BINDING_CONCURRENCY, async file => {
      return bindActivatedMedia(file);
    });
    async function bindActivatedMedia(file: (typeof converted)[number]) {
      const prior = priorFiles.get(file.id);
      const key = entityKey('media', 'project', file.id);
      const authored = projection.entities.has(key) ? object(decodeOwnedAggregate(key, projection.entities)) : {};
      const beforeAuthored = previous.entities.has(key) ? object(decodeOwnedAggregate(key, previous.entities)) : {};
      const identity = object(authored.$sourceIdentity ?? projection.entities.get(`source-identity:${file.id}`)?.value);
      const oldIdentity = object(beforeAuthored.$sourceIdentity ?? previous.entities.get(`source-identity:${file.id}`)?.value);
      const reusable = !initialOpen && requestedSession === getEditorRepositorySession() && prior?.file && (
        identity.identityStatus === 'verified' && identity.contentHash === oldIdentity.contentHash ||
        identity.identityStatus !== 'verified' && sameEditorMediaSourceBinding(authored, beforeAuthored));
      // Same source: keep its loaded artifacts too, so undo/redo does not re-hydrate and re-render every clip.
      if (reusable) return { ...file, file: prior.file, url: prior.url, hasFileHandle: prior.hasFileHandle,
        thumbnailUrl: prior.thumbnailUrl, proxyVideoUrl: prior.proxyVideoUrl,
        ...(prior.fileHash === file.fileHash && prior.proxyStatus === 'ready' ? {
          proxyStatus: prior.proxyStatus, proxyFps: prior.proxyFps, proxyFrameCount: prior.proxyFrameCount,
          proxyProgress: prior.proxyProgress, proxyFormat: prior.proxyFormat,
        } : {}),
        ...(prior.audioProxyStorageKey === file.audioProxyStorageKey ? {
          audioProxyStatus: prior.audioProxyStatus, hasProxyAudio: prior.hasProxyAudio,
          audioProxyProgress: prior.audioProxyProgress, audioProxyUrl: prior.audioProxyUrl,
        } : {}),
        ...Object.fromEntries((['transcript', 'transcriptArtifact', 'transcribedRanges', 'analysis', 'sceneDescriptions'] as const)
          .filter(field => file[field] === undefined && prior[field] !== undefined).map(field => [field, prior[field]])) };
      // External originals connect on demand. A validated handle snapshot avoids rereading unchanged originals.
      const item = project.media.find(entry => entry.id === file.id); if (item) linkedMedia.push(item);
      return file;
    }
    const folders = convertProjectFolderToStore(project.folders), folderIds = new Set(folders.map(folder => folder.id));
    // The project's own name, so every reader of the media store (phone top bar, AI audit, export names)
    // sees the opened project instead of the default 'Untitled Project'.
    const currentProjectName = typeof project.name === 'string' && project.name.trim() ? project.name : mediaBefore.currentProjectName;
    const nextMedia = { ...mediaBefore, currentProjectName, files, folders, compositions, activeCompositionId,
      slotAssignments: project.slotAssignments ?? {}, slotClipSettings: project.slotClipSettings ?? {},
      ...createGeneratedMediaItemsForLoad(project, folderIds), ...createSignalHydrationStateForLoad(project, folderIds),
      openCompositionIds: initialOpen ? [...new Set([...(project.openCompositionIds ?? []).filter(id => compositionIds.has(id)), ...(activeCompositionId ? [activeCompositionId] : [])])] : mediaBefore.openCompositionIds.filter(id => compositionIds.has(id)),
      selectedIds: mediaBefore.selectedIds.filter(id => files.some(file => file.id === id) || compositionIds.has(id) || folderIds.has(id)),
    } as MediaState;
    const sessionAtStart = getEditorRepositorySession();
    scheduleLinkedMediaConnection(requestedSession, linkedMedia, false);
    const isStillInstalled = () => getEditorRepositorySession() === sessionAtStart;
    const isRuntimeInstalled = () => getEditorRepositorySession() === requestedSession;
    staged = await stageEditorTimeline(timelineBefore, nextMedia, compositions.find(comp => comp.id === activeCompositionId), signal, patch => {
      if (!isRuntimeInstalled() || (timelineStore.getState() as TimelineStore).timelineSessionId !== staged?.state.timelineSessionId) return;
      withRepositoryHydration(() => timelineStore.setState(patch));
    }, () => timelineStore.getState() as TimelineStore);
    await untilExclusiveTimelineMutationLeaseEnds();
    if (signal.aborted || !isStillInstalled()) throw new RepositoryError('cancelled', 'Project session changed during runtime staging');
    swapped = true;
    // Imports still running show their placeholder, which no revision holds (the media enter the project when the
    // import finishes): Undo, Redo and remote edits keep it, so the import goes on. Opening a project drops them.
    const running = initialOpen ? [] : (mediaStore.getState() as MediaState).files
      .filter(file => file.isImporting && !nextMedia.files.some(next => next.id === file.id));
    if (running.length) nextMedia.files = [...nextMedia.files, ...running];
    withRepositoryHydration(() => {
      mediaStore.setState(nextMedia);
      // Undo, Redo and remote edits leave view state alone: tracks of the composition on screen keep their height.
      const sameComposition = !initialOpen && activeCompositionId === mediaBefore.activeCompositionId;
      const stagedTracks = staged!.state.tracks;
      timelineStore.setState(sameComposition && stagedTracks ? { ...staged!.state, tracks: keepTrackViewFields(stagedTracks, timelineBefore.tracks) } : staged!.state);
      if (initialOpen) {
        const restoreView: Record<string, unknown> = { playheadPosition: 0, zoom: 50, scrollX: 0, ...(activeCompositionId ? project.uiState?.compositionViewState?.[activeCompositionId] : {}) };
        for (const field of TIMELINE_VIEW_FIELDS) {
          const value = object(workspace)[`timeline/${activeCompositionId}/${field}`]; if (typeof value === 'number') restoreView[field] = value;
        }
        Object.assign(restoreView, restoredTrackFocus(object(workspace)[`timeline/${activeCompositionId}/trackFocusMode`]) ?? {});
        const loop = object(workspace)[`timeline/${activeCompositionId}/loopPlayback`]; if (typeof loop === 'boolean') restoreView.loopPlayback = loop;
        timelineStore.setState(restoreView);
        if (object(workspace)['dock/layout']) getRepositoryStore('dock')?.setState({ layout: object(workspace)['dock/layout'] });

      }
      if (flashBoard) getRepositoryStore('flashboard')?.setState(flashBoard);
      installProjectDomains(project, documents, initialOpen);
    });
    updateInternalPosition((timelineStore.getState() as TimelineStore).playheadPosition);
    staged.activate();
    syncHistoryRehydratedTimelineRuntimeResources((timelineStore.getState() as TimelineStore).clips);
    // On initial open the candidate session is not installed yet. Source-bound reads
    // would return null and cache that miss; the lifecycle's ready hook hydrates it.
    if (!initialOpen) scheduleMediaSourceArtifactProjectionForClips((timelineStore.getState() as TimelineStore).clips);
    layerBuilder.invalidateCache(); renderHostPort.clearCaches();
    if (signal.aborted) throw new RepositoryError('cancelled', 'Project activation cancelled after runtime rebind');
    release(projection); renderHostPort.requestNewFrameRender();
    if (!initialOpen) startScheduledLinkedMediaConnection();
  } catch (error) {
    staged?.abandon();
    if (swapped) withRepositoryHydration(() => { for (const [domain, value] of priorStores) if (value) getRepositoryStore(domain)?.setState(value); });
    updateInternalPosition(timelineBefore.playheadPosition);
    syncHistoryRehydratedTimelineRuntimeResources(timelineBefore.clips);
    layerBuilder.invalidateCache(); renderHostPort.clearCaches(); release(previous);
    renderHostPort.requestNewFrameRender(); throw error;
  } finally { release(); }
}
/** Binding reads handles, fingerprints and probes durations; hundreds at once stall the media players. */
const MEDIA_BINDING_CONCURRENCY = 6;
async function mapBounded<T, R>(items: readonly T[], limit: number, map: (item: T) => Promise<R>): Promise<R[]> {
  const results = new Array<R>(items.length); let next = 0;
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (next < items.length) { const index = next++; results[index] = await map(items[index]); }
  }));
  return results;
}

/** Runtime reuse during same-session checkout is not durable proof or artifact authorization. */
export function sameEditorMediaSourceBinding(next: Record<string, unknown>, previous: Record<string, unknown>): boolean {
  const fields = ['id', 'sourcePath', 'projectPath', 'sourceRootId', 'sourceRelativePath', 'sourceSelection', 'linkedSources', 'externalOrigin', 'fileHash', 'fileSize', 'type'];
  return fields.every(field => JSON.stringify(next[field]) === JSON.stringify(previous[field]));
}
