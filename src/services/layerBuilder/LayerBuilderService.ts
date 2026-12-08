import { sharedSceneOutputLayer } from './sharedSceneOutputLayer';
// LayerBuilderService orchestrates layer building and delegates audio/video synchronization.
import type { TimelineClip, Layer, VideoBakeRegion } from '../../types';
import type { FrameContext } from './types';
import { createFrameContext, getMediaFileForClip, isVideoTrackRenderVisible } from './FrameContext';
import { buildFreeRunAwareTrackLayers } from './freeRunLayerTiming';
import { LayerCache } from './LayerCache';
import { TransformCache } from './TransformCache';
import { VideoSyncManager } from './VideoSyncManager';
import { AudioTrackSyncManager } from './AudioTrackSyncManager';
import { layerPlaybackManager } from '../layerPlaybackManager';
import { renderHostPort } from '../render/renderHostPort';
import { Logger } from '../logger';
import { flags } from '../../engine/featureFlags';
import type { RuntimeFrameProvider } from '../mediaRuntime/types';
import { useTimelineStore } from '../../stores/timeline';
import { useMediaStore } from '../../stores/mediaStore';
import { isSlotGridPanelActive, slotPreviewShowsProgram } from '../../stores/slotGridPanelStore';
import { videoBakeProxyCache } from '../videoBakeProxyCache';
import { hydrateTimelineMediaWindow } from '../timeline/lazyMediaElements';
import { getNativeDecoderForTimelineClip } from '../timeline/nativeDecoderRuntimeRegistry';
import {
  buildLayerBuilderImageLayer,
  getLayerBuilderRenderableImageElement,
} from './layerBuilder2dSources';
import {
  buildLayerBuilderCanvasBackedLayer,
  syncLayerBuilderCanvasRuntimeSources,
} from './layerBuilderCanvasSources';
import { LayerBuilderProxyFrames } from './layerBuilderProxyFrames';
import {
  getLayerBuilderVideoSourceDebugInfo,
  hasLayerBuilderRenderableVideoSource,
  pauseLayerBuilderVideoSource,
  selectLayerBuilderPausedVisualProvider,
} from './layerBuilderVideoSources';
import { buildLayerBuilderNativeDecoderLayer, buildLayerBuilderVideoLayer } from './layerBuilderVideoLayers';
import { prewarmGaussianSplatClips } from './layerBuilder3dSources';
import {
  buildLayerBuilderGaussianSplatLayer,
  buildLayerBuilderModelLayer,
} from './layerBuilder3dLayers';
import { buildLayerBuilderLightLayer } from './layerBuilderLightLayer';
import {
  applyLayerBuilderAINodesToLayer,
  applyLayerBuilderMaskEditPreview,
  withLayerBuilderMaskProperties,
} from './layerBuilderLayerPostProcessing';
import { buildLayerBuilderMotionShapeLayer } from './layerBuilderMotionLayers';
import { buildLayerBuilderFlockLayer } from './layerBuilderFlockLayers';
import { buildLayerBuilderStrandsLayers } from './layerBuilderStrandsLayers';
import { buildLayerBuilderMotionAdjustmentLayer } from './layerBuilderMotionAdjustment';
import { buildLayerBuilderNestedCompLayer } from './layerBuilderNestedLayerBuilder';
import {
  DEFAULT_TRANSITION_PLACEMENT,
  findActiveTransitionPlanForTrack,
  type ActiveTransitionPlan,
} from '../../stores/timeline/editOperations/transitionPlanner';
import { ensureTransitionCompositionsForActiveTimeline } from '../../stores/timeline/editOperations/transitionCompositionMaintenance';
import { buildLayerBuilderTransitionCompositionLayers } from './layerBuilderTransitionComposition';
import { bindTerrainLayer } from '../planarTracking/terrainLayerBindings';
import { ProjectorTrackCollector } from '../projectorTrack/projectorTrackLayers';
import { clipsContainSlotOutput, isSlotOutputClip } from '../layerPlayback/slotOutput';
const log = Logger.create('LayerBuilder');
/**
 * LayerBuilderService - Builds render layers from timeline state
 * Optimized with caching, memoization, and object reuse
 */
export class LayerBuilderService {
  // Sub-modules
  private layerCache = new LayerCache();
  private transformCache = new TransformCache();
  private videoSyncManager = new VideoSyncManager();
  private audioTrackSyncManager = new AudioTrackSyncManager();
  private proxyFrames = new LayerBuilderProxyFrames();

  // Lookahead preloading
  private lastSplatLookaheadTime = 0;

  constructor() {
    void this.getPausedVisualProvider;
  }

  private hasRenderableVideoSource(
    source: TimelineClip['source'] | undefined,
    clip?: TimelineClip,
    ctx?: FrameContext,
  ): boolean {
    return hasLayerBuilderRenderableVideoSource(
      source,
      clip,
      clip && ctx ? getMediaFileForClip(ctx, clip) : undefined,
    );
  }

  private getPausedVisualProvider(
    source: TimelineClip['source'],
    runtimeProvider: RuntimeFrameProvider | null,
    targetTime: number,
    options?: { preferFreshRuntime?: boolean }
  ) {
    return selectLayerBuilderPausedVisualProvider(source, runtimeProvider, targetTime, options);
  }

  /**
   * Invalidate all caches (layer cache and transform cache)
   */
  invalidateCache(): void {
    this.layerCache.invalidate();
    this.transformCache.clear();
    this.proxyFrames.clear();
  }

  /**
   * Capture the store-backed context for one producer frame. When an exact
   * playhead is supplied, the advancing playback clock is not sampled again.
   */
  captureFrameContext(playheadPosition?: number): FrameContext {
    const repairedTransitionComps = ensureTransitionCompositionsForActiveTimeline(
      useTimelineStore.setState,
      useTimelineStore.getState,
    );
    if (repairedTransitionComps) {
      this.invalidateCache();
    }

    return createFrameContext(playheadPosition);
  }

  /**
   * Build layers for the current frame.
   * Main entry point - called from render loop.
   */
  buildLayersFromStore(frameContext?: FrameContext): Layer[] {
    // The render producer passes one captured context through video sync, layer
    // evaluation, and presentation. Legacy callers still get an atomic capture.
    const ctx = frameContext ?? this.captureFrameContext();
    hydrateTimelineMediaWindow(ctx);
    syncLayerBuilderCanvasRuntimeSources(ctx);
    const { activeLayerSlots = {}, activeCompositionId } = useMediaStore.getState();
    const slotGridActive = isSlotGridPanelActive();
    const hasActiveLayerSlots = Object.keys(activeLayerSlots).length > 0 || layerPlaybackManager.hasActiveLayers();
    const activeCompIsInProgram = activeCompositionId != null &&
      Object.values(activeLayerSlots).some((compositionId) => compositionId === activeCompositionId);
    // A composition nesting a slot output (stage screens) shows the slot program inside, none on top.
    const activeCompShowsSlotOutput = hasActiveLayerSlots && clipsContainSlotOutput(ctx.clips, ctx.compositionById);
    // Live slot triggering: in the slot view every layer plays its own clock, also the
    // one whose composition is open in the editor (one renderer, one crossfade path).
    const renderSlotProgramOnly =
      slotGridActive &&
      hasActiveLayerSlots && slotPreviewShowsProgram(activeCompShowsSlotOutput) && // Slot Grid bar "Preview"
      (flags.useLiveSlotTrigger || !activeCompIsInProgram);

    // No active editor composition → no primary layers to build
    // (all active comps are background layers managed by layerPlaybackManager)
    const hasActiveComp = activeCompositionId != null;
    const hasStandaloneTimelineContent = ctx.clips.length > 0;
    if (renderSlotProgramOnly) {
      this.layerCache.invalidate();
      return this.mergeBackgroundLayers([], ctx);
    }

    if (!hasActiveComp && !hasStandaloneTimelineContent) {
      this.layerCache.invalidate();
      return this.mergeBackgroundLayers([], ctx);
    }

    this.lastSplatLookaheadTime = prewarmGaussianSplatClips(ctx, this.lastSplatLookaheadTime);

    const bakedLayer = this.buildActiveCompositionVideoBakeLayer(ctx);
    if (bakedLayer) {
      this.layerCache.invalidate();
      return this.mergeBackgroundLayers([bakedLayer], ctx);
    }

    if (activeCompShowsSlotOutput && layerPlaybackManager.hasActiveLayers()) this.layerCache.invalidate(); // slots' own clocks

    // Check cache (only for primary layers — background layers are cheap to rebuild)
    const cacheResult = this.layerCache.checkCache(ctx);
    let primaryLayers: Layer[];
    if (cacheResult.useCache) {
      primaryLayers = cacheResult.layers;
    } else {
      primaryLayers = this.buildLayers(ctx);
      if (primaryLayers.length === 0 && ctx.clipsAtTime.length > 0) {
        log.debug('No primary layers for active clips', {
          playhead: Math.round(ctx.playheadPosition * 1000) / 1000,
          activeCompId: ctx.activeCompId,
          clipCountAtTime: ctx.clipsAtTime.length,
          videoTrackCount: ctx.videoTracks.length,
          activeClips: ctx.clipsAtTime.map((clip) => ({
            id: clip.id,
            trackId: clip.trackId,
            sourceType: clip.source?.type,
            isLoading: clip.isLoading ?? false,
            ...getLayerBuilderVideoSourceDebugInfo(clip),
          })),
        });
      }
      // Preload upcoming nested comp frames during playback
      if (ctx.isPlaying) {
        this.proxyFrames.prewarmUpcomingNestedCompFrames(ctx);
      }
    }

    // Cache primary layers only — background layers are rebuilt fresh each frame
    // (caching merged layers would cause double-rendering of background layers on cache hit)
    this.layerCache.setCachedLayers(primaryLayers);

    const editorLayers = applyLayerBuilderMaskEditPreview(primaryLayers, ctx.maskEditPreview);
    return activeCompShowsSlotOutput ? editorLayers : this.mergeBackgroundLayers(editorLayers, ctx);
  }

  private getActiveCompositionVideoBakeRegion(ctx: FrameContext): VideoBakeRegion | undefined {
    if (renderHostPort.getIsExporting()) return undefined;

    return useTimelineStore.getState().videoBakeRegions.find(region =>
      region.scope === 'composition' &&
      region.status === 'baked' &&
      ctx.playheadPosition >= region.startTime &&
      ctx.playheadPosition < region.endTime &&
      videoBakeProxyCache.has(region.id)
    );
  }

  private buildActiveCompositionVideoBakeLayer(ctx: FrameContext): Layer | null {
    const bakedCompositionRegion = this.getActiveCompositionVideoBakeRegion(ctx);
    if (!bakedCompositionRegion) return null;

    return videoBakeProxyCache.buildCompositionLayer(
      bakedCompositionRegion,
      ctx.activeCompId,
      ctx.playheadPosition,
      ctx.isPlaying,
      ctx.playbackSpeed,
    );
  }

  private pausePrimaryCompositionVideoSources(ctx: FrameContext): void {
    const pauseClip = (clip: TimelineClip) => {
      pauseLayerBuilderVideoSource(clip, ctx);

      for (const nestedClip of clip.nestedClips ?? []) {
        pauseClip(nestedClip);
      }
    };

    for (const clip of ctx.clips) {
      pauseClip(clip);
    }
  }

  /**
   * Merge primary (editor) layers with background composition layers.
   * Render order: D (bottom) → C → B → A (top)
   * The primary composition's layers go at the position of its layer slot.
   */
  private mergeBackgroundLayers(primaryLayers: Layer[], ctx: FrameContext): Layer[] {
    const {
      activeLayerSlots = {},
      activeCompositionId,
      layerOpacities = {},
      masterLayerOpacity = 1,
    } = useMediaStore.getState();
    const slotEntries = Object.entries(activeLayerSlots);
    // Layers still fading out after their slot was cleared draw too.
    const layerIndexSet = new Set([
      ...slotEntries.map(([key]) => Number(key)),
      ...layerPlaybackManager.getRenderLayerIndices(),
    ]);

    // No live layers → return primary layers as-is (backwards compatible)
    if (layerIndexSet.size === 0) {
      return primaryLayers;
    }

    // Find which layer the primary (editor) composition is on
    let primaryLayerIndex = -1;
    if (primaryLayers.length > 0) {
      for (const [key, compId] of slotEntries) {
        if (compId === activeCompositionId) {
          primaryLayerIndex = Number(key);
          break;
        }
      }
    }

    // Sorted A=0 (top) → D=3 (bottom); layers[0] is rendered last (on top) by the
    // compositor's reverse iteration.
    const layerIndices = [...layerIndexSet].sort((a, b) => a - b);
    const merged: Layer[] = [];

    for (const layerIndex of layerIndices) {
      if (layerIndex === primaryLayerIndex) {
        // Insert primary layers at this position, applying layer opacity
        const layerOpacity = (layerOpacities[layerIndex] ?? 1) * masterLayerOpacity;
        // Filter out undefined entries from sparse arrays (buildLayers uses layers[trackIndex]=...)
        const actualPrimaryLayers = primaryLayers.filter((l): l is Layer => l != null);
        if (layerOpacity < 1 && actualPrimaryLayers.length > 0) {
          // Apply per-clip opacity multiplication — simpler and works with all decoder types
          // (nativeDecoder, WebCodecs, HTMLVideo, etc.) without needing NestedCompRenderer
          for (const layer of actualPrimaryLayers) {
            merged.push({ ...layer, opacity: layer.opacity * layerOpacity });
          }
        } else {
          merged.push(...actualPrimaryLayers);
        }
      } else {
        // Live slot layer (and a slot fading out under it) from LayerPlaybackManager
        merged.push(...layerPlaybackManager.buildLayersForLayer(layerIndex, ctx, this.proxyFrames));
      }
    }

    // If primary comp is not in any slot, add its layers on top
    if (primaryLayerIndex === -1 && primaryLayers.length > 0) {
      merged.push(...primaryLayers.filter((l): l is Layer => l != null));
    }

    return merged;
  }

  /**
   * Build layers from frame context.
   *
   * Layers are returned in top-to-bottom order; LayerCollector reverses this
   * array so lower visual layers are collected first.
   */
  private buildLayers(ctx: FrameContext): Layer[] {
    // Compute handoffs for seamless cut transitions (same-source sequential clips)
    this.videoSyncManager.computeHandoffs(ctx);

    // Tracks of free-run groups build at their group clock (services/freeRun).
    return buildFreeRunAwareTrackLayers(ctx, (trackId, layerIndex, trackCtx, layers) => {
      if (!isVideoTrackRenderVisible(ctx, trackId)) return;
      const track = ctx.videoTracks[layerIndex];
      if (!track.projector) return this.buildTrackLayersAt(trackId, layerIndex, trackCtx, layers);
      const projector = new ProjectorTrackCollector();
      projector.begin(track, layers);
      this.buildTrackLayersAt(trackId, layerIndex, trackCtx, layers);
      projector.finish(layers, { compositionId: ctx.activeCompId, time: trackCtx.playheadPosition, frameRate: ctx.frameRate, clips: ctx.clips });
    });
  }

  private buildTrackLayersAt(trackId: string, layerIndex: number, ctx: FrameContext, layers: Layer[]): void {
    const activeTransition = this.getActiveTransitionForTrack(ctx, trackId);
    if (activeTransition) {
      layers.push(...buildLayerBuilderTransitionCompositionLayers(
        activeTransition,
        layerIndex,
        ctx,
        this.proxyFrames,
      ));
      return;
    }

    // Normal case: single clip or no transition
    const trackClips = ctx.clipsAtTime
      .filter(c => c.trackId === trackId)
      .toSorted((a, b) => a.startTime - b.startTime);
    if (trackClips.length === 0) return;
    const clip = trackClips.length > 1
      ? trackClips[trackClips.length - 1]
      : trackClips[0];
    const layer = this.buildLayerForClip(clip, layerIndex, ctx);
    // A Flocking effect on an image clip draws its swarm above the clip's own image.
    const flockLayer = clip.source?.type !== 'flock'
      ? buildLayerBuilderFlockLayer({ clip, layerIndex, ctx, transformCache: this.transformCache, overlay: true })
      : null;
    // Weave strands are drawn above the clip (and its swarm) in the shared 3D scene.
    layers.push(...buildLayerBuilderStrandsLayers({ clip, layerIndex, ctx, transformCache: this.transformCache }));
    if (flockLayer) {
      layers.push(flockLayer);
    }
    if (layer) {
      layers.push(layer);
    }
  }

  private getActiveTransitionForTrack(ctx: FrameContext, trackId: string): ActiveTransitionPlan | null {
    return findActiveTransitionPlanForTrack({
      clips: ctx.clips,
      trackId,
      time: ctx.playheadPosition,
      placement: DEFAULT_TRANSITION_PLACEMENT,
      edgePolicy: 'hold',
      getMediaDuration: (mediaFileId) => ctx.mediaFileById.get(mediaFileId)?.duration,
    });
  }

  /**
   * Build a layer for a clip based on its type
   * @param opacityOverride - Optional opacity override for transitions (0-1)
   */
  private buildLayerForClip(clip: TimelineClip, layerIndex: number, ctx: FrameContext, opacityOverride?: number): Layer | null {
    let layer: Layer | null = null;

    // Nested composition (a slot output nests the live slot program even without own clips)
    if (clip.isComposition && (clip.nestedClips?.length || isSlotOutputClip(clip, ctx))) {
      layer = buildLayerBuilderNestedCompLayer({
        clip,
        layerIndex,
        ctx,
        transformCache: this.transformCache,
        proxyFrames: this.proxyFrames,
        previewContinuationResolver: this.videoSyncManager,
        opacityOverride,
      });
    }
    // Native decoder (ProRes/DNxHD turbo mode)
    else if (getNativeDecoderForTimelineClip(clip)) {
      layer = buildLayerBuilderNativeDecoderLayer({
        clip,
        layerIndex,
        ctx,
        transformCache: this.transformCache,
        opacityOverride,
        nativeDecoder: getNativeDecoderForTimelineClip(clip)!,
      });
    }
    // Video clip
    else if (this.hasRenderableVideoSource(clip.source, clip, ctx)) {
      layer = buildLayerBuilderVideoLayer({
        clip,
        layerIndex,
        ctx,
        transformCache: this.transformCache,
        opacityOverride,
        proxyFrames: this.proxyFrames,
        previewContinuationResolver: this.videoSyncManager,
      });
    }
    // Image clip
    else if (clip.source?.type === 'image') {
      const imageElement = getLayerBuilderRenderableImageElement(clip, ctx);
      if (imageElement) {
        layer = withLayerBuilderMaskProperties(buildLayerBuilderImageLayer({
          clip,
          layerIndex,
          ctx,
          transformCache: this.transformCache,
          imageElement,
          opacityOverride,
        }), clip);
      }
    }
    // Canvas-backed clip sources: vector animation, math scene, generated text.
    else if ((layer = buildLayerBuilderCanvasBackedLayer({
      clip,
      layerIndex,
      ctx,
      transformCache: this.transformCache,
      opacityOverride,
    }))) {
      layer = withLayerBuilderMaskProperties(layer, clip);
    }
    // Motion shape clip
    else if (clip.source?.type === 'motion-shape') {
      layer = buildLayerBuilderMotionShapeLayer({
        clip,
        layerIndex,
        ctx,
        transformCache: this.transformCache,
        opacityOverride,
      });
    }
    // Adjustment clips are ordered compositor operations over lower layers.
    else if (clip.source?.type === 'motion-adjustment') {
      const composition = ctx.compositionById.get(ctx.activeCompId);
      layer = buildLayerBuilderMotionAdjustmentLayer({
        clip,
        layerIndex,
        ctx,
        transformCache: this.transformCache,
        opacityOverride,
        compositionSize: {
          width: composition?.width ?? 1920,
          height: composition?.height ?? 1080,
        },
      });
    }
    // Motion null clips remain non-rendering transform controllers.
    else if (clip.source?.type === 'motion-null') {
      layer = null;
    }
    // Camera clip (non-rendering scene controller)
    else if (clip.source?.type === 'camera') {
      layer = null;
    }
    // Splat effector clip (non-rendering scene controller for shared-scene splats)
    else if (clip.source?.type === 'splat-effector') {
      layer = null;
    }
    // Shared-scene 3D sources: light, model, flock simulation, native Gaussian splat
    else if (clip.source?.type === 'light') {
      layer = buildLayerBuilderLightLayer({ clip, layerIndex, ctx, transformCache: this.transformCache, opacityOverride });
    }
    else if (clip.source?.type === 'model') {
      layer = buildLayerBuilderModelLayer({ clip, layerIndex, ctx, transformCache: this.transformCache, opacityOverride });
    }
    else if (clip.source?.type === 'flock') {
      layer = buildLayerBuilderFlockLayer({ clip, layerIndex, ctx, transformCache: this.transformCache, opacityOverride });
    }
    else if (clip.source?.type === 'gaussian-splat') {
      layer = buildLayerBuilderGaussianSplatLayer({ clip, layerIndex, ctx, transformCache: this.transformCache, opacityOverride });
    }

    if (layer?.source && layer.source.type !== 'motion-adjustment' && layer.source.type !== 'flock') {
      layer = applyLayerBuilderAINodesToLayer(clip, layer, ctx);
    }

    // Pass through 3D flag and scene graph from clip to layer. An adjustment layer renders flat;
    // its builder already skipped (and named) both.
    if (layer && layer.source?.type !== 'motion-adjustment') {
      if (clip.is3D) layer.is3D = true;
      layer.sceneGraph = clip.nodeGraph?.scene; Object.assign(layer, sharedSceneOutputLayer(clip, ctx.playheadPosition));
    }

    return layer ? bindTerrainLayer(layer, clip, ctx.clips, ctx.playheadPosition) : null;
  }

  getVideoSyncManager(): VideoSyncManager {
    return this.videoSyncManager;
  }
  // ==================== VIDEO & AUDIO SYNC (delegated) ====================

  /**
   * Sync video elements to current playhead
   */
  syncVideoElements(frameContext?: FrameContext): void {
    const ctx = frameContext ?? createFrameContext();
    if (this.getActiveCompositionVideoBakeRegion(ctx)) {
      this.pausePrimaryCompositionVideoSources(ctx);
      layerPlaybackManager.syncVideoElements(ctx.playheadPosition, ctx.isPlaying);
      return;
    }

    this.videoSyncManager.syncVideoElements(ctx);
  }

  /**
   * Sync audio elements to current playhead
   */
  syncAudioElements(): void {
    this.audioTrackSyncManager.syncAudioElements();
  }
}
