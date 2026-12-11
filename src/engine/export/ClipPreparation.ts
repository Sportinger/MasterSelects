// Clip preparation and initialization for export

import { Logger } from '../../services/logger';
import type { TimelineClip } from '../../stores/timeline/types';
import type { Composition, MediaFile } from '../../stores/mediaStore/types';
import type { ExportSettings, ExportClipState, ExportMode } from './types';
import { useTimelineStore } from '../../stores/timeline';
import { useMediaStore } from '../../stores/mediaStore';
import { ParallelDecodeManager } from '../ParallelDecodeManager';
import { vectorAnimationRuntimeManager } from '../../services/vectorAnimation/VectorAnimationRuntimeManager';
import { isVectorAnimationSourceType } from '../../types/vectorAnimation';
import { getExportRunOwnerId } from '../../services/timeline/exportRuntimeReporting';
import { cleanupExportMode } from './clipPreparation/cleanup';
import { initializeFastMode } from './clipPreparation/fastMode';
import { prepareImageClipsForExport } from './clipPreparation/mediaElements';
import { initializePreciseMode } from './clipPreparation/preciseMode';
import { loadClipFileData } from './clipPreparation/sourceResolution';
import { hasLiveInputClip } from './liveInputExport';
import { collectBakedTransitionPreparationClips } from './clipPreparation/bakedTransitionClips';
import { collectClipsVisibleInExportRange, visibleVideoTrackIds } from './exportRangeClips';

const log = Logger.create('ClipPreparation');

export type { ExportClipState, ExportMode } from './types';
export { cleanupExportMode, loadClipFileData };

export interface ClipPreparationModeResult {
  clipStates: Map<string, ExportClipState>;
  parallelDecoder: ParallelDecodeManager | null;
  useParallelDecode: boolean;
  exportMode: ExportMode;
}

export interface ClipPreparationResult extends ClipPreparationModeResult {
  mediaFiles: MediaFile[];
  mediaCompositions: Composition[];
}

/**
 * Prepare all video clips for export based on export mode.
 * FAST mode: WebCodecs with MP4Box parsing - strict decoder path, no HTML fallback
 * PRECISE mode: explicit HTMLVideoElement seeking - frame-accurate but slower
 */
export async function prepareClipsForExport(
  settings: ExportSettings,
  exportMode: ExportMode,
  exportRunId?: string
): Promise<ClipPreparationResult> {
  const endPrepare = log.time('prepareClipsForExport TOTAL');
  const { clips, tracks, clipKeyframes } = useTimelineStore.getState();
  const mediaState = useMediaStore.getState();
  const mediaFiles = mediaState.files;
  const mediaCompositions = mediaState.compositions;
  const startTime = settings.startTime;
  const endTime = settings.endTime;
  const withMedia = (result: ClipPreparationModeResult): ClipPreparationResult => ({
    ...result,
    mediaFiles,
    mediaCompositions,
  });

  const clipStates = new Map<string, ExportClipState>();

  // Clips that draw anywhere in the range, including transition participants whose own
  // span lies outside it: a range starting mid-transition still draws the outgoing clip.
  const videoClips = collectClipsVisibleInExportRange({
    clips,
    trackIds: visibleVideoTrackIds(tracks),
    mediaFiles,
    startTime,
    endTime,
  });
  const bakedTransitionClips = collectBakedTransitionPreparationClips({
    clips,
    tracks,
    mediaFiles,
    mediaCompositions,
    rangeStart: startTime,
    rangeEnd: endTime,
  });
  const preparationVideoClips = [...videoClips, ...bakedTransitionClips];
  const effectiveExportMode: ExportMode = hasLiveInputClip(videoClips)
    ? 'precise'
    : exportMode;

  const vectorAnimationClips: TimelineClip[] = [];
  for (const clip of videoClips) {
    if (isVectorAnimationSourceType(clip.source?.type)) {
      vectorAnimationClips.push(clip);
    }
    if (clip.isComposition && clip.nestedClips?.length) {
      for (const nestedClip of clip.nestedClips) {
        if (isVectorAnimationSourceType(nestedClip.source?.type)) {
          vectorAnimationClips.push(nestedClip);
        }
      }
    }
  }

  if (vectorAnimationClips.length > 0) {
    await Promise.all(vectorAnimationClips.map(async (clip) => {
      if (!clip.file) {
        return;
      }
      await vectorAnimationRuntimeManager.prepareClipSource(
        clip,
        clip.file,
        exportRunId
          ? {
              policyId: 'export',
              ownerId: getExportRunOwnerId(exportRunId),
              ownerType: 'export',
              resourceId: `export:${exportRunId}:clip:${clip.id}:vector-canvas`,
              imageId: `export:${exportRunId}:clip:${clip.id}:vector-canvas`,
              label: 'Export vector runtime canvas',
              tags: ['export', 'clip-state', 'vector-animation', clip.source?.type ?? 'vector'],
            }
          : undefined,
      );
    }));
  }

  // Images the range draws directly fail the export before encoding when they cannot be prepared.
  const anyVideoSolo = tracks.some(track => track.type === 'video' && track.solo);
  const soloTrackIds = new Set(tracks.filter(track => track.solo).map(track => track.id));
  const requiredImageClipIds = new Set(videoClips
    .filter(clip => clip.source?.type === 'image' && !clip.source.imageElement && (!anyVideoSolo || soloTrackIds.has(clip.trackId)))
    .map(clip => clip.id));
  try {
    await prepareImageClipsForExport(videoClips, mediaFiles, clipStates, exportRunId, requiredImageClipIds);
  } catch (error) {
    cleanupExportMode(clipStates, null);
    endPrepare();
    throw error;
  }

  if (effectiveExportMode !== exportMode) {
    log.info('Live Input detected: using real-time PRECISE export');
  }
  log.info(`Preparing ${preparationVideoClips.length} video clips for ${effectiveExportMode.toUpperCase()} export...`);

  if (effectiveExportMode === 'precise') {
    try {
      const result = await initializePreciseMode(preparationVideoClips, clipStates, mediaFiles, {
        startTime,
        endTime,
        hasAnimatedSpeed: (clip) => clipKeyframes.get(clip.id)
          ?.some((keyframe) => keyframe.property === 'speed') ?? false,
      }, exportRunId);
      endPrepare();
      return withMedia(result);
    } catch (error) {
      cleanupExportMode(clipStates, null);
      endPrepare();
      throw error;
    }
  }

  try {
    return withMedia(await initializeFastMode(
      preparationVideoClips,
      mediaFiles,
      startTime,
      endTime,
      clipStates,
      settings.fps,
      exportRunId,
      endPrepare
    ));
  } catch (e) {
    cleanupExportMode(clipStates, null);
    endPrepare();
    throw e;
  }
}
