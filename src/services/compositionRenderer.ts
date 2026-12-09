// CompositionRenderer - Evaluates any composition at a given time and returns renderable layers
// This enables multiple previews showing different compositions simultaneously
import { ProjectorTrackCollector } from './projectorTrack/projectorTrackLayers';
import { Logger } from './logger';
import type {
  SerializableClip,
  TimelineTrack,
  TimelineClip,
} from '../types';
import type { Layer } from '../types/layers';
import type { Keyframe } from '../types/keyframes';
import { MAX_NESTING_DEPTH } from '../stores/timeline/constants';

const log = Logger.create('CompositionRenderer');
import { useMediaStore } from '../stores/mediaStore';
import { useTimelineStore } from '../stores/timeline';
import { isVectorAnimationSourceType } from '../types/vectorAnimation';
import {
  buildEvaluatedClipLayer,
  evaluateNestedComposition,
  type BackgroundVideoPlaybackOptions,
} from './compositionRender/layerEvaluation';
import {
  cleanupExpiredCompositionCaches,
  disposeCompositionCache,
  getPreparedCompositionIds,
  invalidateAllCompositionCaches,
  invalidateAllCompositionCachesExceptActive,
  invalidateCompositionCache,
  invalidateCompositionCacheAndParents,
} from './compositionRender/compositionCacheLifecycle';
import {
  getSerializableImageSource,
} from './compositionRender/sourceSetup';
import { disposeCompositionSources } from './compositionRender/sourceLifecycle';
import { createArrivedClipMediaWatch, reportClipMediaGap } from './compositionRender/clipMediaGap';
import {
  adoptActiveTimelineClipSource,
  createSerializedCanvasSource,
  preparesCompositionClipSource,
} from './compositionRender/clipSourceAdoption';
import {
  loadImageSource,
  loadVectorAnimationSource,
  loadVideoSource,
  prepareNestedTimelineImageSources,
} from './compositionRender/sourceLoaders';
import type {
  CompositionSources,
  EvaluatedLayer,
} from './compositionRender/sourceTypes';
import { buildCompositionTransitionLayersForTrack } from './compositionRender/transitionEvaluation';
export type { EvaluatedLayer } from './compositionRender/sourceTypes';

export interface EvaluateCompositionOptions {
  playbackOptions?: BackgroundVideoPlaybackOptions;
  /** Internal recursion guard for serialized composition references. */
  evaluationStack?: readonly string[];
}

function pauseInactiveCompositionVideos(
  sources: CompositionSources,
  activeClipIds: ReadonlySet<string>,
): void {
  for (const source of sources.clipSources.values()) {
    const video = source.videoElement;
    if (!video || activeClipIds.has(source.clipId) || video.paused) continue;
    video.pause();
  }
}

class CompositionRendererService {
  // Cache of prepared sources per composition
  private compositionSources: Map<string, CompositionSources> = new Map();
  private readonly arrivedMedia = createArrivedClipMediaWatch(this.compositionSources, id => this.invalidateCompositionAndParents(id));

  // Callbacks for when a composition is ready
  private readyCallbacks: Map<string, (() => void)[]> = new Map();

  // Throttle "not ready" warnings per composition (avoid spam at 60fps)
  private notReadyWarned: Map<string, number> = new Map();
  /** Clip-set signature per composition whose "no sources loaded" warning was already logged. */
  private noSourcesWarned: Map<string, string> = new Map();

  // Track in-flight preparation promises to deduplicate concurrent calls
  private preparingPromises: Map<string, Promise<boolean>> = new Map();

  private isSourcesCurrent(sources: CompositionSources): boolean {
    return !sources.disposed && this.compositionSources.get(sources.compositionId) === sources;
  }

  /**
   * Prepare a composition for rendering - loads all video/image sources
   * Deduplicates concurrent calls for the same composition.
   */
  async prepareComposition(compositionId: string): Promise<boolean> {
    // If already preparing this composition, return the existing promise
    const existing = this.preparingPromises.get(compositionId);
    if (existing) {
      log.debug(`prepareComposition: already in-flight for ${compositionId}, reusing promise`);
      return existing;
    }

    const promise = this._doPrepareComposition(compositionId);
    this.preparingPromises.set(compositionId, promise);
    try {
      return await promise;
    } finally {
      this.preparingPromises.delete(compositionId);
    }
  }

  private async _doPrepareComposition(compositionId: string): Promise<boolean> {
    log.info(`prepareComposition called for ${compositionId}`);

    // Already prepared?
    const existing = this.compositionSources.get(compositionId);
    if (existing?.isReady) {
      log.debug(`prepareComposition: already ready, returning cached`);
      existing.lastAccessTime = Date.now();
      return true;
    }
    if (existing) {
      disposeCompositionSources(existing);
    }
    log.debug(`prepareComposition: not ready, preparing...`);

    const mediaState = useMediaStore.getState();
    const { activeCompositionId } = mediaState;
    const composition = mediaState.compositions.find(c => c.id === compositionId);

    if (!composition) {
      log.warn(`Composition ${compositionId} not found`);
      return false;
    }

    // Check if this is the active composition - use timeline store data
    const isActiveComp = compositionId === activeCompositionId;

    let clips: (SerializableClip | TimelineClip)[];

    if (isActiveComp) {
      // Active composition - use live data from timeline store
      clips = useTimelineStore.getState().clips;
      log.info(`Preparing ACTIVE composition: ${composition.name} (${clips.length} clips from timeline store)`);
    } else if (composition.timelineData) {
      // Non-active composition - use serialized data
      clips = composition.timelineData.clips || [];
      log.info(`Preparing composition: ${composition.name} (${clips.length} clips from timelineData)`);
    } else {
      log.warn(`Composition ${compositionId} has no timeline data`);
      return false;
    }

    const sources: CompositionSources = {
      compositionId,
      clipSources: new Map(),
      pendingSourceDisposers: new Map(),
      isReady: false,
      disposed: false,
      lastAccessTime: Date.now(),
    };

    this.compositionSources.set(compositionId, sources);

    const mediaFiles = mediaState.files;

    // Load sources for all video/image clips
    const loadPromises: Promise<void>[] = [];
    const current = (currentSources: CompositionSources) => this.isSourcesCurrent(currentSources);
    let waitingForMedia = 0;
    const expectedSourceClips: { id: string; sourceType?: string; mediaFileId?: string }[] = [];

    for (const clip of clips) {
      // Handle both TimelineClip (active) and SerializableClip (stored)
      const timelineClip = clip as TimelineClip;
      const serializableClip = clip as SerializableClip;

      // Get source type - TimelineClip has source.type, SerializableClip has sourceType
      const sourceType = timelineClip.source?.type || serializableClip.sourceType;
      // Audio, 3D, MIDI and similar clips never get a source here (other runtimes own them).
      if (sourceType && !preparesCompositionClipSource(sourceType)) continue;

      // Get media file ID
      const mediaFileId = timelineClip.source?.mediaFileId || serializableClip.mediaFileId;
      if (sourceType && !clip.isComposition) expectedSourceClips.push({ id: clip.id, sourceType, mediaFileId });
      const mediaFile = mediaFileId
        ? mediaFiles.find(f => f.id === mediaFileId)
        : undefined;

      log.debug(`Processing clip ${clip.id}: sourceType=${sourceType}, mediaFileId=${mediaFileId || 'NONE'}, isActive=${isActiveComp}`);

      if (isActiveComp && adoptActiveTimelineClipSource(sources, timelineClip, sourceType, mediaFileId, mediaFile, loadPromises, current)) continue;

      if (!mediaFileId) {
        // Media-less clips of the active timeline were adopted above; stored ones generate their canvas here.
        createSerializedCanvasSource(sources, composition, serializableClip, sourceType);
        continue;
      }

      if (!mediaFile?.file && !(sourceType === 'image' && mediaFile?.url)) {
        if (reportClipMediaGap(log, sources, clip.id, mediaFileId, mediaFile, mediaFiles, mediaState.projectLoadProgress?.active === true, sourceType === 'image') === 'loading') waitingForMedia++;
        continue;
      }

      log.debug(`Found media file for clip ${clip.id}: ${mediaFile.name}`);

      if (sourceType === 'video') {
        if (mediaFile?.file) {
          loadPromises.push(loadVideoSource(
            sources,
            serializableClip,
            mediaFile.file,
            current,
            mediaFile.videoCodecId,
          ));
        }
      } else if (sourceType === 'image') {
        const imageSource = getSerializableImageSource(serializableClip, mediaFile);
        if (imageSource) {
          loadPromises.push(loadImageSource(
            sources,
            serializableClip,
            imageSource,
            current
          ));
        }
      } else if (isVectorAnimationSourceType(sourceType)) {
        if (mediaFile?.file) {
          loadPromises.push(loadVectorAnimationSource(
            sources,
            serializableClip,
            mediaFile.file,
            current
          ));
        }
      }
    }

    if (isActiveComp) {
      for (const clip of clips as TimelineClip[]) {
        if (!clip.nestedClips?.length) {
          continue;
        }

        prepareNestedTimelineImageSources(
          sources,
          clip.nestedClips,
          mediaFiles,
          loadPromises,
          current
        );
      }
    }

    if (sources.pendingMediaFileIds?.size) this.arrivedMedia.arm();
    // Wait for all sources to load
    log.info(`prepareComposition: waiting for ${loadPromises.length} sources to load`);
    await Promise.all(loadPromises);

    if (!this.isSourcesCurrent(sources)) {
      return false;
    }

    sources.isReady = true;
    this.notReadyWarned.delete(compositionId);
    log.info(`Composition ready: ${composition.name}, ${sources.clipSources.size} sources loaded`);

    this.warnIfNoSourcesLoaded(compositionId, sources, expectedSourceClips, waitingForMedia);

    // Notify any waiting callbacks
    const callbacks = this.readyCallbacks.get(compositionId) || [];
    callbacks.forEach(cb => cb());
    this.readyCallbacks.delete(compositionId);

    return true;
  }

  /**
   * Warns once per composition and clip set when visual clips that should have a source got none
   * (clips still waiting for their media are excluded; they rebuild the composition on arrival).
   */
  private warnIfNoSourcesLoaded(
    compositionId: string,
    sources: CompositionSources,
    expectedSourceClips: readonly { id: string; sourceType?: string; mediaFileId?: string }[],
    waitingForMedia: number,
  ): void {
    if (sources.clipSources.size > 0 || expectedSourceClips.length <= waitingForMedia) {
      this.noSourcesWarned.delete(compositionId);
      return;
    }
    const signature = expectedSourceClips.map(clip => `${clip.id}:${clip.mediaFileId ?? ''}`).toSorted().join('|');
    if (this.noSourcesWarned.get(compositionId) === signature) return;
    this.noSourcesWarned.set(compositionId, signature);
    log.warn(`prepareComposition: no sources loaded for ${expectedSourceClips.length} visual clips; check their media`, {
      compositionId,
      clips: expectedSourceClips.slice(0, 10).map(clip => ({
        clipId: clip.id,
        sourceType: clip.sourceType,
        mediaFileId: clip.mediaFileId ?? 'MISSING',
      })),
    });
  }

  /**
   * Evaluate a composition at a specific time - returns layers ready for rendering
   */
  evaluateAtTime(compositionId: string, time: number, options?: EvaluateCompositionOptions): EvaluatedLayer[] {
    const evaluationStack = options?.evaluationStack ?? [];
    if (
      evaluationStack.includes(compositionId)
      || evaluationStack.length >= MAX_NESTING_DEPTH
    ) {
      log.debug('evaluateAtTime: cyclic or over-depth composition reference skipped', {
        compositionId,
        evaluationStack,
      });
      return [];
    }
    const nextEvaluationStack = [...evaluationStack, compositionId];

    const sources = this.compositionSources.get(compositionId);
    if (!sources?.isReady) {
      // Log at debug level — this is a normal transient state during loading, not an error
      const now = Date.now();
      const lastWarned = this.notReadyWarned.get(compositionId) || 0;
      if (now - lastWarned > 2000) {
        log.debug(`evaluateAtTime: sources not ready for ${compositionId}`);
        this.notReadyWarned.set(compositionId, now);
      }
      return [];
    }

    sources.lastAccessTime = Date.now();

    const mediaState = useMediaStore.getState();
    const { activeCompositionId, files: mediaFiles } = mediaState;
    const composition = mediaState.compositions.find(c => c.id === compositionId);
    if (!composition) {
      log.warn(`evaluateAtTime: composition not found ${compositionId}`);
      return [];
    }

    // Check if this is the active composition
    const isActiveComp = compositionId === activeCompositionId;
    log.debug(`evaluateAtTime: ${composition.name}, isActive=${isActiveComp}, time=${time.toFixed(2)}`);

    let clips: (SerializableClip | TimelineClip)[];
    let tracks: TimelineTrack[];
    let activeClipKeyframes: Map<string, Keyframe[]> | undefined;

    if (isActiveComp) {
      // Active composition - use live data from timeline store
      const timelineState = useTimelineStore.getState();
      clips = timelineState.clips;
      tracks = timelineState.tracks;
      activeClipKeyframes = timelineState.clipKeyframes;
    } else if (composition.timelineData) {
      // Non-active composition - use serialized data
      clips = composition.timelineData.clips || [];
      tracks = composition.timelineData.tracks || [];
      log.debug(`evaluateAtTime: using timelineData, ${clips.length} clips, ${tracks.length} tracks`);

      // Log clip details for debugging
      for (const clip of clips) {
        const sc = clip as SerializableClip;
        log.debug(`evaluateAtTime clip: ${sc.id}, type=${sc.sourceType}, mediaFileId=${sc.mediaFileId || 'NONE'}`);
      }
    } else {
      log.warn(`evaluateAtTime: composition "${composition.name}" has NO timelineData!`);
      return [];
    }

    // Find video tracks (in order for layering)
    const videoTracks = tracks.filter((t: TimelineTrack) => t.type === 'video');
    log.debug(`evaluateAtTime: ${videoTracks.length} video tracks, clipSources: ${sources.clipSources.size}`);

    // Render consumers reverse this list before compositing, matching the live
    // LayerBuilder contract. Keep composition layers in timeline order: top to
    // bottom. Returning bottom-first makes the lowest solid track cover every
    // text/image track in independent previews and thumbnails.
    const layers: EvaluatedLayer[] = [];
    const activeVideoSourceClipIds = new Set<string>();
    const getVectorAnimationSettings = (clipId: string, localTime: number) =>
      useTimelineStore.getState().getInterpolatedVectorAnimationSettings(clipId, localTime);
    const getClipKeyframes = (clipId: string) => activeClipKeyframes?.get(clipId);

    const projectors = new ProjectorTrackCollector();
    for (let trackIndex = 0; trackIndex < videoTracks.length; trackIndex++) {
      const track = videoTracks[trackIndex];
      if (!track.visible) continue;
      projectors.begin(track, layers);

      const transitionLayers = buildCompositionTransitionLayersForTrack({
        compositionId,
        time,
        track,
        trackIndex,
        clips,
        sources,
        mediaFiles,
        width: composition.width,
        height: composition.height,
        isActiveComposition: isActiveComp,
        getVectorAnimationSettings,
        getClipKeyframes,
        playbackOptions: options?.playbackOptions,
        getComposition: (transitionCompositionId) =>
          mediaState.compositions.find((candidate) => candidate.id === transitionCompositionId),
        isCompositionReady: (transitionCompositionId) => this.isReady(transitionCompositionId),
        prepareComposition: (transitionCompositionId) => { void this.prepareComposition(transitionCompositionId); },
        evaluateCompositionAtTime: (transitionCompositionId, transitionCompositionTime, transitionOptions) =>
          this.evaluateAtTime(transitionCompositionId, transitionCompositionTime, {
            ...transitionOptions,
            evaluationStack: nextEvaluationStack,
          }) as Layer[],
      });
      if (transitionLayers) {
        layers.push(...transitionLayers);
        for (const layer of transitionLayers) {
          if (typeof layer.clipId === 'string') {
            activeVideoSourceClipIds.add(layer.clipId);
          }
        }
        continue;
      }

      // Find clip at current time on this track
      const clipAtTime = clips.find((c) =>
        c.trackId === track.id &&
        time >= c.startTime &&
        time < c.startTime + c.duration
      );

      if (!clipAtTime) continue;

      // Handle nested compositions
      const timelineClip = clipAtTime as TimelineClip;
      if (timelineClip.isComposition && timelineClip.compositionId) {
        const mediaStore = useMediaStore.getState();
        const nestedLayer = evaluateNestedComposition({
          clip: timelineClip,
          parentTime: time,
          parentCompId: compositionId,
          sources,
          compositions: mediaStore.compositions,
          mediaFiles: mediaStore.files,
          proxyEnabled: mediaStore.proxyEnabled,
          getVectorAnimationSettings,
          getClipKeyframes,
          playbackOptions: options?.playbackOptions,
          getComposition: (transitionCompositionId) =>
            mediaStore.compositions.find((candidate) => candidate.id === transitionCompositionId),
          isCompositionReady: (transitionCompositionId) => this.isReady(transitionCompositionId),
          prepareComposition: (transitionCompositionId) => { void this.prepareComposition(transitionCompositionId); },
          evaluateCompositionAtTime: (transitionCompositionId, transitionCompositionTime, transitionOptions) =>
            this.evaluateAtTime(transitionCompositionId, transitionCompositionTime, {
              ...transitionOptions,
              evaluationStack: nextEvaluationStack,
            }) as Layer[],
        });
        if (nestedLayer) {
          layers.push(nestedLayer);
        }
        continue;
      }

      const source = sources.clipSources.get(clipAtTime.id);
      if (!source) continue;

      const layer = buildEvaluatedClipLayer({
        compositionId,
        time,
        clipAtTime,
        source,
        isActiveComposition: isActiveComp,
        getVectorAnimationSettings,
        getClipKeyframes,
        playbackOptions: options?.playbackOptions,
      });
      if (layer) {
        if (source.videoElement) {
          activeVideoSourceClipIds.add(source.clipId);
        }
        layers.push(layer);
      }
    }

    pauseInactiveCompositionVideos(sources, activeVideoSourceClipIds);

    return projectors.finish(layers, { compositionId, time, frameRate: composition.frameRate, clips });
  }

  /**
   * Check if a composition is prepared and ready
   */
  isReady(compositionId: string): boolean {
    return this.compositionSources.get(compositionId)?.isReady ?? false;
  }

  /**
   * Wait for a composition to be ready
   */
  onReady(compositionId: string, callback: () => void): void {
    if (this.isReady(compositionId)) {
      callback();
      return;
    }

    const callbacks = this.readyCallbacks.get(compositionId) || [];
    callbacks.push(callback);
    this.readyCallbacks.set(compositionId, callbacks);
  }

  /**
   * Dispose of a composition's sources
   */
  disposeComposition(compositionId: string): void {
    this.noSourcesWarned.delete(compositionId);
    disposeCompositionCache(this.compositionSources, compositionId);
  }

  /**
   * Get list of prepared compositions
   */
  getPreparedCompositions(): string[] {
    return getPreparedCompositionIds(this.compositionSources);
  }

  /**
   * Cleanup unused compositions (those not accessed recently)
   */
  cleanup(maxAgeMs: number = 60000): void {
    cleanupExpiredCompositionCaches(this.compositionSources, maxAgeMs);
  }

  /**
   * Invalidate a composition's cache so it gets re-prepared on next use
   * Call this when a composition's timelineData changes
   */
  invalidateComposition(compositionId: string): void {
    invalidateCompositionCache(this.compositionSources, compositionId);
  }

  /**
   * Invalidate all non-active compositions
   * Call this when switching active compositions (timelineData may have changed)
   */
  invalidateAllExceptActive(): void {
    invalidateAllCompositionCachesExceptActive(this.compositionSources, useMediaStore.getState().activeCompositionId);
  }

  /**
   * Invalidate a composition AND all parent compositions that contain it as nested
   * Call this when a composition's content changes (clips added/removed/modified)
   */
  invalidateCompositionAndParents(compositionId: string): void {
    invalidateCompositionCacheAndParents(
      this.compositionSources,
      compositionId,
      useMediaStore.getState().compositions,
    );
  }

  /**
   * Invalidate ALL cached compositions - use when major changes occur
   */
  invalidateAll(): void {
    invalidateAllCompositionCaches(this.compositionSources);
  }

  /** Releases the media-store watch; the module's replacement creates its own. */
  disposeWatches(): void {
    this.arrivedMedia.dispose();
  }
}

// Singleton instance
export const compositionRenderer = new CompositionRendererService();
if (import.meta.hot) import.meta.hot.dispose(() => compositionRenderer.disposeWatches());
