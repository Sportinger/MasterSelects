import { TIMELINE_VIEW_FIELDS, restoredTrackFocus } from './timelineViewFields';
import type { MediaState } from '../../../../stores/mediaStore/types';
import type { TimelineStore } from '../../../../stores/timeline/types';
import { RepositoryError } from '../contracts';
import { getRepositoryStore, withRepositoryHydration } from './storeMutationBoundary';
import { flushEditorGesturePreviews, getEditorRepositorySession, getEditorRepositoryWorkspace, queueEditorRepositoryView } from './editorMutationRuntime';
import { holdEditorContentPublication, readEditorContentPublication } from './editorPublication';
import { stageEditorTimeline } from './editorTimelineRestore';
import { isExclusiveTimelineMutationLeaseActive, untilExclusiveTimelineMutationLeaseEnds } from '../../../../stores/timeline/exclusiveMutationLease';
import { playheadState, stopInternalPosition, updateInternalPosition } from '../../../layerBuilder/PlayheadState';
import { stopTimelineAudioPlayback } from '../../../audio/timelineAudioPlaybackStopper';
import { syncHistoryRehydratedTimelineRuntimeResources } from '../../../timeline/historyRuntimeRehydration';
import { layerBuilder } from '../../../layerBuilder';
import { renderHostPort } from '../../../render/renderHostPort';
import { Logger } from '../../../logger';
import { scheduleMediaSourceArtifactProjectionForClips } from '../../../mediaArtifacts/mediaSourceArtifacts';

const log = Logger.create('CompositionNavigation');

/** Tab navigation uses the installed content projection, without re-reading the project. */
export async function navigateEditorComposition(id: string | null): Promise<void> {
  const session = getEditorRepositorySession();
  if (!session) return;
  const mediaStore = getRepositoryStore('media'), timelineStore = getRepositoryStore('timeline');
  if (!mediaStore || !timelineStore) throw new RepositoryError('ownership', 'Editor stores are not initialized');
  const requested = mediaStore.getState() as MediaState;
  if (id === requested.activeCompositionId) return;
  if (id !== null && !requested.compositions.some(comp => comp.id === id)) throw new RepositoryError('ownership', 'Composition is not in the installed project');
  const publication = readEditorContentPublication();
  if ((timelineStore.getState() as TimelineStore).isExporting || isExclusiveTimelineMutationLeaseActive() || publication.blocked) {
    throw new RepositoryError('ownership', 'Cannot switch composition during content activation or export');
  }
  // An open gesture's live preview exists only in the timeline store this switch replaces: write it into
  // its transaction first (this also updates the composition's projection the snapshots below carry).
  flushEditorGesturePreviews('Composition switch');
  const media = mediaStore.getState() as MediaState, timeline = timelineStore.getState() as TimelineStore;
  const started = performance.now();
  const position = playheadState.isUsingInternalPosition ? playheadState.position : timeline.playheadPosition;
  if (media.activeCompositionId) {
    for (const [field, value] of Object.entries({ playheadPosition: position, zoom: timeline.zoom, scrollX: timeline.scrollX, videoScrollY: timeline.videoScrollY, audioScrollY: timeline.audioScrollY, trackFocusMode: timeline.trackFocusMode, ...(timeline.timelineSplitRatio === null ? {} : { timelineSplitRatio: timeline.timelineSplitRatio }) })) {
      queueEditorRepositoryView(`timeline/${media.activeCompositionId}/${field}`, value);
    }
  }
  const workspace = getEditorRepositoryWorkspace() as Record<string, unknown>;
  const view: Record<string, number> = { playheadPosition: 0, zoom: 50, scrollX: 0 };
  for (const field of TIMELINE_VIEW_FIELDS) {
    const value = workspace[`timeline/${id}/${field}`];
    if (typeof value === 'number' && Number.isFinite(value)) view[field] = value;
  }
  const release = holdEditorContentPublication();
  let staged: Awaited<ReturnType<typeof stageEditorTimeline>> | null = null;
  let swapped = false;
  const current = () => getEditorRepositorySession() === session;
  try {
    stopInternalPosition();
    withRepositoryHydration(stopTimelineAudioPlayback);
    const target = () => (mediaStore.getState() as MediaState).compositions.find(comp => comp.id === id);
    const stage = (composition: MediaState['compositions'][number] | undefined) => stageEditorTimeline(timeline, media, composition, new AbortController().signal, patch => {
      if (current() && (timelineStore.getState() as TimelineStore).timelineSessionId === staged?.state.timelineSessionId) {
        withRepositoryHydration(() => timelineStore.setState(patch));
      }
    }, () => timelineStore.getState() as TimelineStore);
    let composition = target();
    staged = await stage(composition);
    // A kernel operation that began meanwhile locks the stores. A swap it refuses could not be taken back either.
    await untilExclusiveTimelineMutationLeaseEnds();
    // An edit that ended meanwhile (a cancelled drag or tool) can have changed the composition that is about to show.
    while (current() && target() !== composition) {
      staged.abandon(); composition = target();
      staged = await stage(composition); await untilExclusiveTimelineMutationLeaseEnds();
    }
    if (!current()) throw new RepositoryError('cancelled', 'Project session changed during composition switch');
    swapped = true;
    withRepositoryHydration(() => {
      mediaStore.setState({ activeCompositionId: id });
      timelineStore.setState({ ...staged!.state, ...view, ...(restoredTrackFocus(workspace[`timeline/${id}/trackFocusMode`]) ?? {}), isDraggingPlayhead: false,
        clipAnimationPhase: 'idle', compositionSwitchSourceTracks: null, compositionSwitchTargetTracks: null });
    });
    staged.activate();
    scheduleMediaSourceArtifactProjectionForClips((timelineStore.getState() as TimelineStore).clips);
    updateInternalPosition(view.playheadPosition);
    syncHistoryRehydratedTimelineRuntimeResources((timelineStore.getState() as TimelineStore).clips);
    layerBuilder.invalidateCache();
    renderHostPort.clearCaches();
    release(publication);
    renderHostPort.requestNewFrameRender();
    queueEditorRepositoryView('media/activeCompositionId', id);
    log.info('Composition switched', { compositionId: id, durationMs: Math.round(performance.now() - started) });
  } catch (error) {
    staged?.abandon();
    if (current()) {
      if (swapped) withRepositoryHydration(() => { mediaStore.setState(media); timelineStore.setState(timeline); });
      updateInternalPosition(position);
      syncHistoryRehydratedTimelineRuntimeResources(timeline.clips);
      layerBuilder.invalidateCache();
      renderHostPort.clearCaches();
      release(publication);
      renderHostPort.requestNewFrameRender();
    }
    throw error;
  } finally { release(); }
}
