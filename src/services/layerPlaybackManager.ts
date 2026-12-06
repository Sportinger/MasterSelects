// LayerPlaybackManager - live playback of Slot Grid layers (A-D), independent of the editor.
// Each layer plays one slotted composition on its own wall clock. The composition is
// hydrated as a slot rig (layerPlayback/slotRig.ts) and rendered through the editor's
// nested-composition builder, so a live layer shows everything the editor shows.
// A slot that replaces another on the same layer crossfades over its transition time
// (layerPlayback/slotTransition.ts); the outgoing slot keeps playing during the fade.
// Prepared slot decks (slotDeckManager) hand over ready rigs for instant triggers.

import type { Layer } from '../types';
import type { TimelineClip } from '../types/timeline';
import type { Composition } from '../stores/mediaStore/types';
import { useMediaStore } from '../stores/mediaStore';
import { resolveSlotTransitionSeconds } from '../stores/mediaStore/slices/slotClipSettingsModel';
import { Logger } from './logger';
import { renderHostPort } from './render/renderHostPort';
import { slotDeckManager } from './slotDeckManager';
import type { LayerBuilderProxyFrames } from './layerBuilder/layerBuilderProxyFrames';
import type { FrameContext } from './layerBuilder/types';
import type { LayerCompState, LayerPlaybackInfo, PlaybackWindow } from './layerPlayback/layerPlaybackState';
import {
  getAnchoredLayerTime,
  resolveInitialLayerTime,
  resolveLayerPlaybackDecision,
  resolvePlaybackWindow,
} from './layerPlayback/playbackTiming';
import { createActiveLayerState } from './layerPlayback/stateFactory';
import { createSlotRig, disposeSlotRig, forEachSlotRigClip, getSlotRigRoot, type SlotRig } from './layerPlayback/slotRig';
import { attachSlotRigMedia, pauseSlotRigMedia, syncSlotRigMedia } from './layerPlayback/slotRigMedia';
import { buildSlotRigLayer } from './layerPlayback/slotRigRender';
import { registerLiveSlotClipSource } from './midi/midiSlotClipTargets';
import { registerSlotProgramSource } from './layerPlayback/slotOutput';
import type { CompositionPixelSize } from '../utils/parentPositionFrame';
import {
  createSlotFade,
  getIncomingSlotOpacity,
  getOutgoingSlotOpacity,
  isSlotFadeDone,
  resolveSlotFadeProgress,
  type SlotFade,
} from './layerPlayback/slotTransition';

const log = Logger.create('LayerPlayback');
const REBUILD_DEBOUNCE_MS = 300;

interface OutgoingLayer {
  state: LayerCompState;
  fade: SlotFade;
}

/** A crossfade running on a layer (Slot Clip tab, Range: docs/Features/Slot-Grid.md, "Transitions"). */
export interface LayerTransitionInfo {
  /** Slot fading in, the one now on the layer; null when the layer is fading out to nothing. */
  compositionId: string | null;
  /** Slots fading out under it, or after the layer was cleared. */
  outgoingCompositionIds: string[];
  /** 0..1 over the transition time; 0 while the incoming slot is still loading. */
  progress: number;
  durationMs: number;
  loading: boolean;
}

export interface ActivateLayerOptions {
  slotIndex?: number | null;
  /** Crossfade from the slot playing on this layer over the new slot's transition time. */
  transition?: boolean;
}

function isRigMediaSettled(rig: SlotRig): boolean {
  let settled = true;
  forEachSlotRigClip(getSlotRigRoot(rig)?.nestedClips, (clip) => {
    if (clip.isLoading) settled = false;
  });
  return settled;
}

/** The one store read of this service (slot settings, compositions, files, layer opacities). */
function readMedia() {
  return useMediaStore.getState();
}

class LayerPlaybackManager {
  // Layer index (0=A, 1=B, 2=C, 3=D) -> the slot playing (or loading) on it
  private layerStates = new Map<number, LayerCompState>();
  // Slots fading out under their replacement, or after their layer was cleared
  private outgoing = new Map<number, OutgoingLayer[]>();
  private tokenCounter = 0;
  private sweepTimer: ReturnType<typeof setTimeout> | null = null;
  private rebuildTimer: ReturnType<typeof setTimeout> | null = null;
  private unsubscribeCompositions: (() => void) | null = null;

  /**
   * An edited composition rebuilds the rigs that play it (clock and fade continue).
   * Subscribed on first use, not at module load: the media store imports modules that
   * import this one.
   */
  private ensureSubscribed(): void {
    if (this.unsubscribeCompositions) return;
    this.unsubscribeCompositions = useMediaStore.subscribe(
      (state) => state.compositions,
      () => this.scheduleRebuildCheck(),
    );
  }

  /**
   * Put a composition on a layer. Without a transition the previous slot stops at once;
   * with one it fades out under the new slot as soon as the new slot can render.
   */
  activateLayer(
    layerIndex: number,
    compositionId: string,
    initialElapsed?: number,
    options: ActivateLayerOptions = {},
  ): void {
    this.ensureSubscribed();
    const media = readMedia();
    const composition = media.compositions.find((comp) => comp.id === compositionId);
    if (!composition) {
      log.warn(`Composition ${compositionId} not found`);
      return;
    }
    const slotIndex = options.slotIndex ?? null;
    const now = performance.now();
    const current = this.layerStates.get(layerIndex);
    const transitionSeconds = options.transition
      ? resolveSlotTransitionSeconds(media.slotClipSettings?.[compositionId])
      : 0;

    // The same composition fading out on this layer comes back with its rig.
    const returning = this.takeOutgoing(layerIndex, compositionId);
    let fadeFrom = 0;
    if (current?.rig && options.transition) {
      // The playing slot stays until the new one renders; a cut (0 s) then drops it at once.
      this.layerStates.delete(layerIndex);
      this.pushOutgoing(layerIndex, current, transitionSeconds, this.getVisibleLevel(current, now));
    } else {
      this.deactivateLayer(layerIndex, { keepOutgoing: options.transition === true });
    }
    if (returning) {
      fadeFrom = this.getOutgoingLevel(returning, now);
    }

    const hasOutgoing = (this.outgoing.get(layerIndex)?.length ?? 0) > 0;
    const fade = transitionSeconds > 0 && (hasOutgoing || fadeFrom > 0 || !current)
      ? createSlotFade(transitionSeconds, fadeFrom)
      : null;
    const duration = Math.max(composition.timelineData?.duration ?? composition.duration ?? 0, 0.05);
    const initialTime = this.getInitialLayerTime(compositionId, duration, initialElapsed);

    let rig: SlotRig | null = null;
    let resourceOwnership: LayerCompState['resourceOwnership'] = 'layer';
    if (returning?.state.rig && returning.state.rig.timelineData === composition.timelineData) {
      rig = returning.state.rig;
      resourceOwnership = returning.state.resourceOwnership;
      returning.state.rig = null;
    } else if (returning) {
      this.disposeState(layerIndex, returning.state);
    }
    if (!rig && slotIndex !== null) {
      const adopted = slotDeckManager.adoptRig(slotIndex, compositionId, layerIndex);
      if (adopted) {
        rig = adopted;
        resourceOwnership = 'slot-deck';
      }
    }

    this.tokenCounter += 1;
    const state = createActiveLayerState({
      compositionId,
      composition,
      duration,
      initialTime,
      nowMs: now,
      resourceOwnership,
      slotIndex,
      rig,
      token: this.tokenCounter,
      fade,
    });
    this.layerStates.set(layerIndex, state);

    if (rig) {
      this.startRigPlayback(state, now);
      log.info(`Layer ${layerIndex}: "${composition.name}" from a prepared rig`);
    } else {
      void this.hydrateLayer(layerIndex, state, composition);
    }
    renderHostPort.requestRender();
  }

  /** Activate only when the layer does not already play this composition. */
  ensureLayer(layerIndex: number, compositionId: string, initialElapsed?: number, options: ActivateLayerOptions = {}): void {
    if (this.layerStates.get(layerIndex)?.compositionId === compositionId) return;
    this.activateLayer(layerIndex, compositionId, initialElapsed, options);
  }

  /** Play the layer's slot again from its In point (no reload). */
  restartLayer(layerIndex: number): void {
    const state = this.layerStates.get(layerIndex);
    if (!state) return;
    state.anchorTime = this.getPlaybackWindow(state).trimIn;
    state.anchorStartedAt = performance.now();
    state.playbackState = 'playing';
    state.clearRequested = false;
    renderHostPort.requestRender();
  }

  /** Clear a layer; with a transition its slot fades out over its own transition time. */
  releaseLayer(layerIndex: number, options: { transition?: boolean } = {}): void {
    const state = this.layerStates.get(layerIndex);
    if (!state) return;
    const seconds = options.transition
      ? resolveSlotTransitionSeconds(readMedia().slotClipSettings?.[state.compositionId])
      : 0;
    if (seconds > 0 && state.rig) {
      this.layerStates.delete(layerIndex);
      const outgoing = this.pushOutgoing(layerIndex, state, seconds, this.getVisibleLevel(state, performance.now()));
      outgoing.fade.startedAt = performance.now();
      this.scheduleSweep(outgoing.fade.durationMs);
      renderHostPort.requestRender();
      return;
    }
    this.deactivateLayer(layerIndex, { keepOutgoing: true });
  }

  /** Stop a layer at once (and any slot still fading out on it). */
  deactivateLayer(layerIndex: number, options: { keepOutgoing?: boolean } = {}): void {
    if (!options.keepOutgoing) {
      for (const entry of this.outgoing.get(layerIndex) ?? []) this.disposeState(layerIndex, entry.state);
      this.outgoing.delete(layerIndex);
    }
    const state = this.layerStates.get(layerIndex);
    if (!state) return;
    this.layerStates.delete(layerIndex);
    this.disposeState(layerIndex, state);
    log.info(`Deactivated layer ${layerIndex}`);
  }

  deactivateAll(): void {
    const indices = new Set([...this.layerStates.keys(), ...this.outgoing.keys()]);
    for (const layerIndex of indices) this.deactivateLayer(layerIndex);
  }

  getLayerState(layerIndex: number): LayerCompState | undefined {
    return this.layerStates.get(layerIndex);
  }

  isLayerActive(layerIndex: number): boolean {
    return this.layerStates.has(layerIndex);
  }

  /** The crossfade running on a layer, or null when none runs. */
  getLayerTransition(layerIndex: number, nowMs = performance.now()): LayerTransitionInfo | null {
    const state = this.layerStates.get(layerIndex);
    const outgoing = (this.outgoing.get(layerIndex) ?? []).filter((entry) => !isSlotFadeDone(entry.fade, nowMs));
    const incoming = state?.fade && !isSlotFadeDone(state.fade, nowMs) ? state.fade : null;
    const fade = incoming ?? outgoing[0]?.fade ?? null;
    if (!fade) return null;
    return {
      compositionId: state?.compositionId ?? null,
      outgoingCompositionIds: outgoing.map((entry) => entry.state.compositionId),
      progress: resolveSlotFadeProgress(fade, nowMs),
      durationMs: fade.durationMs,
      loading: fade.startedAt === null,
    };
  }

  getLayerPlaybackInfo(layerIndex: number): LayerPlaybackInfo | null {
    const state = this.layerStates.get(layerIndex);
    return state ? this.resolveLayerPlayback(state, layerIndex) : null;
  }

  /**
   * A clip of a playing slot by its clip id in the slot composition (MIDI targets). With a
   * composition id only that composition's rigs count: duplicated slots share clip ids.
   */
  findLiveClip(sourceClipId: string, compositionId?: string): TimelineClip | null {
    for (const rig of this.getLiveRigs()) {
      if (compositionId !== undefined && rig.compositionId !== compositionId) continue;
      let found: TimelineClip | null = null;
      forEachSlotRigClip(getSlotRigRoot(rig)?.nestedClips, (clip) => {
        if (!found && (rig.sourceIds.get(clip.id) ?? clip.id) === sourceClipId) found = clip;
      });
      if (found) return found;
    }
    return null;
  }

  /** Compositions playing on live layers right now, incoming and outgoing (MIDI targets). */
  getLiveRigs(): SlotRig[] {
    const rigs: SlotRig[] = [];
    for (const state of this.layerStates.values()) if (state.rig) rigs.push(state.rig);
    for (const entries of this.outgoing.values()) {
      for (const entry of entries) if (entry.state.rig) rigs.push(entry.state.rig);
    }
    return rigs;
  }

  playLayer(layerIndex: number): void {
    const state = this.layerStates.get(layerIndex);
    if (!state) return;
    const { trimIn, trimOut, endBehavior } = this.getPlaybackWindow(state);
    const resolved = this.resolveLayerPlayback(state, layerIndex);
    const restartAtTrimIn = endBehavior !== 'loop' && resolved.currentTime >= trimOut - 0.0001;
    state.anchorTime = restartAtTrimIn ? trimIn : Math.max(trimIn, Math.min(resolved.currentTime, trimOut));
    state.anchorStartedAt = performance.now();
    state.playbackState = 'playing';
    state.clearRequested = false;
  }

  pauseLayer(layerIndex: number): void {
    const state = this.layerStates.get(layerIndex);
    if (!state) return;
    const resolved = this.resolveLayerPlayback(state, layerIndex);
    state.anchorTime = resolved.currentTime;
    state.anchorStartedAt = performance.now();
    state.playbackState = 'paused';
    state.clearRequested = false;
    if (state.rig) pauseSlotRigMedia(state.rig);
  }

  stopLayer(layerIndex: number): void {
    const state = this.layerStates.get(layerIndex);
    if (!state) return;
    state.anchorTime = this.getPlaybackWindow(state).trimIn;
    state.anchorStartedAt = performance.now();
    state.playbackState = 'stopped';
    state.clearRequested = false;
    if (state.rig) pauseSlotRigMedia(state.rig);
  }

  /**
   * Render layers of one live layer, top first: the current slot, then slots fading
   * out under it. Each uses its own wall clock, not the editor playhead.
   * `programFrame` is the frame the slots fit into (default: the preview's render reference).
   */
  buildLayersForLayer(
    layerIndex: number,
    ctx: FrameContext,
    proxyFrames: LayerBuilderProxyFrames,
    programFrame?: CompositionPixelSize,
  ): Layer[] {
    const now = performance.now();
    this.sweepOutgoing(now);
    const media = readMedia();
    const layerOpacity = (media.layerOpacities[layerIndex] ?? 1) * (media.masterLayerOpacity ?? 1);
    const layers: Layer[] = [];
    const state = this.layerStates.get(layerIndex);
    if (state) {
      this.swapRebuiltRig(layerIndex, state);
      const layer = this.buildStateLayer(layerIndex, state, layerOpacity * this.getVisibleLevel(state, now), ctx, proxyFrames, programFrame);
      if (layer) layers.push(layer);
    }
    const underIncoming = state !== undefined;
    for (const entry of this.outgoing.get(layerIndex) ?? []) {
      const level = getOutgoingSlotOpacity(entry.fade, now, { underIncoming });
      const layer = this.buildStateLayer(layerIndex, entry.state, layerOpacity * level, ctx, proxyFrames, programFrame);
      if (layer) layers.push(layer);
    }
    return layers;
  }

  /**
   * The slot program: every live layer, A on top, fitted into `programFrame`. A slot-output
   * composition shows it where it is nested (layerPlayback/slotOutput.ts).
   */
  buildProgramLayers(ctx: FrameContext, proxyFrames: LayerBuilderProxyFrames, programFrame: CompositionPixelSize): Layer[] {
    const layers: Layer[] = [];
    for (const layerIndex of this.getRenderLayerIndices().toSorted((a, b) => a - b)) {
      layers.push(...this.buildLayersForLayer(layerIndex, ctx, proxyFrames, programFrame));
    }
    return layers;
  }

  syncVideoElements(_playheadPosition?: number, _isPlaying?: boolean): void {
    this.syncMedia();
  }

  syncAudioElements(_playheadPosition?: number, _isPlaying?: boolean): void {
    // Video and audio elements of a rig follow one clock and are synced together.
  }

  hasActiveLayers(): boolean {
    return this.layerStates.size > 0 || this.outgoing.size > 0;
  }

  getActiveLayerIndices(): number[] {
    return Array.from(this.layerStates.keys());
  }

  /** Layers that draw something this frame: playing slots and slots still fading out. */
  getRenderLayerIndices(): number[] {
    return Array.from(new Set([...this.layerStates.keys(), ...this.outgoing.keys()]));
  }

  // ==================== internals ====================

  private buildStateLayer(
    layerIndex: number,
    state: LayerCompState,
    opacity: number,
    ctx: FrameContext,
    proxyFrames: LayerBuilderProxyFrames,
    programFrame?: CompositionPixelSize,
  ): Layer | null {
    if (!state.rig || opacity <= 0) return null;
    const playback = this.resolveLayerPlayback(state, layerIndex);
    if (!playback.shouldRender) return null;
    return buildSlotRigLayer({
      id: `bg-layer-${layerIndex}-${state.token}`,
      name: `Layer ${String.fromCharCode(65 + layerIndex)}: ${state.composition.name}`,
      frame: { rig: state.rig, time: playback.currentTime, playing: playback.playbackState === 'playing' },
      opacity,
      ctx,
      proxyFrames,
      ...(programFrame ? { programFrame } : {}),
    });
  }

  private syncMedia(): void {
    for (const [layerIndex, state] of this.layerStates) {
      if (state.rig) syncSlotRigMedia(state.rig, this.resolveLayerPlayback(state, layerIndex));
    }
    for (const [layerIndex, entries] of this.outgoing) {
      for (const entry of entries) {
        if (entry.state.rig) syncSlotRigMedia(entry.state.rig, this.resolveLayerPlayback(entry.state, layerIndex));
      }
    }
  }

  private async hydrateLayer(layerIndex: number, state: LayerCompState, composition: Composition): Promise<void> {
    const rig = await createSlotRig(composition);
    if (this.layerStates.get(layerIndex) !== state) {
      disposeSlotRig(rig);
      return;
    }
    if (rig.status === 'failed') log.warn(`Layer ${layerIndex}: "${composition.name}" could not be prepared`, rig.lastError);
    attachSlotRigMedia(rig, readMedia().files, layerIndex);
    state.rig = rig;
    this.startRigPlayback(state, performance.now());
    log.info(`Activated layer ${layerIndex} with composition "${composition.name}"`);
    renderHostPort.requestRender();
  }

  /** The slot becomes visible: its clock and its fade (and the outgoing fades) start now. */
  private startRigPlayback(state: LayerCompState, now: number): void {
    state.anchorStartedAt = now;
    if (state.fade) state.fade.startedAt = now;
    let longest = state.fade?.durationMs ?? 0;
    for (const [layerIndex, current] of this.layerStates) {
      if (current !== state) continue;
      for (const entry of this.outgoing.get(layerIndex) ?? []) {
        if (entry.fade.startedAt === null) entry.fade.startedAt = now;
        longest = Math.max(longest, entry.fade.durationMs);
      }
    }
    this.scheduleSweep(longest);
  }

  private pushOutgoing(layerIndex: number, state: LayerCompState, seconds: number, from: number): OutgoingLayer {
    // A slot still fading out from an earlier switch leaves at once.
    for (const entry of this.outgoing.get(layerIndex) ?? []) this.disposeState(layerIndex, entry.state);
    const outgoing: OutgoingLayer = {
      state,
      fade: { startedAt: null, durationMs: Math.max(1, seconds * 1000), from },
    };
    this.outgoing.set(layerIndex, [outgoing]);
    return outgoing;
  }

  private takeOutgoing(layerIndex: number, compositionId: string): OutgoingLayer | null {
    const entries = this.outgoing.get(layerIndex);
    const index = entries?.findIndex((entry) => entry.state.compositionId === compositionId) ?? -1;
    if (!entries || index < 0) return null;
    const [entry] = entries.splice(index, 1);
    if (entries.length === 0) this.outgoing.delete(layerIndex);
    return entry;
  }

  private getVisibleLevel(state: LayerCompState, now: number): number {
    return getIncomingSlotOpacity(state.fade, now);
  }

  private getOutgoingLevel(entry: OutgoingLayer, now: number): number {
    return getOutgoingSlotOpacity(entry.fade, now, { underIncoming: false });
  }

  private sweepOutgoing(now: number): void {
    for (const [layerIndex, entries] of this.outgoing) {
      const remaining = entries.filter((entry) => {
        if (!isSlotFadeDone(entry.fade, now)) return true;
        this.disposeState(layerIndex, entry.state);
        return false;
      });
      if (remaining.length === 0) this.outgoing.delete(layerIndex);
      else this.outgoing.set(layerIndex, remaining);
    }
    for (const state of this.layerStates.values()) {
      if (state.fade && isSlotFadeDone(state.fade, now)) state.fade = null;
    }
  }

  /** Fades also end while nothing renders (slot view closed). */
  private scheduleSweep(delayMs: number): void {
    if (this.sweepTimer !== null) clearTimeout(this.sweepTimer);
    this.sweepTimer = setTimeout(() => {
      this.sweepTimer = null;
      this.sweepOutgoing(performance.now());
      if (this.outgoing.size > 0) this.scheduleSweep(100);
      renderHostPort.requestRender();
    }, Math.max(0, delayMs) + 50);
  }

  private disposeState(layerIndex: number, state: LayerCompState): void {
    if (state.pendingRig) disposeSlotRig(state.pendingRig);
    state.pendingRig = null;
    const rig = state.rig;
    state.rig = null;
    if (!rig) return;
    if (state.resourceOwnership === 'slot-deck' && state.slotIndex !== null) {
      pauseSlotRigMedia(rig);
      slotDeckManager.releaseLayerPin(state.slotIndex, layerIndex, rig);
      return;
    }
    disposeSlotRig(rig);
  }

  private scheduleRebuildCheck(): void {
    if (this.rebuildTimer !== null) clearTimeout(this.rebuildTimer);
    this.rebuildTimer = setTimeout(() => {
      this.rebuildTimer = null;
      for (const [layerIndex, state] of this.layerStates) void this.rebuildIfStale(layerIndex, state);
    }, REBUILD_DEBOUNCE_MS);
  }

  private async rebuildIfStale(layerIndex: number, state: LayerCompState): Promise<void> {
    const composition = readMedia().compositions.find((comp) => comp.id === state.compositionId);
    if (!composition || !state.rig || state.pendingRig) return;
    if (state.rig.timelineData === composition.timelineData) return;
    const rig = await createSlotRig(composition);
    if (this.layerStates.get(layerIndex) !== state || rig.status !== 'ready') {
      disposeSlotRig(rig);
      return;
    }
    attachSlotRigMedia(rig, readMedia().files, layerIndex);
    state.pendingRig = rig;
    renderHostPort.requestRender();
  }

  /** A rebuilt rig replaces the old one once its media are loaded (no blank frame). */
  private swapRebuiltRig(layerIndex: number, state: LayerCompState): void {
    const next = state.pendingRig;
    if (!next || !isRigMediaSettled(next)) return;
    const previous = state.rig;
    state.pendingRig = null;
    state.rig = next;
    state.composition = next.composition;
    if (!previous) return;
    if (state.resourceOwnership === 'slot-deck' && state.slotIndex !== null) {
      slotDeckManager.replacePinnedRig(state.slotIndex, layerIndex, previous, next);
    } else {
      disposeSlotRig(previous);
    }
  }

  private getPlaybackWindow(state: LayerCompState): PlaybackWindow {
    const configured = (readMedia().slotClipSettings ?? {})[state.compositionId];
    return resolvePlaybackWindow(state.duration, configured);
  }

  private getInitialLayerTime(compositionId: string, duration: number, initialElapsed?: number): number {
    const configured = (readMedia().slotClipSettings ?? {})[compositionId];
    return resolveInitialLayerTime(duration, configured, initialElapsed);
  }

  private requestClearLayer(layerIndex: number, state: LayerCompState): void {
    if (state.clearRequested) return;
    state.clearRequested = true;
    if (state.rig) pauseSlotRigMedia(state.rig);
    if (this.layerStates.get(layerIndex) === state) readMedia().deactivateLayer(layerIndex);
  }

  private resolveLayerPlayback(state: LayerCompState, layerIndex: number): LayerPlaybackInfo {
    const playbackWindow = this.getPlaybackWindow(state);
    const rawTime = getAnchoredLayerTime(state, performance.now());
    const decision = resolveLayerPlaybackDecision(state, playbackWindow, rawTime);

    if (decision.endAction === 'hold') {
      state.anchorTime = decision.nextAnchorTime ?? playbackWindow.trimOut;
      state.anchorStartedAt = performance.now();
      state.playbackState = decision.nextPlaybackState ?? 'paused';
    } else if (decision.endAction === 'clear') {
      state.anchorTime = decision.nextAnchorTime ?? playbackWindow.trimIn;
      state.anchorStartedAt = performance.now();
      state.playbackState = decision.nextPlaybackState ?? 'stopped';
      this.requestClearLayer(layerIndex, state);
    }

    return {
      compositionId: decision.compositionId,
      currentTime: decision.currentTime,
      trimIn: decision.trimIn,
      trimOut: decision.trimOut,
      endBehavior: decision.endBehavior,
      playbackState: decision.playbackState,
      shouldRender: decision.shouldRender && state.rig !== null,
    };
  }
}

// Singleton
export const layerPlaybackManager = new LayerPlaybackManager();
registerLiveSlotClipSource((sourceClipId, compositionId) => layerPlaybackManager.findLiveClip(sourceClipId, compositionId));
registerSlotProgramSource({
  isLive: () => layerPlaybackManager.hasActiveLayers(),
  buildProgramLayers: (ctx, proxyFrames, programFrame) => layerPlaybackManager.buildProgramLayers(ctx, proxyFrames, programFrame),
});
