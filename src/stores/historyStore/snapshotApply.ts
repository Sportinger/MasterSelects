import { clearAINodeRuntimeCache } from '../../services/nodeGraph/aiNodeRuntime';
import { stopTimelineAudioPlayback } from '../../services/audio/timelineAudioPlaybackStopper';
import {
  rehydrateHistoryGeneratedTimelineRuntimes,
  syncHistoryRehydratedTimelineRuntimeResources,
} from '../../services/timeline/historyRuntimeRehydration';
import type { Keyframe } from '../../types/keyframes';
import { keepTrackViewFields } from '../../services/project/repository/domains/trackViewFields';
import { withoutHistoryViewFields } from './historyViewState';
import { createHistoryTimelineRestoreState } from '../timeline/historyTimelineRestoreState';
import type { HistoryStoreRefs, StateSnapshot, TimelineStoreState } from './historyStoreTypes';
import {
  cloneClipForHistory,
  cloneCompositionForHistory,
  cloneMasterAudioState,
  cloneMediaFileForHistory,
  cloneTrackForHistory,
  deepClone,
} from './snapshotCloning';
import { flashBoardMediaBridge } from '../../services/flashboard/FlashBoardMediaBridge';
import { Logger } from '../../services/logger';
import { sanitizeTimelineParentRestoreTree } from '../../services/motionDesign/structure/timelineParentRestoreAdapter';
import { cloneTrackingAssets } from '../trackingStore';
import { useDocumentsStore } from '../documentsStore';

const log = Logger.create('HistorySnapshotApply');

export interface ApplyHistorySnapshotOptions {
  afterApply?: () => void;
  onTimelineEditStateRestored?: (diagnostics: unknown) => void;
}

export function applyHistorySnapshot(
  snapshot: StateSnapshot | null | undefined,
  refs: HistoryStoreRefs,
  options: ApplyHistorySnapshotOptions = {}
): void {
  if (!snapshot) return;
  if (snapshot.documents) useDocumentsStore.getState().hydrate(snapshot.documents);

  // Apply timeline state (including layers)
  if (refs.setTimelineState && refs.getTimelineState) {
    const currentTimeline = refs.getTimelineState();
    let timelineState: Partial<TimelineStoreState>;

    if (snapshot.timelineEditState) {
      const restored = createHistoryTimelineRestoreState(snapshot.timelineEditState, currentTimeline);
      timelineState = restored.state;
      options.onTimelineEditStateRestored?.(restored.diagnostics);
    } else {
      // Preserve source references for layers (filter out undefined entries from snapshots)
      const restoredLayers = (snapshot.timeline.layers || []).filter(Boolean).map((layer) => {
        const currentLayer = (currentTimeline.layers || []).find((l) => l?.id === layer.id);
        return {
          ...deepClone(layer),
          source: currentLayer?.source || layer.source,
        };
      });

      // Convert plain object back to Map<string, Keyframe[]>
      const restoredKeyframes = new Map<string, Keyframe[]>();
      if (snapshot.timeline.clipKeyframes) {
        for (const [clipId, kfs] of Object.entries(snapshot.timeline.clipKeyframes)) {
          restoredKeyframes.set(clipId, deepClone(kfs));
        }
      }

      timelineState = {
        sharedSceneGraphs: deepClone(snapshot.timeline.sharedSceneGraphs),
        compositionGraph: deepClone(snapshot.timeline.compositionGraph),
        clips: snapshot.timeline.clips.map(cloneClipForHistory),
        tracks: snapshot.timeline.tracks.map(cloneTrackForHistory),
        trackGroups: deepClone(snapshot.timeline.trackGroups || []),
        selectedClipIds: new Set(snapshot.timeline.selectedClipIds || []),
        zoom: snapshot.timeline.zoom,
        scrollX: snapshot.timeline.scrollX,
        layers: restoredLayers,
        selectedLayerId: snapshot.timeline.selectedLayerId,
        clipKeyframes: restoredKeyframes,
        markers: deepClone(snapshot.timeline.markers || []),
      };

      // Absent on history entries captured before #299 — leave the live tempo
      // map alone rather than clobbering it with undefined.
      if (snapshot.timeline.tempoMap) {
        timelineState.tempoMap = deepClone(snapshot.timeline.tempoMap);
      }
    }

    if ('masterAudioState' in currentTimeline || snapshot.timeline.masterAudioState !== undefined) {
      timelineState.masterAudioState = snapshot.timelineEditState
        ? cloneMasterAudioState(snapshot.timelineEditState.timeline.masterAudioState)
        : cloneMasterAudioState(snapshot.timeline.masterAudioState);
    }

    const currentMedia = refs.getMediaState?.();
    const activeCompositionId = currentMedia?.activeCompositionId;
    const activeComposition = snapshot.media.compositions.find(
      (composition) => composition.id === activeCompositionId,
    ) ?? currentMedia?.compositions.find(
      (composition) => composition.id === currentMedia.activeCompositionId,
    );
    if (timelineState.clips) {
      timelineState.clips = rehydrateHistoryGeneratedTimelineRuntimes(
        timelineState.clips,
        activeComposition
          ? { width: activeComposition.width, height: activeComposition.height }
          : undefined,
      );
      const parentRestore = sanitizeTimelineParentRestoreTree(
        activeCompositionId ?? 'timeline:active',
        timelineState.clips,
      );
      timelineState.clips = parentRestore.clips;
      if (parentRestore.diagnostics.length > 0) {
        log.warn('Sanitized invalid Motion parent relationships during history restore', {
          failures: parentRestore.diagnostics.map((item) => ({
            compositionId: item.compositionId,
            clipPath: item.clipPath,
            code: item.failure.code,
            clipIds: item.failure.clipIds,
          })),
        });
      }
    }

    // Selection is view state, but restoring it with an edit keeps graph and
    // viewport keyframe authoring coherent across undo/redo. Old persisted
    // history entries do not contain this field, so leave their live selection
    // untouched. Drop IDs whose keyframes no longer exist after the restore.
    if (snapshot.timeline.selectedKeyframeIds !== undefined) {
      const restoredKeyframes = timelineState.clipKeyframes ?? currentTimeline.clipKeyframes;
      const restoredKeyframeIds = new Set<string>();
      restoredKeyframes?.forEach((keyframes) => {
        keyframes.forEach((keyframe) => restoredKeyframeIds.add(keyframe.id));
      });
      timelineState.selectedKeyframeIds = new Set(
        snapshot.timeline.selectedKeyframeIds.filter((id) => restoredKeyframeIds.has(id)),
      );
    }

    // View state stays as the user has it now (historyViewState.ts): track heights, zoom and scroll.
    if (timelineState.tracks) timelineState.tracks = keepTrackViewFields(timelineState.tracks, currentTimeline.tracks);
    timelineState = withoutHistoryViewFields('timeline', timelineState);

    stopTimelineAudioPlayback();
    clearAINodeRuntimeCache();
    refs.setTimelineState(timelineState);
    syncHistoryRehydratedTimelineRuntimeResources(timelineState.clips ?? []);
  }

  // Apply media state (preserve file references)
  if (refs.setMediaState && refs.getMediaState) {
    const currentMedia = refs.getMediaState();
    const restoredFiles = (snapshot.media.files || []).filter(Boolean).map((file) => {
      const currentFile = (currentMedia.files || []).find((f) => f?.id === file.id);
      const clonedFile = cloneMediaFileForHistory(file);
      return {
        ...clonedFile,
        file: currentFile?.file || file.file, // Preserve File reference
        // The source loudness arrives in the background and is no undo step: Undo must not drop it.
        ...(currentFile?.audioAnalysisRefs?.loudnessEnvelopeId ? { audioAnalysisRefs: {
          ...clonedFile.audioAnalysisRefs, loudnessEnvelopeId: currentFile.audioAnalysisRefs.loudnessEnvelopeId } } : {}),
        url: currentFile?.url || clonedFile.url || '',
        thumbnailUrl: currentFile?.thumbnailUrl || clonedFile.thumbnailUrl,
        proxyVideoUrl: currentFile?.proxyVideoUrl || clonedFile.proxyVideoUrl,
      };
    });

    refs.setMediaState(withoutHistoryViewFields('media', {
      files: restoredFiles,
      compositions: snapshot.media.compositions.map(cloneCompositionForHistory),
      folders: deepClone(snapshot.media.folders),
      selectedIds: [...snapshot.media.selectedIds],
      expandedFolderIds: [...snapshot.media.expandedFolderIds],
      textItems: deepClone(snapshot.media.textItems || []),
      solidItems: deepClone(snapshot.media.solidItems || []),
      mathSceneItems: deepClone(snapshot.media.mathSceneItems || []),
      motionShapeItems: deepClone(snapshot.media.motionShapeItems || []),
      signalAssets: deepClone(snapshot.media.signalAssets || []),
      signalArtifacts: deepClone(snapshot.media.signalArtifacts || []),
      signalGraphs: deepClone(snapshot.media.signalGraphs || []),
      signalOperators: deepClone(snapshot.media.signalOperators || []),
    }));
  }

  // The dock layout is view state only: Undo leaves the panels where they are.
  const dock = withoutHistoryViewFields('dock', snapshot.dock.layout ? { layout: deepClone(snapshot.dock.layout) } : {});
  if (refs.setDockState && Object.keys(dock).length) refs.setDockState(dock);

  // The prompt draft is view state: a typed prompt never disappears through Undo on the timeline.
  if (refs.setFlashBoardState) {
    refs.setFlashBoardState(withoutHistoryViewFields('flashboard', {
      activeGenerationRecords: deepClone(snapshot.flashboard?.activeGenerationRecords || []),
      selectedActiveGenerationRecordIds: [],
    }));
  }

  flashBoardMediaBridge.hydrateMetadata(
    deepClone(snapshot.flashboard?.generationMetadataByMediaId || {})
  );

  if (refs.setStoryboardState && snapshot.storyboard) {
    refs.setStoryboardState(deepClone(snapshot.storyboard));
  }

  if (refs.setTrackingState && snapshot.tracking) {
    refs.setTrackingState({
      assets: cloneTrackingAssets(snapshot.tracking.assets),
      selectedAssetId: snapshot.tracking.selectedAssetId,
    });
  }

  // Export settings are content; the chosen preset and batch job are view state and stay.
  if (refs.setExportState && snapshot.export) {
    const restored = withoutHistoryViewFields('export', deepClone(snapshot.export));
    const liveJobId = refs.getExportState?.().batch?.selectedJobId;
    // A job that Undo removed cannot stay selected.
    if (restored.batch && liveJobId !== undefined && (liveJobId === null || restored.batch.jobs?.some(job => job.id === liveJobId))) {
      restored.batch = { ...restored.batch, selectedJobId: liveJobId };
    }
    refs.setExportState(restored);
  }

  // Rebuild the preview from the restored state. Without this, restoring deleted
  // clips (or any layer-affecting undo/redo) leaves the canvas showing the old
  // frame until the next interaction.
  options.afterApply?.();
}
