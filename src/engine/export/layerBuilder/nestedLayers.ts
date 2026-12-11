import type { TimelineClip } from '../../../stores/timeline/types';
import type { Composition, MediaFile } from '../../../stores/mediaStore/types';
import { DEFAULT_TRANSFORM, MAX_NESTING_DEPTH } from '../../../stores/timeline/constants';
import {
  DEFAULT_TRANSITION_PLACEMENT,
  findActiveTransitionPlanForTrack,
  type ActiveTransitionPlan,
} from '../../../stores/timeline/editOperations/transitionPlanner';
import type { Layer } from '../../../types/layers';
import type { TimelineClipSource } from '../../../types';
import type { ParallelDecodeManager } from '../../ParallelDecodeManager';
import {
  createTransientTransitionComposition,
  getTransitionCompositionTime,
  hydrateTransitionCompositionTimeline,
  type TransitionCompositionSourceResolver,
} from '../../../services/layerBuilder/layerBuilderTransitionComposition';
import { createTransitionNestedCompositionLayers } from '../../../services/layerBuilder/transitionNestedCompositionLayer';
import { ProjectorTrackCollector } from '../../../services/projectorTrack/projectorTrackLayers';
import type { ExportClipStateLike } from './contracts';
import { buildNestedBaseLayer, getClipKeyframes } from './baseLayers';
import { buildFlockLayerSource } from '../../../services/layerBuilder/layerBuilderFlockLayers';
import { buildStrandsOverlayLayers } from '../../../services/layerBuilder/layerBuilderStrandsLayers';
import { nestedFlockSourceTime } from '../../../services/flock/time/flockTimeMapper';
import {
  buildGaussianSplatSource,
  buildLightSource,
  buildModelSource,
  buildMotionSource,
  getCompositionSize,
  getExportImageElement,
  getExportVideoElement,
} from './sourceLookup';
import { buildTextLikeLayer, isTextLikeClipSource } from './textLayers';
import { buildNestedVideoLayer } from './videoLayers';
import { createClipSpeedSource, resolveClipSourceTime, videoFrameSourceTime } from '../../../services/timeline/retime/clipRetime';
import { buildMotionAdjustmentLayerFromBase } from '../../../services/layerBuilder/layerBuilderMotionAdjustment';
import { bindTerrainLayer } from '../../../services/planarTracking/terrainLayerBindings';
import { resolveTimelineDataTracks } from '../../../stores/timeline/trackGroups/trackGroupEffectiveState';
import { resolveExportCompositionFeedback } from '../liveInputExport';

export interface ExportNestedMediaState {
  mediaFiles: MediaFile[];
  mediaCompositions: Composition[];
}

function createPlaceholderFile(name: string): File {
  return typeof File !== 'undefined'
    ? new File([], name || 'transition-comp')
    : ({} as File);
}

function matchesLinkedClipId(clipId: string, baseId: string): boolean {
  return clipId === baseId || clipId.startsWith(`${baseId}:`);
}

export function getNestedClipSourceTime(nestedClip: TimelineClip, nestedClipLocalTime: number): number {
  const sample = resolveClipSourceTime(nestedClip, nestedClipLocalTime,
    createClipSpeedSource(nestedClip, getClipKeyframes(nestedClip)));
  return nestedClip.source?.type === 'video' || (nestedClip.isComposition && nestedClip.source?.type !== 'audio')
    ? videoFrameSourceTime(sample) : sample.sourceTime;
}

function cloneTransform() {
  return structuredClone(DEFAULT_TRANSFORM);
}

function createExportTransitionSourceResolver(
  clipStates: Map<string, ExportClipStateLike>,
): TransitionCompositionSourceResolver {
  return (clip, runtimeClip): TimelineClipSource | null | undefined => {
    if (!runtimeClip?.source) return undefined;

    if (runtimeClip.source.type === 'video') {
      const clipState = clipStates.get(runtimeClip.id);
      const videoElement = getExportVideoElement(runtimeClip, clipStates);
      return {
        ...runtimeClip.source,
        type: 'video',
        mediaFileId: clip.mediaFileId || runtimeClip.source.mediaFileId || runtimeClip.mediaFileId,
        naturalDuration: clip.naturalDuration ?? runtimeClip.source.naturalDuration ?? runtimeClip.duration,
        ...(videoElement ? { videoElement } : {}),
        webCodecsPlayer: clipState?.webCodecsPlayer ?? runtimeClip.source.webCodecsPlayer,
      };
    }

    if (runtimeClip.source.type === 'image') {
      const imageElement = getExportImageElement(runtimeClip, clipStates);
      return {
        ...runtimeClip.source,
        type: 'image',
        mediaFileId: clip.mediaFileId || runtimeClip.source.mediaFileId || runtimeClip.mediaFileId,
        naturalDuration: clip.naturalDuration ?? runtimeClip.source.naturalDuration ?? runtimeClip.duration,
        ...(imageElement ? { imageElement } : {}),
      };
    }

    return undefined;
  };
}

function tagLinkedExportSourceClipIds(
  clips: TimelineClip[],
  activeTransition: ActiveTransitionPlan,
  composition: Composition,
): void {
  const link = composition.transitionComp;
  if (link?.kind !== 'transition-comp') return;

  for (const clip of clips as Array<TimelineClip & { exportSourceClipId?: string }>) {
    if (matchesLinkedClipId(clip.id, link.linkedOutgoingClipId)) {
      clip.exportSourceClipId = activeTransition.outgoingClip.id;
    } else if (matchesLinkedClipId(clip.id, link.linkedIncomingClipId)) {
      clip.exportSourceClipId = activeTransition.incomingClip.id;
    }
  }
}

/** The transition's export layers, top first (one per blend part). */
export function buildTransitionCompositionLayersForExport(params: {
  activeTransition: ActiveTransitionPlan;
  layerIndex: number;
  parentCompositionId: string;
  parentTime: number;
  layerIdPrefix: string;
  clipStates: Map<string, ExportClipStateLike>;
  parallelDecoder: ParallelDecodeManager | null;
  useParallelDecode: boolean;
  mediaFiles: MediaFile[];
  mediaCompositions: Composition[];
  outputWidth?: number;
  outputHeight?: number;
  frameRate?: number;
  depth?: number;
  parentTransformClips?: readonly TimelineClip[];
  parentTransformTimelineTime?: number;
}): Layer[] {
  const {
    activeTransition,
    layerIndex,
    parentCompositionId,
    parentTime,
    layerIdPrefix,
    clipStates,
    parallelDecoder,
    useParallelDecode,
    mediaFiles,
    mediaCompositions,
    outputWidth,
    outputHeight,
    frameRate,
    depth = 0,
    parentTransformClips,
    parentTransformTimelineTime,
  } = params;
  const transition = activeTransition.outgoingClip.transitionOut;
  const compositionId = transition?.compositionId;
  if (!transition || compositionId === parentCompositionId) return [];

  const mediaFileById = new Map(mediaFiles.map(file => [file.id, file]));
  const composition = compositionId
    ? mediaCompositions.find(candidate => candidate.id === compositionId)
    : createTransientTransitionComposition({
        activeTransition,
        parentCompositionId,
        width: outputWidth ?? 1920,
        height: outputHeight ?? 1080,
        frameRate: frameRate ?? 30,
        getMediaDuration: (mediaFileId) => mediaFileById.get(mediaFileId)?.duration,
        getClipKeyframes: clipId => {
          const sourceClip = [
            activeTransition.outgoingClip,
            activeTransition.incomingClip,
          ].find(candidate => candidate.id === clipId);
          return sourceClip ? getClipKeyframes(sourceClip) : undefined;
        },
      });
  if (!composition?.timelineData || composition.transitionComp?.kind !== 'transition-comp') return [];

  const compositionTime = getTransitionCompositionTime(activeTransition, composition, parentTime);
  const nestedTimeline = hydrateTransitionCompositionTimeline({
    composition,
    activeTransition,
    mediaFileById,
    resolveSource: createExportTransitionSourceResolver(clipStates),
  });
  tagLinkedExportSourceClipIds(nestedTimeline.clips, activeTransition, composition);

  const duration = Math.max(0.0001, composition.timelineData.duration ?? composition.duration);
  const syntheticClip: TimelineClip = {
    id: `transition-comp-export:${composition.id}`,
    trackId: activeTransition.outgoingClip.trackId,
    name: composition.name,
    file: createPlaceholderFile(composition.name),
    startTime: 0,
    duration,
    inPoint: 0,
    outPoint: duration,
    source: null,
    transform: cloneTransform(),
    effects: [],
    isComposition: true,
    compositionId: composition.id,
    nestedClips: nestedTimeline.clips,
    nestedTracks: resolveTimelineDataTracks(nestedTimeline),
    isLoading: false,
  };
  const nestedLayers = buildNestedLayersForExport(
    syntheticClip,
    compositionTime,
    parentTime,
    clipStates,
    parallelDecoder,
    useParallelDecode,
    mediaFiles,
    mediaCompositions,
    depth + 1,
    {
      clips: [...nestedTimeline.clips, ...(parentTransformClips ?? [])],
      timelineTime: parentTransformTimelineTime ?? parentTime,
    },
  );

  return createTransitionNestedCompositionLayers({
    transition,
    composition,
    compositionTime,
    nestedLayers,
    layerIndex,
    layerIdPrefix,
    sceneClips: nestedTimeline.clips,
    sceneTracks: nestedTimeline.tracks,
  });
}

export function buildNestedLayersForExport(
  clip: TimelineClip,
  nestedTime: number,
  mainTimelineTime: number,
  clipStates: Map<string, ExportClipStateLike>,
  parallelDecoder: ParallelDecodeManager | null,
  useParallelDecode: boolean,
  mediaFiles: MediaFile[],
  mediaCompositions: Composition[],
  depth: number = 0,
  parentTransformContext?: {
    clips: readonly TimelineClip[];
    timelineTime: number;
  },
): Layer[] {
  if (!clip.nestedClips || !clip.nestedTracks || depth >= MAX_NESTING_DEPTH) return [];

  const nestedVideoTracks = clip.nestedTracks.filter(t => t.type === 'video');
  const nestedAnyVideoSolo = nestedVideoTracks.some(t => t.solo);
  const composition = mediaCompositions.find((candidate) => candidate.id === clip.compositionId);
  const compositionSize = {
    width: composition?.width ?? 1920,
    height: composition?.height ?? 1080,
  };
  const layers: Layer[] = [];
  const projectors = new ProjectorTrackCollector();

  for (let i = 0; i < nestedVideoTracks.length; i++) {
    const nestedTrack = nestedVideoTracks[i];
    if (nestedTrack.visible === false) continue;
    if (nestedAnyVideoSolo && !nestedTrack.solo) continue;
    projectors.begin(nestedTrack, layers);

    const activeTransition = findActiveTransitionPlanForTrack({
      clips: clip.nestedClips,
      trackId: nestedTrack.id,
      time: nestedTime,
      placement: DEFAULT_TRANSITION_PLACEMENT,
      edgePolicy: 'hold',
      getMediaDuration: (mediaFileId) =>
        mediaFiles.find((file) => file.id === mediaFileId)?.duration,
    });
    if (activeTransition) {
      const transitionLayers = buildTransitionCompositionLayersForExport({
        activeTransition,
        layerIndex: i,
        parentCompositionId: clip.compositionId || clip.id,
        parentTime: nestedTime,
        layerIdPrefix: clip.compositionId || clip.id,
        clipStates,
        parallelDecoder,
        useParallelDecode,
        mediaFiles,
        mediaCompositions,
        depth,
        parentTransformClips: parentTransformContext?.clips ?? clip.nestedClips,
        parentTransformTimelineTime: parentTransformContext?.timelineTime ?? nestedTime,
      });
      layers.push(...transitionLayers);
      continue;
    }

    const nestedClip = clip.nestedClips.find(
      nc =>
        nc.trackId === nestedTrack.id &&
        nestedTime >= nc.startTime &&
        nestedTime < nc.startTime + nc.duration
    );

    if (!nestedClip) continue;

    const nestedClipLocalTime = nestedTime - nestedClip.startTime;
    const nestedLayer = buildNestedLayerForExport(
      nestedClip,
      nestedClipLocalTime,
      mainTimelineTime,
      clipStates,
      parallelDecoder,
      useParallelDecode,
      mediaFiles,
      mediaCompositions,
      depth,
      compositionSize,
      parentTransformContext ?? {
        clips: clip.nestedClips,
        timelineTime: nestedTime,
      },
    );
    // A Flocking effect on a nested image clip draws its swarm above the clip's image.
    const flockSource = nestedLayer && nestedClip.source?.type !== 'flock'
      ? buildFlockLayerSource(nestedClip, nestedFlockSourceTime(nestedClip, nestedClipLocalTime), getClipKeyframes(nestedClip), 'export')
      : null;
    if (nestedLayer) layers.push(...buildStrandsOverlayLayers(nestedLayer, nestedClip, nestedClipLocalTime, getClipKeyframes(nestedClip)));
    if (nestedLayer && flockSource) layers.push({ ...nestedLayer, id: `${nestedLayer.id}_flock`, source: flockSource, effects: [], is3D: true });
    if (nestedLayer) {
      layers.push(bindTerrainLayer(nestedLayer, nestedClip, clip.nestedClips, nestedTime));
    }
  }

  return projectors.finish(layers, { compositionId: clip.compositionId || clip.id, time: nestedTime,
    frameRate: composition?.frameRate, clips: clip.nestedClips });
}

function buildNestedLayerForExport(
  nestedClip: TimelineClip,
  nestedClipLocalTime: number,
  mainTimelineTime: number,
  clipStates: Map<string, ExportClipStateLike>,
  parallelDecoder: ParallelDecodeManager | null,
  useParallelDecode: boolean,
  mediaFiles: MediaFile[],
  mediaCompositions: Composition[],
  depth: number,
  compositionSize: { width: number; height: number },
  parentTransformContext: {
    clips: readonly TimelineClip[];
    timelineTime: number;
  },
): Layer | null {
  const baseLayer = buildNestedBaseLayer(nestedClip, nestedClipLocalTime, {
    ...parentTransformContext,
    compositionSize,
  });
  if (!baseLayer) return null;

  if (nestedClip.isComposition && nestedClip.nestedClips && nestedClip.nestedTracks) {
    const subCompTime = getNestedClipSourceTime(nestedClip, nestedClipLocalTime);
    const subLayers = buildNestedLayersForExport(
      nestedClip,
      subCompTime,
      mainTimelineTime,
      clipStates,
      parallelDecoder,
      useParallelDecode,
      mediaFiles,
      mediaCompositions,
      depth + 1,
    );

    if (subLayers.length === 0) {
      return null;
    }

    const { width, height } = getCompositionSize(nestedClip.compositionId);

    return {
      ...baseLayer,
      source: {
        type: 'image',
        nestedComposition: {
          compositionId: nestedClip.compositionId || nestedClip.id,
          layers: subLayers,
          width,
          height,
          frameRate: mediaCompositions.find(candidate => candidate.id === nestedClip.compositionId)?.frameRate ?? 30,
          currentTime: subCompTime,
          sceneClips: nestedClip.nestedClips,
          sceneTracks: nestedClip.nestedTracks,
        },
      },
    };
  }

  const exportVideo = getExportVideoElement(nestedClip, clipStates);
  if (nestedClip.source?.type === 'video') {
    const nestedClipTime = getNestedClipSourceTime(nestedClip, nestedClipLocalTime);
    return buildNestedVideoLayer(
      nestedClip,
      baseLayer,
      exportVideo,
      mainTimelineTime,
      clipStates,
      parallelDecoder,
      useParallelDecode,
      nestedClipTime,
      resolveExportCompositionFeedback(nestedClip, mediaFiles, mediaCompositions),
    );
  }

  if (nestedClip.source?.type === 'image') {
    const imageElement = getExportImageElement(nestedClip, clipStates);
    return imageElement
      ? {
          ...baseLayer,
          source: { type: 'image', imageElement },
        }
      : null;
  }

  if (nestedClip.source?.type === 'motion-shape') {
    const source = buildMotionSource(nestedClip, nestedClipLocalTime);
    return source
      ? {
          ...baseLayer,
          source,
        }
      : null;
  }

  if (nestedClip.source?.type === 'motion-adjustment') {
    return buildMotionAdjustmentLayerFromBase({
      clip: nestedClip,
      baseLayer,
      compositionSize,
      surface: 'export',
    });
  }

  if (nestedClip.source?.type === 'motion-null') {
    return null;
  }

  if (nestedClip.source?.type === 'flock') {
    const source = buildFlockLayerSource(nestedClip, nestedFlockSourceTime(nestedClip, nestedClipLocalTime), getClipKeyframes(nestedClip), 'export');
    return source ? { ...baseLayer, source, is3D: true } : null;
  }

  if (nestedClip.source?.type === 'model') {
    const nestedSourceTime = getNestedClipSourceTime(nestedClip, nestedClipLocalTime);
    return {
      ...baseLayer,
      source: buildModelSource(nestedClip, nestedSourceTime),
      is3D: true,
    };
  }

  if (nestedClip.source?.type === 'gaussian-splat') {
    return {
      ...baseLayer,
      source: buildGaussianSplatSource(nestedClip, nestedClipLocalTime),
      is3D: true,
    };
  }

  if (nestedClip.source?.type === 'light') {
    return {
      ...baseLayer,
      source: buildLightSource(nestedClip, nestedClipLocalTime, undefined, getClipKeyframes(nestedClip)),
      is3D: true,
    };
  }

  if (isTextLikeClipSource(nestedClip)) {
    return buildTextLikeLayer(
      nestedClip,
      nestedClipLocalTime,
      nestedClip.startTime + nestedClipLocalTime,
      baseLayer,
      { interpolateTextBounds: false },
    );
  }

  return null;
}
