// LayerCache - Layer caching to avoid rebuilding every frame
// Uses reference equality and frame quantization for change detection

import { Logger } from '../logger';
import type { Layer, TimelineClip, TimelineTrack } from '../../types';
import type { FrameContext } from './types';
import type { TimelineLayerTransformPreview } from '../../stores/timeline/storeTypes/toolTypes';
import { liveInputRuntime } from '../mediaRuntime/liveInputRuntime';
import { getLiveColorPreviewRevision } from '../colorGrades/liveColorPreview';
import { getLazyImageStatusRevision } from '../timeline/lazyImageElements';
import { getMIDILiveValueRevision } from '../midi/midiLiveValues';
import { freeRunClock } from '../freeRun/freeRunClock';
import { getSessionFrameProviderRevision } from '../mediaRuntime/registry';
import { scrubSettleState } from '../scrubSettleState';

import { getProjectionPictureRevision } from '../../engine/native3d/projector/projectionPicture';

const log = Logger.create('LayerCache');

/**
 * Cache check result
 */
export interface CacheCheckResult {
  useCache: boolean;
  layers: Layer[];
}

/**
 * LayerCache - Manages layer caching for performance
 */
export class LayerCache {
  private cachedLayers: Layer[] = [];
  private cacheValid = false;

  // Change detection state
  private lastPlayheadFrame = -1;
  private lastClipsRef: TimelineClip[] | null = null;
  private lastTracksRef: TimelineTrack[] | null = null;
  private lastTrackGroupsRef: FrameContext['trackGroups'] | null = null;
  private lastActiveCompId: string | null = null;
  private lastIsPlaying = false;
  private lastPlaybackSpeed = 1;
  private lastProxyEnabled = false;
  private lastLayerTransformPreview: TimelineLayerTransformPreview | null = null;
  private lastLiveInputRevision = -1;
  private lastLazyImageRevision = -1;
  private lastMIDILiveValueRevision = -1;
  private lastFreeRunSignature = '';
  private lastFrameProviderRevision = -1;
  private lastScrubSettleRevision = -1;
  private lastLiveColorRevision = -1;
  private lastProjectionPictureRevision = -1;

  // Stats for debugging
  private cacheHits = 0;
  private cacheMisses = 0;
  private lastStatsLog = 0;

  /**
   * Invalidate the cache - call when external changes occur
   */
  invalidate(): void {
    this.cacheValid = false;
  }

  /**
   * Check if cached layers can be used
   * Returns the cache check result with either cached layers or empty array
   */
  checkCache(ctx: FrameContext): CacheCheckResult {
    // Check if we can use cached layers
    const clipsChanged = ctx.clips !== this.lastClipsRef;
    const tracksChanged = ctx.tracks !== this.lastTracksRef;
    // Group free run changes timing without changing the effective tracks.
    const trackGroupsChanged = ctx.trackGroups !== this.lastTrackGroupsRef;
    const frameChanged = ctx.frameNumber !== this.lastPlayheadFrame;
    const compChanged = ctx.activeCompId !== this.lastActiveCompId;
    const playingChanged = ctx.isPlaying !== this.lastIsPlaying;
    const playbackSpeedChanged = ctx.playbackSpeed !== this.lastPlaybackSpeed;
    const proxyChanged = ctx.proxyEnabled !== this.lastProxyEnabled;
    const layerTransformPreviewChanged =
      ctx.layerTransformPreview !== this.lastLayerTransformPreview;
    const liveInputRevision = liveInputRuntime.getRevision();
    const liveInputChanged = liveInputRevision !== this.lastLiveInputRevision;
    // An image that finished loading (or failed) after the last build must enter the layer list.
    const lazyImageRevision = getLazyImageStatusRevision();
    const lazyImageChanged = lazyImageRevision !== this.lastLazyImageRevision;
    // Live MIDI values change effect parameters and transforms without a new clips array.
    const midiLiveValueRevision = getMIDILiveValueRevision();
    const midiLiveValuesChanged = midiLiveValueRevision !== this.lastMIDILiveValueRevision;
    // A free-running composition or track group advances without the playhead.
    const freeRunSignature = freeRunClock.frameSignature(ctx.now);
    const freeRunChanged = freeRunSignature !== this.lastFreeRunSignature;
    // A codec provider (ProRes, HAP, MXF, HEVC) attaches asynchronously after the
    // first build at this playhead; a layer built without it would stay black.
    const frameProviderRevision = getSessionFrameProviderRevision();
    const frameProviderChanged = frameProviderRevision !== this.lastFrameProviderRevision;
    // A resolved scrub settle moves presentation from the scrub session back to
    // the paused playback session that frame steps actually seek.
    const scrubSettleRevision = scrubSettleState.getPresenceRevision();
    const scrubSettleChanged = scrubSettleRevision !== this.lastScrubSettleRevision;
    // A live grade of a running gesture changes layer colour without any store change.
    const liveColorRevision = getLiveColorPreviewRevision();
    const liveColorChanged = liveColorRevision !== this.lastLiveColorRevision;

    // A loaded light bake sets the picture format of projector tracks.
    const projectionPictureRevision = getProjectionPictureRevision();
    const projectionPictureChanged = projectionPictureRevision !== this.lastProjectionPictureRevision;

    const needsRebuild = !this.cacheValid ||
      projectionPictureChanged ||
      clipsChanged ||
      tracksChanged ||
      trackGroupsChanged ||
      compChanged ||
      playingChanged ||
      playbackSpeedChanged ||
      proxyChanged ||
      layerTransformPreviewChanged ||
      liveInputChanged ||
      lazyImageChanged ||
      midiLiveValuesChanged ||
      freeRunChanged ||
      frameProviderChanged ||
      scrubSettleChanged ||
      liveColorChanged ||
      frameChanged;

    // Log cache stats periodically
    this.logStats(ctx.now);

    // Return cached layers if nothing important changed
    if (!needsRebuild && this.cachedLayers.length > 0) {
      this.cacheHits++;
      return { useCache: true, layers: this.cachedLayers };
    }

    this.cacheMisses++;

    // Update change detection state
    this.lastPlayheadFrame = ctx.frameNumber;
    this.lastClipsRef = ctx.clips;
    this.lastTracksRef = ctx.tracks;
    this.lastTrackGroupsRef = ctx.trackGroups;
    this.lastActiveCompId = ctx.activeCompId;
    this.lastIsPlaying = ctx.isPlaying;
    this.lastPlaybackSpeed = ctx.playbackSpeed;
    this.lastProxyEnabled = ctx.proxyEnabled;
    this.lastLayerTransformPreview = ctx.layerTransformPreview;
    this.lastLiveInputRevision = liveInputRevision;
    this.lastLazyImageRevision = lazyImageRevision;
    this.lastMIDILiveValueRevision = midiLiveValueRevision;
    this.lastFreeRunSignature = freeRunSignature;
    this.lastFrameProviderRevision = frameProviderRevision;
    this.lastScrubSettleRevision = scrubSettleRevision;
    this.lastLiveColorRevision = liveColorRevision;
    this.lastProjectionPictureRevision = projectionPictureRevision;

    return { useCache: false, layers: [] };
  }

  /**
   * Store layers in cache
   */
  setCachedLayers(layers: Layer[]): void {
    this.cachedLayers = layers;
    this.cacheValid = true;
  }

  /**
   * Get current cache stats
   */
  getStats(): { hits: number; misses: number; hitRate: number } {
    const total = this.cacheHits + this.cacheMisses;
    return {
      hits: this.cacheHits,
      misses: this.cacheMisses,
      hitRate: total > 0 ? this.cacheHits / total : 0,
    };
  }

  /**
   * Log cache stats periodically
   */
  private logStats(now: number): void {
    if (now - this.lastStatsLog > 5000) {
      const total = this.cacheHits + this.cacheMisses;
      if (total > 0) {
        const hitRate = ((this.cacheHits / total) * 100).toFixed(1);
        log.debug(`Hit rate: ${hitRate}% (${this.cacheHits}/${total})`);
      }
      this.cacheHits = 0;
      this.cacheMisses = 0;
      this.lastStatsLog = now;
    }
  }
}
