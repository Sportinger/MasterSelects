// SlotDeckManager - prepared slot decks for instant live triggers (docs/Features/Slot-Grid.md).
// Every filled slot of the visible grid gets its composition hydrated as a slot rig
// (layerPlayback/slotRig.ts) before it is triggered. Triggering a prepared slot hands
// its rig to the live layer (layerPlaybackManager) without loading anything; when the
// layer lets go, the rig goes back to its deck, paused and still warm.
//
// Rigs without media cost a little memory only. Rigs with video or audio hold media
// elements (decoders), so at most SLOT_DECK_MEDIA_CAP of them stay prepared; the least
// recently used one is released first. Edited compositions are prepared again.

import { flags } from '../engine/featureFlags';
import type { SlotDeckState } from '../stores/mediaStore/types';
import { useMediaStore } from '../stores/mediaStore';
import { getSlotLayerIndex } from '../stores/mediaStore/slotGridGeometry';
import { Logger } from './logger';
import { createSlotRig, disposeSlotRig, type SlotRig } from './layerPlayback/slotRig';
import { attachSlotRigMedia, countSlotRigMediaClips, pauseSlotRigMedia } from './layerPlayback/slotRigMedia';

const log = Logger.create('SlotDeck');
export const SLOT_DECK_MEDIA_CAP = 8;
const REPREPARE_DEBOUNCE_MS = 400;

interface SlotDeckEntry {
  slotIndex: number;
  compositionId: string;
  rig: SlotRig | null;
  status: SlotDeckState['status'];
  mediaClipCount: number;
  pinnedLayerIndex: number | null;
  lastPreparedAt: number | null;
  lastActivatedAt: number | null;
  lastUsedAt: number;
  lastError: string | null;
  /** Bumped on every (re)preparation: stale async results are dropped. */
  generation: number;
  /** Composition data of the last preparation attempt (a failure is not retried for it). */
  preparedFrom: unknown;
}

export interface SlotDeckManagerSnapshot {
  mediaCap: number;
  deckCount: number;
  pinnedDeckCount: number;
  states: SlotDeckState[];
}

/** The one store read of this service. */
function readMedia() {
  return useMediaStore.getState();
}

function toDeckState(entry: SlotDeckEntry): SlotDeckState {
  return {
    slotIndex: entry.slotIndex,
    compositionId: entry.compositionId,
    status: entry.status,
    preparedClipCount: entry.rig?.sourceIds.size ?? 0,
    readyClipCount: entry.status === 'warm' || entry.status === 'hot' ? entry.rig?.sourceIds.size ?? 0 : 0,
    firstFrameReady: entry.status === 'warm' || entry.status === 'hot',
    decoderMode: entry.mediaClipCount > 0 ? 'html' : 'unknown',
    lastPreparedAt: entry.lastPreparedAt,
    lastActivatedAt: entry.lastActivatedAt,
    lastError: entry.lastError,
    pinnedLayerIndex: entry.pinnedLayerIndex,
  };
}

class SlotDeckManager {
  private decks = new Map<number, SlotDeckEntry>();
  private reprepareTimer: ReturnType<typeof setTimeout> | null = null;
  private unsubscribeCompositions: (() => void) | null = null;

  constructor() {
    (globalThis as typeof globalThis & { __slotDeckManager?: SlotDeckManager }).__slotDeckManager = this;
  }

  /**
   * Edited compositions are prepared again. Subscribed on first use, not at module load:
   * the media store imports modules that import this one.
   */
  private ensureSubscribed(): void {
    if (this.unsubscribeCompositions) return;
    this.unsubscribeCompositions = useMediaStore.subscribe(
      (state) => state.compositions,
      () => this.scheduleReprepare(),
    );
  }

  /** Prepare the slot's composition (no-op when its deck is already current). */
  prepareSlot(slotIndex: number, compositionId: string): void {
    if (!flags.useWarmSlotDecks) return;
    this.ensureSubscribed();
    const existing = this.decks.get(slotIndex);
    const composition = readMedia().compositions.find((comp) => comp.id === compositionId);
    if (!composition) return;
    if (existing && existing.compositionId === compositionId) {
      if (existing.pinnedLayerIndex !== null) return;
      const attempted = existing.preparedFrom === composition.timelineData;
      if (attempted && (existing.status === 'warming' || existing.status === 'failed')) return;
      if (existing.rig && existing.rig.timelineData === composition.timelineData) return;
    }
    if (existing && existing.compositionId !== compositionId) this.disposeSlot(slotIndex);

    const entry: SlotDeckEntry = this.decks.get(slotIndex) ?? {
      slotIndex,
      compositionId,
      rig: null,
      status: 'warming',
      mediaClipCount: 0,
      pinnedLayerIndex: null,
      lastPreparedAt: null,
      lastActivatedAt: null,
      lastUsedAt: Date.now(),
      lastError: null,
      generation: 0,
      preparedFrom: undefined,
    };
    entry.generation += 1;
    entry.preparedFrom = composition.timelineData;
    if (!entry.rig) entry.status = 'warming';
    this.decks.set(slotIndex, entry);
    this.pushState(entry);
    const generation = entry.generation;

    void createSlotRig(composition).then((rig) => {
      if (this.decks.get(slotIndex) !== entry || entry.generation !== generation || entry.pinnedLayerIndex !== null) {
        disposeSlotRig(rig);
        return;
      }
      if (rig.status === 'failed') {
        disposeSlotRig(rig);
        entry.status = entry.rig ? entry.status : 'failed';
        entry.lastError = rig.lastError;
        this.pushState(entry);
        return;
      }
      attachSlotRigMedia(rig, readMedia().files, getSlotLayerIndex(slotIndex));
      pauseSlotRigMedia(rig);
      if (entry.rig) disposeSlotRig(entry.rig);
      entry.rig = rig;
      entry.mediaClipCount = countSlotRigMediaClips(rig);
      entry.status = 'warm';
      entry.lastError = null;
      entry.lastPreparedAt = Date.now();
      this.pushState(entry);
      this.enforceMediaCap(slotIndex);
      log.debug(`Prepared slot ${slotIndex} (${composition.name})`);
    });
  }

  disposeSlot(slotIndex: number): void {
    const entry = this.decks.get(slotIndex);
    if (!entry) return;
    this.decks.delete(slotIndex);
    entry.generation += 1;
    if (entry.rig && entry.pinnedLayerIndex === null) disposeSlotRig(entry.rig);
    // A pinned rig stays with its live layer, which now owns it (releaseLayerPin disposes it).
    readMedia().setSlotDeckState?.(slotIndex, { ...toDeckState(entry), status: 'disposed', compositionId: null });
  }

  disposeAll(): void {
    for (const slotIndex of Array.from(this.decks.keys())) this.disposeSlot(slotIndex);
  }

  /** The prepared rig of a slot, pinned to a live layer; null when it is not ready. */
  adoptRig(slotIndex: number, compositionId: string, layerIndex: number): SlotRig | null {
    const entry = this.decks.get(slotIndex);
    if (!entry?.rig || entry.compositionId !== compositionId || entry.pinnedLayerIndex !== null) return null;
    if (entry.status !== 'warm' && entry.status !== 'hot') return null;
    const composition = readMedia().compositions.find((comp) => comp.id === compositionId);
    if (composition && entry.rig.timelineData !== composition.timelineData) return null;
    entry.pinnedLayerIndex = layerIndex;
    entry.status = 'hot';
    entry.lastActivatedAt = Date.now();
    entry.lastUsedAt = Date.now();
    this.pushState(entry);
    return entry.rig;
  }

  /** A live layer lets go of a deck's rig: back to warm, or disposed when the deck moved on. */
  releaseLayerPin(slotIndex: number, layerIndex: number, rig?: SlotRig): void {
    const entry = this.decks.get(slotIndex);
    if (!entry || entry.pinnedLayerIndex !== layerIndex || (rig && entry.rig !== rig)) {
      if (rig) disposeSlotRig(rig);
      return;
    }
    entry.pinnedLayerIndex = null;
    entry.status = entry.rig ? 'warm' : 'cold';
    entry.lastUsedAt = Date.now();
    this.pushState(entry);
    this.enforceMediaCap();
    // An edit while the slot was live: prepare the newer composition now.
    this.scheduleReprepare();
  }

  /** The live layer rebuilt a deck rig after an edit; the deck keeps the new one. */
  replacePinnedRig(slotIndex: number, layerIndex: number, previous: SlotRig, next: SlotRig): void {
    const entry = this.decks.get(slotIndex);
    disposeSlotRig(previous);
    if (!entry || entry.pinnedLayerIndex !== layerIndex || entry.rig !== previous) return;
    entry.rig = next;
    entry.mediaClipCount = countSlotRigMediaClips(next);
    entry.lastPreparedAt = Date.now();
    this.pushState(entry);
  }

  getSlotState(slotIndex: number): SlotDeckState | null {
    const entry = this.decks.get(slotIndex);
    return entry ? toDeckState(entry) : null;
  }

  getSnapshot(): SlotDeckManagerSnapshot {
    const states = Array.from(this.decks.values())
      .map(toDeckState)
      .sort((left, right) => left.slotIndex - right.slotIndex);
    return {
      mediaCap: SLOT_DECK_MEDIA_CAP,
      deckCount: states.length,
      pinnedDeckCount: states.filter((state) => state.pinnedLayerIndex !== null).length,
      states,
    };
  }

  private pushState(entry: SlotDeckEntry): void {
    if (this.decks.get(entry.slotIndex) !== entry) return;
    readMedia().setSlotDeckState?.(entry.slotIndex, toDeckState(entry));
  }

  /** Release the least recently used unpinned media rigs above the cap. */
  private enforceMediaCap(preserveSlotIndex?: number): void {
    const mediaDecks = Array.from(this.decks.values())
      .filter((entry) => entry.rig && entry.mediaClipCount > 0 && entry.pinnedLayerIndex === null);
    let excess = mediaDecks.length - SLOT_DECK_MEDIA_CAP;
    for (const entry of mediaDecks.toSorted((a, b) => a.lastUsedAt - b.lastUsedAt)) {
      if (excess <= 0) break;
      if (entry.slotIndex === preserveSlotIndex) continue;
      disposeSlotRig(entry.rig!);
      entry.rig = null;
      entry.status = 'cold';
      this.pushState(entry);
      excess -= 1;
    }
  }

  private scheduleReprepare(): void {
    if (this.reprepareTimer !== null) clearTimeout(this.reprepareTimer);
    this.reprepareTimer = setTimeout(() => {
      this.reprepareTimer = null;
      const { compositions } = readMedia();
      for (const entry of Array.from(this.decks.values())) {
        if (!entry.rig || entry.pinnedLayerIndex !== null) continue;
        const composition = compositions.find((comp) => comp.id === entry.compositionId);
        if (composition && entry.rig.timelineData !== composition.timelineData) {
          this.prepareSlot(entry.slotIndex, entry.compositionId);
        }
      }
    }, REPREPARE_DEBOUNCE_MS);
  }
}

export const slotDeckManager = new SlotDeckManager();
