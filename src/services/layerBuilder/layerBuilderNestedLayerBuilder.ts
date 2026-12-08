import { ProjectorTrackCollector } from '../projectorTrack/projectorTrackLayers';
import type { Layer } from '../../types/layers';
import type { TimelineClip } from '../../types/timeline';
import { MAX_NESTING_DEPTH } from '../../stores/timeline/constants';
import { Logger } from '../logger';
import { getClipTimeInfo } from './FrameContext';
import { buildNestedImageSourceLayer, getLayerBuilderRenderableImageElement } from './layerBuilder2dSources';
import { buildNestedLayerBuilder3dSourceLayer } from './layerBuilder3dLayers';
import { buildNestedLayerBuilderCanvasBackedSourceLayer } from './layerBuilderCanvasSources';
import type { LayerBuilderProxyFrames } from './layerBuilderProxyFrames';
import {
  buildNestedCompositionSourceLayer,
  buildNestedLayerBase,
  buildNestedMotionSourceLayer,
  evaluateLiveMappedClipTransform,
  getNestedClipKeyframes,
  getNestedClipSourceTime,
} from './layerBuilderNestedLayers';
import { getLayerBuilderVideoSourceDebugInfo } from './layerBuilderVideoSources';
import type { FrameContext } from './types';
import { buildLayerBuilderNestedTransitionLayers } from './layerBuilderNestedTransitionLayer';
import {
  buildLayerBuilderNestedCompositionLayer,
  type BuildNestedCompLayerParams,
} from './layerBuilderNestedCompositionLayer';
import { buildMotionAdjustmentLayerFromBase } from './layerBuilderMotionAdjustment';
import {
  getNestedClipContinuityKey,
  getNestedPreviewRootTrackKey,
  getNestedPreviewTrackKey,
  type NestedPreviewContinuationResolver,
} from './nestedPreviewContinuity';
import { buildNestedVideoSourceLayer } from './layerBuilderNestedVideoSource';
import { bindTerrainLayer } from '../planarTracking/terrainLayerBindings';
import { buildNestedFlockOverlayLayer, buildNestedLayerBuilderFlockLayer } from './layerBuilderFlockLayers';
import { buildStrandsOverlayLayers } from './layerBuilderStrandsLayers';
import { applyCompositionContentTiming, getCompositionContentTiming } from './freeRunLayerTiming';
import { buildSlotOutputLayers, isSlotOutputClip } from '../layerPlayback/slotOutput';

const log = Logger.create('LayerBuilderNestedLayers');

type BuildNestedLayersParams = {
  clip: TimelineClip;
  clipTime: number;
  ctx: FrameContext;
  proxyFrames: LayerBuilderProxyFrames;
  depth?: number;
  parentTransformClips?: readonly TimelineClip[];
  parentTransformTimelineTime?: number;
  previewContinuationResolver?: NestedPreviewContinuationResolver;
  previewTrackKey?: string;
};

function buildNestedClipLayer(
  nestedClip: TimelineClip,
  nestedClipLocalTime: number,
  params: BuildNestedLayersParams,
): Layer | null {
  const { ctx, proxyFrames, depth = 0 } = params;
  const nestedLayerBase = buildNestedLayerBase(nestedClip, nestedClipLocalTime, {
    clips: params.parentTransformClips ?? params.clip.nestedClips ?? [],
    timelineTime: params.parentTransformTimelineTime ?? params.clipTime,
    // A transient transition composition is not stored; it takes the active size.
    compositionSize: ctx.compositionById.get(params.clip.compositionId ?? '')
      ?? ctx.compositionById.get(ctx.activeCompId),
  });
  if (!nestedLayerBase) return null;
  const { baseLayer, keyframes } = nestedLayerBase;
  const parentTrackKey = params.previewTrackKey ?? getNestedPreviewRootTrackKey(params.clip);
  const trackKey = getNestedPreviewTrackKey(parentTrackKey, params.clip, nestedClip);
  const continuityKey = getNestedClipContinuityKey(params.clip, nestedClip);
  let nestedCanvasLayer: Layer | null = null;
  let nested3dLayer: Layer | null = null;

  if (nestedClip.isComposition && (nestedClip.nestedClips?.length || isSlotOutputClip(nestedClip, ctx))) { // slot output: also without clips
    const { time: subCompTime, ctx: subCompCtx } = getCompositionContentTiming(
      nestedClip, ctx, getNestedClipSourceTime(nestedClip, nestedClipLocalTime));
    const subLayers = buildLayerBuilderNestedLayers({
      clip: nestedClip,
      clipTime: subCompTime,
      ctx: subCompCtx,
      proxyFrames,
      depth: depth + 1,
      previewContinuationResolver: params.previewContinuationResolver,
      previewTrackKey: trackKey,
    });
    if (subLayers.length === 0) return null;

    return buildNestedCompositionSourceLayer(baseLayer, nestedClip, subCompTime, subLayers, ctx);
  }

  if (nestedClip.isLoading) {
    return null;
  }

  const nestedVideoLayer = buildNestedVideoSourceLayer({
    baseLayer,
    nestedClip,
    nestedClipTime: getNestedClipSourceTime(nestedClip, nestedClipLocalTime),
    ctx,
    proxyFrames,
    previewContinuationResolver: params.previewContinuationResolver,
    trackKey,
    continuityKey,
  });
  if (nestedVideoLayer !== undefined) return nestedVideoLayer;

  if (nestedClip.source?.type === 'image') {
    const imageElement = getLayerBuilderRenderableImageElement(nestedClip, ctx);
    return imageElement ? buildNestedImageSourceLayer(baseLayer, imageElement) : null;
  }

  if ((nestedCanvasLayer = buildNestedLayerBuilderCanvasBackedSourceLayer(baseLayer, nestedClip, nestedClipLocalTime, ctx))) {
    return nestedCanvasLayer;
  }

  if (nestedClip.source?.type === 'motion-shape' && nestedClip.motion?.kind === 'shape') {
    return buildNestedMotionSourceLayer(baseLayer, nestedClip, keyframes, nestedClipLocalTime);
  }

  if (nestedClip.source?.type === 'motion-adjustment') {
    const composition = ctx.compositionById.get(params.clip.compositionId || '');
    return buildMotionAdjustmentLayerFromBase({
      clip: nestedClip,
      baseLayer,
      compositionSize: {
        width: composition?.width ?? 1920,
        height: composition?.height ?? 1080,
      },
      surface: 'nested-preview',
    });
  }

  if (nestedClip.source?.type === 'motion-null') {
    return null;
  }

  if (nestedClip.source?.type === 'flock') return buildNestedLayerBuilderFlockLayer(baseLayer, nestedClip, nestedClipLocalTime, keyframes);
  if ((nested3dLayer = buildNestedLayerBuilder3dSourceLayer(baseLayer, nestedClip, nestedClipLocalTime, ctx))) {
    return nested3dLayer;
  }

  return null;
}

export function buildLayerBuilderNestedLayers(params: BuildNestedLayersParams): Layer[] {
  const { clip, clipTime, ctx, depth = 0 } = params;
  if (depth >= MAX_NESTING_DEPTH) return [];
  // A slot-output composition shows the live slot program (layerPlayback/slotOutput.ts).
  const slotProgramLayers = buildSlotOutputLayers(clip, ctx, params.proxyFrames);
  if (slotProgramLayers) return slotProgramLayers;
  if (!clip.nestedClips || !clip.nestedTracks) return [];

  const nestedVideoTracks = clip.nestedTracks.filter(t => t.type === 'video' && t.visible !== false);
  const layers: Layer[] = [];
  const projectors = new ProjectorTrackCollector();

  for (let i = 0; i < nestedVideoTracks.length; i++) {
    const nestedTrack = nestedVideoTracks[i];
    projectors.begin(nestedTrack, layers);
    const transitionLayers = buildLayerBuilderNestedTransitionLayers({
      parentClip: clip,
      nestedTrack,
      layerIndex: i,
      clipTime,
      ctx,
    });
    if (transitionLayers) {
      layers.push(...transitionLayers);
      continue;
    }

    const nestedClip = clip.nestedClips.find(
      nc =>
        nc.trackId === nestedTrack.id &&
        clipTime >= nc.startTime &&
        clipTime < nc.startTime + nc.duration,
    );

    if (!nestedClip) {
      const clipsOnTrack = clip.nestedClips.filter(nc => nc.trackId === nestedTrack.id);
      if (clipsOnTrack.length > 0) {
        log.debug('No active clip on track at time', {
          trackId: nestedTrack.id,
          clipTime,
          clipsOnTrack: clipsOnTrack.map(nc => ({
            name: nc.name,
            startTime: nc.startTime,
            endTime: nc.startTime + nc.duration,
          })),
        });
      }
      continue;
    }

    const nestedLocalTime = clipTime - nestedClip.startTime;
    const nestedLayer = buildNestedClipLayer(nestedClip, nestedLocalTime, params);
    if (nestedLayer) layers.push(...buildStrandsOverlayLayers(nestedLayer, nestedClip, nestedLocalTime, getNestedClipKeyframes(nestedClip)));
    const flockOverlay = nestedLayer ? buildNestedFlockOverlayLayer(nestedLayer, nestedClip, nestedLocalTime, getNestedClipKeyframes(nestedClip)) : null;
    if (flockOverlay) layers.push(flockOverlay);
    if (nestedLayer) {
      layers.push(bindTerrainLayer(nestedLayer, nestedClip, clip.nestedClips, clipTime));
    } else {
      log.debug('Failed to build nested layer', {
        clipId: nestedClip.id,
        name: nestedClip.name,
        isLoading: nestedClip.isLoading,
        ...getLayerBuilderVideoSourceDebugInfo(nestedClip),
        hasImageElement: !!nestedClip.source?.imageElement,
      });
    }
  }

  return projectors.finish(layers, { compositionId: clip.compositionId || clip.id, time: clipTime,
    frameRate: ctx.compositionById.get(clip.compositionId || '')?.frameRate, clips: clip.nestedClips });
}

export function buildLayerBuilderNestedCompLayer(
  params: BuildNestedCompLayerParams & { previewContinuationResolver?: NestedPreviewContinuationResolver },
): Layer | null {
  const { clip, ctx } = params;
  const timeInfo = getClipTimeInfo(ctx, clip);
  const mappedEvaluation = evaluateLiveMappedClipTransform(clip, ctx, timeInfo.visualClipLocalTime);
  if (mappedEvaluation && !mappedEvaluation.ok) return null;
  const mappedAnimation = mappedEvaluation?.mappedAnimation;
  // The content follows a free-run clip's own clock; the clip itself stays on the timeline.
  const content = getCompositionContentTiming(clip, ctx, timeInfo.clipTime);
  const nestedLayers = buildLayerBuilderNestedLayers({
    clip,
    clipTime: content.time,
    ctx: content.ctx,
    proxyFrames: params.proxyFrames,
    previewContinuationResolver: params.previewContinuationResolver,
  });
  if (nestedLayers.length === 0) return null;

  return applyCompositionContentTiming(buildLayerBuilderNestedCompositionLayer({
    ...params,
    timeInfo,
    nestedLayers,
    mappedAnimation,
    transformOverride: mappedEvaluation?.transform,
  }), content);
}
