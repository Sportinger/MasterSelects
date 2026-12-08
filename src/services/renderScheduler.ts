// RenderScheduler - Unified render loop for all independent render targets
// Replaces PreviewRenderManager with store-based target resolution
// Handles composition, layer, and slot sources independently from the main render loop

import { Logger } from './logger';
import type { Layer } from '../types';
import type { RenderSource } from '../types/renderTarget';

const log = Logger.create('RenderScheduler');
import { useTimelineStore } from '../stores/timeline';
import { useMediaStore } from '../stores/mediaStore';
import { useRenderTargetStore } from '../stores/renderTargetStore';
import { compositionRenderer } from './compositionRenderer';
import { renderHostPort } from './render/renderHostPort';
import type { RenderSurfaceFrameContext } from './render/renderHostTypes';
import { getPlayheadPosition } from './layerBuilder/PlayheadState';
import { isRenderTargetRenderable } from '../utils/renderTargetVisibility';
import { effectStackNeedsContinuousRender } from '../effects';
import {
  IndependentTargetFrameGate,
  INDEPENDENT_TARGET_SETTLE_MS,
  referenceKey,
} from './independentTargetFrameGate';
import {
  getMulticamAngleLayer,
  isMulticamAngleLayerReady,
  releaseMulticamAngles,
  syncMulticamAngles,
} from './multicam/multicamAngleRuntime';
import { programSyncShift } from './multicam/multicamPlan';
import { clipsContainSlotOutput } from './layerPlayback/slotOutput';
import { getMIDILiveValueRevision } from './midi/midiLiveValues';
import { isSceneComposition } from './pinnedScene/pinnedSceneComposition';
import { pinnedSceneRigs } from './pinnedScene/pinnedSceneRig';
import { cameraRuntimeGrade } from './colorGrades/cameraColorGradeQueries';

interface NestedCompInfo {
  clipId: string;
  clipStartTime: number;
  clipDuration: number;
  clipInPoint: number;
  clipOutPoint: number;
}

interface ActiveCompFrameSnapshot {
  readonly layers: Layer[];
  readonly frameContext: RenderSurfaceFrameContext;
}

export interface IndependentRenderSchedulerRuntimeJob {
  readonly jobId: string;
  readonly targetId: string;
  readonly compositionId: string | null;
  readonly state: 'completed' | 'dropped';
  readonly queuedAtMs: number;
  readonly startedAtMs: number | null;
  readonly finishedAtMs: number | null;
  readonly reason:
    | 'black-frame'
    | 'active-layer-filter'
    | 'nested-texture-copy'
    | 'composition-render'
    | 'composition-not-ready'
    | 'multicam-angle';
}

export interface IndependentRenderSchedulerRuntimeCounters {
  admitted: number;
  started: number;
  completed: number;
  dropped: number;
  blackFrames: number;
  activeLayerFilters: number;
  nestedTextureCopies: number;
  compositionRenders: number;
  compositionNotReadyDrops: number;
}

export interface IndependentRenderSchedulerRuntimeSnapshot {
  readonly generatedAtMs: number;
  readonly isRunning: boolean;
  readonly registeredTargetCount: number;
  readonly jobs: readonly IndependentRenderSchedulerRuntimeJob[];
  readonly counters: IndependentRenderSchedulerRuntimeCounters;
}

function createRuntimeCounters(): IndependentRenderSchedulerRuntimeCounters {
  return {
    admitted: 0,
    started: 0,
    completed: 0,
    dropped: 0,
    blackFrames: 0,
    activeLayerFilters: 0,
    nestedTextureCopies: 0,
    compositionRenders: 0,
    compositionNotReadyDrops: 0,
  };
}

export function normalizeIsolatedLayerPreview(layers: Layer[]): Layer[] {
  return layers.map((layer) => (
    layer.blendMode === 'normal'
      ? layer
      : { ...layer, blendMode: 'normal' }
  ));
}

class RenderSchedulerService {
  private registeredTargets: Set<string> = new Set();
  private preparedCompositions: Set<string> = new Set();
  // Track compositions currently being prepared (to avoid duplicate prepareComposition calls)
  private preparingCompositions: Set<string> = new Set();
  private rafId: number | null = null;
  private isRunning = false;
  private lastFrameTime = 0;

  // Cache nested composition info to avoid recalculating every frame
  private nestedCompCache: Map<string, NestedCompInfo | null> = new Map();
  private nestedCompCacheTime = 0;
  /** Whether multicam angle decoders are held for camera slots. */
  private multicamAnglesLive = false;
  /** Program shift the camera views of this frame use (see programSyncShift). */
  private multicamProgramShift = 0;
  private readonly CACHE_INVALIDATION_MS = 100;

  // Reuse the main loop's pre-built layers for the active composition
  // Avoids re-seeking video elements and bypasses compositionRenderer entirely
  private activeCompFrame: ActiveCompFrameSnapshot | null = null;
  // Advances with every main-loop frame handed over by setActiveCompLayers.
  private activeCompFrameSequence = 0;
  // Targets redraw only when their frame changes; see independentTargetFrameGate.
  private readonly frameGate = new IndependentTargetFrameGate();
  private readonly runtimeCounters = createRuntimeCounters();
  private runtimeJobSequence = 0;
  private recentRuntimeJobs: IndependentRenderSchedulerRuntimeJob[] = [];

  /**
   * Match the main preview timing path: during playback the render loop advances
   * an internal playhead at RAF frequency, while the Zustand store is only
   * updated at ~30fps for UI subscribers.
   */
  private getMainPlayheadTime(): number {
    return getPlayheadPosition(useTimelineStore.getState().playheadPosition);
  }

  /**
   * Register a render target for independent rendering
   */
  register(targetId: string): void {
    log.debug(`Registering target: ${targetId}`);
    this.registeredTargets.add(targetId);

    // Resolve source to compositionId and prepare it
    const targetStore = useRenderTargetStore.getState();
    const target = targetStore.targets.get(targetId);
    if (target) {
      const compId = targetStore.resolveSourceToCompId(target.source);
      if (compId && !this.preparedCompositions.has(compId)) {
        this.preparedCompositions.add(compId);
        compositionRenderer.prepareComposition(compId).then((ready) => {
          log.debug(`Composition ${compId} ready: ${ready}`);
        });
      }
    }

    this.startLoop();
  }

  /**
   * Unregister a render target
   */
  unregister(targetId: string): void {
    log.debug(`Unregistering target: ${targetId}`);
    this.registeredTargets.delete(targetId);
    this.frameGate.forget(targetId);

    if (this.registeredTargets.size === 0) {
      this.stopLoop();
    }
  }

  /**
   * Notify the scheduler that a target's source changed
   * Re-prepares the new composition if needed
   */
  updateTargetSource(targetId: string): void {
    if (!this.registeredTargets.has(targetId)) return;
    this.frameGate.forget(targetId);

    const targetStore = useRenderTargetStore.getState();
    const target = targetStore.targets.get(targetId);
    if (target) {
      const compId = targetStore.resolveSourceToCompId(target.source);
      if (compId && !this.preparedCompositions.has(compId)) {
        this.preparedCompositions.add(compId);
        compositionRenderer.prepareComposition(compId).then((ready) => {
          log.debug(`Composition ${compId} ready after source change: ${ready}`);
        });
      }
    }
  }

  /**
   * Check if a composition is nested in the active timeline and return its info
   */
  private getNestedCompInfo(compositionId: string): NestedCompInfo | null {
    const now = Date.now();

    if (now - this.nestedCompCacheTime < this.CACHE_INVALIDATION_MS) {
      const cached = this.nestedCompCache.get(compositionId);
      if (cached !== undefined) return cached;
    }

    const timelineState = useTimelineStore.getState();
    const trackTypeById = new Map(
      timelineState.tracks.map((track) => [track.id, track.type]),
    );
    const nestedClips = timelineState.clips.filter(
      c => c.isComposition
        && c.compositionId === compositionId
        // A nested composition can also create a linked audio wrapper. That
        // companion belongs to the same occurrence, but it is not a visual
        // render source and must not make the video occurrence ambiguous.
        && c.source?.type !== 'audio'
        && trackTypeById.get(c.trackId) !== 'audio',
    );
    const nestedClip = nestedClips.length === 1 ? nestedClips[0] : undefined;

    let info: NestedCompInfo | null = null;
    if (nestedClip) {
      info = {
        clipId: nestedClip.id,
        clipStartTime: nestedClip.startTime,
        clipDuration: nestedClip.duration,
        clipInPoint: nestedClip.inPoint || 0,
        clipOutPoint: nestedClip.outPoint || nestedClip.duration,
      };
    }

    this.nestedCompCache.set(compositionId, info);
    this.nestedCompCacheTime = now;
    return info;
  }

  private getNestedCompRenderOccurrenceKey(
    compositionId: string,
    clipId: string,
  ): string | null {
    const matches = this.activeCompFrame?.layers.filter((layer) => (
      layer.sourceClipId === clipId &&
      layer.source?.nestedComposition?.compositionId === compositionId
    )) ?? [];
    return matches.length === 1 ? matches[0].id : null;
  }

  /**
   * Calculate the playhead time for a composition
   * If nested in active timeline and main playhead is within the clip, sync to it
   * If active composition is nested in this composition, sync from child to parent
   * An original and its variants run together, so they can be compared side by side
   * Otherwise, use the composition's own stored playhead
   */
  private calculatePlayheadTime(compositionId: string): { time: number; syncSource: 'nested' | 'reverse-nested' | 'variant' | 'stored' | 'default' } {
    const mainPlayhead = this.getMainPlayheadTime();
    const activeCompId = useMediaStore.getState().activeCompositionId;

    // Case 1: This composition is nested in active timeline (child preview while parent is active)
    const nestedInfo = this.getNestedCompInfo(compositionId);
    if (nestedInfo) {
      const clipStart = nestedInfo.clipStartTime;
      const clipEnd = clipStart + nestedInfo.clipDuration;

      if (mainPlayhead >= clipStart && mainPlayhead < clipEnd) {
        const relativeTime = mainPlayhead - clipStart;
        const compositionTime = relativeTime + nestedInfo.clipInPoint;
        return { time: compositionTime, syncSource: 'nested' };
      }

      if (mainPlayhead < clipStart) {
        return { time: nestedInfo.clipInPoint, syncSource: 'nested' };
      }

      if (mainPlayhead >= clipEnd) {
        return { time: nestedInfo.clipOutPoint, syncSource: 'nested' };
      }
    }

    // Case 2: Active composition is nested in THIS composition (parent preview while child is active)
    if (activeCompId && activeCompId !== compositionId) {
      const composition = useMediaStore.getState().compositions.find(c => c.id === compositionId);
      if (composition?.timelineData?.clips) {
        const childClip = composition.timelineData.clips.find(
          (c: { isComposition?: boolean; compositionId?: string }) =>
            c.isComposition && c.compositionId === activeCompId
        );
        if (childClip) {
          const clipStart = childClip.startTime;
          const inPoint = childClip.inPoint || 0;
          const parentTime = clipStart + (mainPlayhead - inPoint);
          return { time: parentTime, syncSource: 'reverse-nested' };
        }
      }
    }

    const { compositions } = useMediaStore.getState();
    const composition = compositions.find(c => c.id === compositionId);
    // Case 3: one is a variant of the other, or both are variants of the same original
    const active = compositions.find(c => c.id === activeCompId);
    if (active && composition && (active.variant || composition.variant)
      && (active.variant?.of ?? active.id) === (composition.variant?.of ?? composition.id)) {
      return { time: mainPlayhead, syncSource: 'variant' };
    }

    // Not nested - use composition's own stored playhead
    if (composition?.timelineData?.playheadPosition !== undefined) {
      return { time: composition.timelineData.playheadPosition, syncSource: 'stored' };
    }

    return { time: 0, syncSource: 'default' };
  }

  /**
   * Start the unified render loop
   */
  private startLoop(): void {
    if (this.isRunning) return;

    log.info('Starting render scheduler loop');
    this.isRunning = true;
    this.lastFrameTime = performance.now();

    const renderLoop = () => {
      if (!this.isRunning) return;

      const now = performance.now();
      const deltaTime = now - this.lastFrameTime;

      // Throttle to ~60fps (16.67ms) with slight buffer
      const shouldRender = deltaTime >= 14;

      // Skip during export to prevent video element conflicts
      if (shouldRender) {
        this.lastFrameTime = now;
        if (!renderHostPort.getIsExporting()) {
          try {
            this.renderAllTargets();
          } catch (error) {
            log.error('Independent render target pass failed; scheduler will continue', error);
          }
        }
      }

      this.rafId = requestAnimationFrame(renderLoop);
    };

    this.rafId = requestAnimationFrame(renderLoop);
  }

  /**
   * Stop the render loop
   */
  private stopLoop(): void {
    if (!this.isRunning) return;

    log.info('Stopping render scheduler loop');
    this.isRunning = false;
    pinnedSceneRigs.releaseAll();

    if (this.rafId !== null) {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
  }

  /** Inputs every frame of a target depends on: its source, viewport and canvas. */
  private getTargetFrameKeyBase(target: { source: RenderSource; viewportOverride?: unknown; canvas: HTMLCanvasElement | null }): string {
    const canvas = target.canvas;
    return `${referenceKey(target.source)}|${referenceKey(target.viewportOverride)}|${referenceKey(canvas)}:${canvas?.width ?? 0}x${canvas?.height ?? 0}`;
  }

  /**
   * Render all registered independent targets. Unless forced, a target whose frame has not
   * changed keeps its picture (see IndependentTargetFrameGate).
   */
  private renderAllTargets(force = false): void {
    const now = Date.now();
    const frameNow = performance.now();
    if (now - this.nestedCompCacheTime >= this.CACHE_INVALIDATION_MS) {
      this.nestedCompCache.clear();
    }

    const mediaState = useMediaStore.getState();
    const activeCompId = mediaState.activeCompositionId;
    const store = useRenderTargetStore.getState();
    const timelineState = useTimelineStore.getState();
    // A composition rendered on its own depends on the stored compositions and media, and, when
    // it is nested in or contains the active composition, on the live timeline.
    const mediaFilesKey = referenceKey(mediaState.files);
    const relatedKey = [
      referenceKey(mediaState.compositions),
      referenceKey(timelineState.clips),
      referenceKey(timelineState.tracks),
      referenceKey(timelineState.clipKeyframes),
    ].join(',');
    // Explicit render requests (a model or texture finished loading) let unchanged targets redraw
    // once per heartbeat; scene-camera moves and playback frames of the main preview do not.
    const requestEpoch = renderHostPort.getRenderLoop()?.getRequestEpoch?.() ?? null;
    const gate = (targetId: string, key: string, settleMs: number): boolean => (
      force || this.frameGate.needsFrame(targetId, { key, settleMs, requestEpoch }, frameNow)
    );
    const markRendered = (targetId: string, key: string, continuous = false): void => {
      this.frameGate.markRendered(targetId, key, frameNow, continuous, requestEpoch);
    };

    // Per-frame evaluation cache: evaluate each composition only once
    const evalCache = new Map<string, { layers: Layer[]; time: number }>();
    const multicamTime = this.syncMulticamAngleViews(activeCompId);

    for (const targetId of this.registeredTargets) {
      const target = store.targets.get(targetId);
      if (!target || !isRenderTargetRenderable(target)) continue;

      if (target.source.type === 'multicam-angle') {
        // Paused and unchanged, a camera slot keeps its picture: four 4K Multi Preview cameras
        // otherwise redrew every frame while nothing moved. Program edits and grades change the key.
        const angleKey = `angle|${target.source.compositionId}|${target.source.angleIndex}|${multicamTime ?? '-'}|${this.multicamProgramShift}|${relatedKey},${mediaFilesKey}|${this.getTargetFrameKeyBase(target)}`;
        if (!gate(targetId, angleKey, INDEPENDENT_TARGET_SETTLE_MS)) continue;
        if (this.renderMulticamAngleTarget(targetId, target.source.compositionId, target.source.angleIndex, multicamTime)) {
          markRendered(targetId, angleKey);
        }
        continue;
      }

      // Resolve source to compositionId
      const compId = store.resolveSourceToCompId(target.source);

      const keyBase = this.getTargetFrameKeyBase(target);

      if (!compId) {
        // Empty slot or unresolvable source — render black
        const blackKey = `black|${keyBase}`;
        if (!gate(targetId, blackKey, 0)) continue;
        renderHostPort.renderToPreviewCanvas(targetId, []);
        markRendered(targetId, blackKey);
        this.recordRuntimeJob({
          targetId,
          compositionId: null,
          state: 'completed',
          reason: 'black-frame',
        });
        continue;
      }

      // Skip if active comp — main loop handles it
      // Exception: layer-filtered sources need independent rendering even for active comp
      const needsIndependentRender = Boolean(target.viewportOverride) || target.source.type === 'layer' || target.source.type === 'layer-index';
      if (compId === activeCompId && !needsIndependentRender) continue;

      // For active comp with layer filtering: reuse pre-built layers from main loop
      // This avoids re-seeking video elements and re-evaluating the same composition
      const activeCompFrame = this.activeCompFrame;
      if (
        compId === activeCompId
        && needsIndependentRender
        && activeCompFrame
        && activeCompFrame.frameContext.compositionId === compId
      ) {
        // Redraws with each main-loop frame (and when the panel's own viewport changes).
        const activeKey = `active|${this.activeCompFrameSequence}|${keyBase}`;
        if (!gate(targetId, activeKey, 0)) continue;
        let filtered: Layer[];
        if (target.source.type === 'layer') {
          const layerIds = target.source.layerIds;
          filtered = activeCompFrame.layers.filter(l => layerIds.includes(l.id));
        } else if (target.source.type === 'layer-index') {
          const idx = target.source.layerIndex;
          filtered = idx < activeCompFrame.layers.length ? [activeCompFrame.layers[idx]] : [];
        } else {
          filtered = activeCompFrame.layers;
        }
        if (target.source.type === 'layer' || target.source.type === 'layer-index') {
          filtered = normalizeIsolatedLayerPreview(filtered);
        }
        renderHostPort.renderToPreviewCanvas(targetId, filtered, activeCompFrame.frameContext);
        markRendered(targetId, activeKey);
        this.recordRuntimeJob({
          targetId,
          compositionId: compId,
          state: 'completed',
          reason: target.viewportOverride ? 'composition-render' : 'active-layer-filter',
        });
        continue;
      }

      // Optimization: copy pre-rendered nested comp texture instead of re-rendering
      const nestedInfo = this.getNestedCompInfo(compId);
      if (nestedInfo) {
        const renderOccurrenceKey = this.getNestedCompRenderOccurrenceKey(
          compId,
          nestedInfo.clipId,
        );
        const mainPlayhead = this.getMainPlayheadTime();
        const clipStart = nestedInfo.clipStartTime;
        const clipEnd = clipStart + nestedInfo.clipDuration;

        if (
          renderOccurrenceKey &&
          mainPlayhead >= clipStart &&
          mainPlayhead < clipEnd
        ) {
          // The main loop renders the nested texture; a copy is new only after a main frame.
          const copyKey = `copy|${this.activeCompFrameSequence}|${renderOccurrenceKey}|${keyBase}`;
          if (!gate(targetId, copyKey, 0)) continue;
          if (renderHostPort.copyNestedCompTextureToPreview(
            targetId,
            compId,
            renderOccurrenceKey,
          )) {
            markRendered(targetId, copyKey);
            this.recordRuntimeJob({
              targetId,
              compositionId: compId,
              state: 'completed',
              reason: 'nested-texture-copy',
            });
            continue; // Reused pre-rendered texture
          }
          // Fall through to independent rendering
        }
      }

      const playhead = this.calculatePlayheadTime(compId);
      const playheadTime = evalCache.get(compId)?.time ?? playhead.time;
      // Its own stored data and media always count. Edits in the active timeline (which also
      // re-store the active composition) count only when one composition contains the other.
      const followsTimeline = playhead.syncSource === 'nested' || playhead.syncSource === 'reverse-nested';
      const ownComposition = mediaState.compositions.find((composition) => composition.id === compId);
      // A 3D composition renders with its own models, lights and camera (pinnedScene/pinnedSceneRig.ts).
      const sceneRig = ownComposition && compId !== activeCompId && !target.viewportOverride
        && target.source.type !== 'layer' && target.source.type !== 'layer-index' && isSceneComposition(ownComposition)
        ? pinnedSceneRigs.acquire(ownComposition, frameNow) : 'failed';
      if (ownComposition && sceneRig !== 'failed') {
        // Screens that show the active composition or the slot program change with each main-loop frame.
        const showsLiveContent = followsTimeline || clipsContainSlotOutput(
          ownComposition.timelineData?.clips, new Map(mediaState.compositions.map((composition) => [composition.id, composition])));
        const sceneKey = `scene|${compId}|${sceneRig?.id ?? '-'}|${playheadTime}|${referenceKey(ownComposition)}|${getMIDILiveValueRevision()}|${showsLiveContent ? this.activeCompFrameSequence : '-'}|${keyBase}`;
        if (!gate(targetId, sceneKey, INDEPENDENT_TARGET_SETTLE_MS)) continue;
        const liveFrame = this.activeCompFrame;
        const frame = sceneRig && pinnedSceneRigs.buildFrame(ownComposition, playheadTime, followsTimeline && timelineState.isPlaying,
          liveFrame && { layers: liveFrame.layers, compositionId: liveFrame.frameContext.compositionId });
        if (frame) {
          renderHostPort.renderToPreviewCanvas(targetId, frame.layers, { compositionId: compId, timelineTimeSeconds: playheadTime, scene: frame.scene });
          markRendered(targetId, sceneKey, frame.layers.some((layer) => effectStackNeedsContinuousRender(layer.effects)));
        }
        this.recordRuntimeJob({
          targetId,
          compositionId: compId,
          state: frame ? 'completed' : 'dropped',
          reason: frame ? 'composition-render' : 'composition-not-ready',
        });
        continue;
      }
      const compositionKey = `comp|${compId}|${playheadTime}|${referenceKey(ownComposition)},${mediaFilesKey}|${followsTimeline ? relatedKey : '-'}|${keyBase}`;
      if (!gate(targetId, compositionKey, INDEPENDENT_TARGET_SETTLE_MS)) continue;

      // If composition isn't ready, trigger (re-)preparation and skip this frame
      if (!compositionRenderer.isReady(compId)) {
        if (!this.preparingCompositions.has(compId)) {
          this.preparingCompositions.add(compId);
          compositionRenderer.prepareComposition(compId).then((ready) => {
            this.preparingCompositions.delete(compId);
            log.debug(`Composition ${compId} auto-prepared in render loop: ${ready}`);
          });
        }
        this.recordRuntimeJob({
          targetId,
          compositionId: compId,
          state: 'dropped',
          reason: 'composition-not-ready',
        });
        continue;
      }

      // Get or evaluate layers (cached per composition per frame)
      let evalLayers: Layer[];
      if (evalCache.has(compId)) {
        evalLayers = evalCache.get(compId)!.layers;
      } else {
        evalLayers = compositionRenderer.evaluateAtTime(compId, playheadTime) as Layer[];
        evalCache.set(compId, { layers: evalLayers, time: playheadTime });
      }
      // Layers whose effects animate on their own keep the target redrawing.
      const continuous = evalLayers.some((layer) => (
        layer.visible !== false && effectStackNeedsContinuousRender(layer.effects)
      ));

      // Layer filtering: if source targets specific layers, filter
      if (target.source.type === 'layer') {
        const layerIds = target.source.layerIds;
        evalLayers = evalLayers.filter(l => layerIds.includes(l.id));
      } else if (target.source.type === 'layer-index') {
        const idx = target.source.layerIndex;
        evalLayers = idx < evalLayers.length ? [evalLayers[idx]] : [];
      }
      if (target.source.type === 'layer' || target.source.type === 'layer-index') {
        evalLayers = normalizeIsolatedLayerPreview(evalLayers);
      }

      // Render to the target canvas (empty = black)
      renderHostPort.renderToPreviewCanvas(targetId, evalLayers, {
        compositionId: compId,
        timelineTimeSeconds: playheadTime,
      });
      markRendered(targetId, compositionKey, continuous);
      this.recordRuntimeJob({
        targetId,
        compositionId: compId,
        state: 'completed',
        reason: 'composition-render',
      });
    }
    pinnedSceneRigs.releaseUnused(frameNow);
  }

  /**
   * Multicam camera views: advances every angle decoder of the active multicam
   * composition while a camera slot is shown. Returns the timeline time, or null.
   */
  private syncMulticamAngleViews(activeCompId: string | null): number | null {
    const targets = useRenderTargetStore.getState().targets;
    const hasAngleTargets = [...this.registeredTargets].some((id) => targets.get(id)?.source.type === 'multicam-angle');
    const composition = useMediaStore.getState().compositions.find((comp) => comp.id === activeCompId);
    const multicam = composition?.multicam;
    if (!activeCompId || !hasAngleTargets || !multicam?.active) {
      if (this.multicamAnglesLive) releaseMulticamAngles();
      this.multicamAnglesLive = false;
      return null;
    }
    const timeline = useTimelineStore.getState();
    const time = this.getMainPlayheadTime();
    const programFrame = this.activeCompFrame;
    this.multicamProgramShift = programSyncShift(multicam, timeline.clips, time);
    syncMulticamAngles({
      programShift: this.multicamProgramShift,
      compositionId: activeCompId,
      multicam,
      time,
      isPlaying: timeline.isPlaying,
      isDragging: timeline.isDraggingPlayhead,
      programClips: timeline.clips,
      frameDurationSeconds: 1 / (composition?.frameRate || 30),
      programLayers: programFrame?.frameContext.compositionId === activeCompId
        && Math.abs(programFrame.frameContext.timelineTimeSeconds - time) < 0.0001
        ? programFrame.layers : undefined,
    });
    this.multicamAnglesLive = true;
    return time;
  }

  /** False while the angle's decoder is still catching up; the slot then keeps its last picture. */
  private renderMulticamAngleTarget(targetId: string, compositionId: string, angleIndex: number, time: number | null): boolean {
    const multicam = useMediaStore.getState().compositions.find((comp) => comp.id === compositionId)?.multicam;
    const layer = multicam && time !== null ? getMulticamAngleLayer(compositionId, multicam, angleIndex, time, this.multicamProgramShift,
      (mediaFileId) => cameraRuntimeGrade(mediaFileId, useTimelineStore.getState().clips)) : null;
    // A decoder still catching up keeps the slot on its last picture.
    if (layer && !isMulticamAngleLayerReady(layer)) return false;
    renderHostPort.renderToPreviewCanvas(targetId, layer ? [layer] : [], { compositionId, timelineTimeSeconds: time ?? 0 });
    this.recordRuntimeJob({ targetId, compositionId, state: 'completed', reason: 'multicam-angle' });
    return true;
  }

  private recordRuntimeJob(input: Omit<IndependentRenderSchedulerRuntimeJob, 'jobId' | 'queuedAtMs' | 'startedAtMs' | 'finishedAtMs'>): void {
    const now = Date.now();
    this.runtimeCounters.admitted += 1;
    if (input.state === 'completed') {
      this.runtimeCounters.started += 1;
      this.runtimeCounters.completed += 1;
    } else {
      this.runtimeCounters.dropped += 1;
    }
    if (input.reason === 'black-frame') this.runtimeCounters.blackFrames += 1;
    if (input.reason === 'active-layer-filter') this.runtimeCounters.activeLayerFilters += 1;
    if (input.reason === 'nested-texture-copy') this.runtimeCounters.nestedTextureCopies += 1;
    if (input.reason === 'composition-render') this.runtimeCounters.compositionRenders += 1;
    if (input.reason === 'composition-not-ready') this.runtimeCounters.compositionNotReadyDrops += 1;

    const job: IndependentRenderSchedulerRuntimeJob = {
      ...input,
      jobId: `independent-render:${++this.runtimeJobSequence}`,
      queuedAtMs: now,
      startedAtMs: input.state === 'completed' ? now : null,
      finishedAtMs: input.state === 'completed' ? now : null,
    };
    this.recentRuntimeJobs = [...this.recentRuntimeJobs, job].slice(-32);
  }

  /**
   * Force re-render all targets (e.g., after composition changes)
   */
  forceRender(): void {
    this.nestedCompCache.clear();
    this.renderAllTargets(true);
  }

  /**
   * Invalidate the nested composition cache (call when clips change)
   */
  invalidateNestedCache(): void {
    this.nestedCompCache.clear();
    this.nestedCompCacheTime = 0;
  }

  /**
   * Set the active composition's pre-built layers from the main render loop.
   * Called by useEngine after buildLayersFromStore() — avoids re-seeking videos
   * and re-evaluating the same composition in the renderScheduler.
   */
  setActiveCompLayers(
    layers: Layer[],
    frameContext: RenderSurfaceFrameContext,
  ): void {
    this.activeCompFrame = {
      layers,
      frameContext: { ...frameContext },
    };
    this.activeCompFrameSequence += 1;
  }

  /**
   * Get debug info about registered targets
   */
  getDebugInfo(): { targetId: string; source: RenderSource; compositionId: string | null }[] {
    const store = useRenderTargetStore.getState();
    return Array.from(this.registeredTargets).map(targetId => {
      const target = store.targets.get(targetId);
      return {
        targetId,
        source: target?.source ?? { type: 'activeComp' as const },
        compositionId: target ? store.resolveSourceToCompId(target.source) : null,
      };
    });
  }

  getWorkerFirstRuntimeSnapshot(): IndependentRenderSchedulerRuntimeSnapshot {
    return {
      generatedAtMs: Date.now(),
      isRunning: this.isRunning,
      registeredTargetCount: this.registeredTargets.size,
      jobs: this.recentRuntimeJobs.map((job) => ({ ...job })),
      counters: { ...this.runtimeCounters },
    };
  }
}

// Singleton instance
export const renderScheduler = new RenderSchedulerService();
