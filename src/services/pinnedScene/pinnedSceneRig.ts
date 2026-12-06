// A preview panel or output pinned to a 3D composition that is not open in the editor.
//
// compositionRenderer evaluates inactive compositions from their stored clips and only knows 2D
// sources: models, lights and splats were missing, and the scene was seen through the camera of
// the composition open in the editor. A pinned scene is therefore hydrated as a slot rig
// (layerPlayback/slotRig.ts), completed with its camera, light and effector clips, and rendered
// with its own scene context (RenderSurfaceFrameContext.scene).

import type { Composition } from '../../stores/mediaStore/types';
import { useMediaStore } from '../../stores/mediaStore';
import { generateNestedClipId } from '../../stores/timeline/helpers/idGenerator';
import type { Keyframe } from '../../types/keyframes';
import type { Layer } from '../../types/layers';
import { mergeLightClipSettings } from '../../types/light';
import type { TimelineClip, TimelineTrack } from '../../types/timeline';
import { getInterpolatedClipLightSettings } from '../../utils/keyframeInterpolation';
import { referenceKey } from '../independentTargetFrameGate';
import { createFrameContext } from '../layerBuilder/FrameContext';
import { buildNestedLayerBase, getNestedClipKeyframes } from '../layerBuilder/layerBuilderNestedLayers';
import { LayerBuilderProxyFrames } from '../layerBuilder/layerBuilderProxyFrames';
import { isSlotOutputComposition, isSlotProgramLive } from '../layerPlayback/slotOutput';
import { collectSlotRigSourceIds, createSlotRig, disposeSlotRig, forEachSlotRigClip, getSlotRigRoot, type SlotRig } from '../layerPlayback/slotRig';
import { attachSlotRigMedia, syncSlotRigMedia } from '../layerPlayback/slotRigMedia';
import { buildSlotRigInnerLayers } from '../layerPlayback/slotRigRender';
import { Logger } from '../logger';
import type { RenderSurfaceSceneContext } from '../render/renderHostTypes';
import { createSceneControlClips, followsActiveComposition, sharedContentKey } from './pinnedSceneComposition';

const log = Logger.create('PinnedSceneRig');

const REBUILD_INTERVAL_MS = 500;
const UNUSED_RELEASE_MS = 10_000;
const BORROWED_TRACK: TimelineTrack = {
  id: '__borrowed__', name: 'Borrowed', type: 'video', height: 1, muted: false, visible: true, solo: false,
};

interface PinnedRig {
  rig: SlotRig;
  signature: string;
  /** Composition clip -> clip whose content it shows, or 'live' for the editor's layers. */
  borrowed: Map<string, string>;
}

interface PinnedEntry {
  current: PinnedRig | null;
  building: boolean;
  failedSignature: string | null;
  buildStartedAt: number;
  usedAt: number;
  /** Last signature and the store values it was read from. */
  signature: string;
  signatureInputs: readonly unknown[];
}

export interface PinnedSceneFrame {
  layers: Layer[];
  scene: RenderSurfaceSceneContext;
}

/** The editor's frame of the active composition, as handed to the render scheduler. */
export interface LiveCompositionFrame {
  layers: Layer[];
  compositionId: string;
}

/**
 * Everything the rig is built from: the stored clips of the composition and of the compositions
 * nested in it, and the media they use. A live-followed active composition is left out, so
 * editing it does not rebuild the stage around it.
 */
function buildSignature(composition: Composition, compositions: readonly Composition[], activeCompositionId: string | null): string {
  const files = useMediaStore.getState().files;
  const liveId = followsActiveComposition(composition, activeCompositionId) ? activeCompositionId : null;
  const parts: Array<string | number> = [`live:${liveId ?? '-'}`];
  const visited = new Set<string>();
  const visit = (current: Composition): void => {
    visited.add(current.id);
    parts.push(referenceKey(current.timelineData));
    for (const clip of current.timelineData?.clips ?? []) {
      if (clip.isComposition && clip.compositionId) {
        if (clip.compositionId === liveId || visited.has(clip.compositionId)) continue;
        const nested = compositions.find((candidate) => candidate.id === clip.compositionId);
        if (nested) visit(nested);
      } else if (clip.mediaFileId) {
        const file = files.find((candidate) => candidate.id === clip.mediaFileId);
        if (file) parts.push(referenceKey(file.file), file.url ?? '');
      }
    }
  };
  visit(composition);
  return parts.join('|');
}

/** Content of a borrowing clip: one data-only clip, so the nested builder emits its layer. */
function createBorrowedContent(clip: TimelineClip): Partial<TimelineClip> {
  return {
    nestedTracks: [BORROWED_TRACK],
    nestedClips: [{
      id: `${clip.id}-borrowed`,
      trackId: BORROWED_TRACK.id,
      name: 'Borrowed',
      file: clip.file,
      startTime: 0,
      duration: Number.MAX_SAFE_INTEGER,
      inPoint: 0,
      outPoint: Number.MAX_SAFE_INTEGER,
      source: { type: 'model', meshType: 'plane', naturalDuration: Number.MAX_SAFE_INTEGER },
      transform: clip.transform,
      effects: [],
      isLoading: false,
    }],
  };
}

async function createPinnedRig(composition: Composition, activeCompositionId: string | null, signature: string): Promise<PinnedRig> {
  const liveId = followsActiveComposition(composition, activeCompositionId) ? activeCompositionId : null;
  const rig = await createSlotRig(composition);
  const borrowed = new Map<string, string>();
  const root = getSlotRigRoot(rig);
  if (rig.status !== 'ready' || !root) return { rig, signature, borrowed };

  const visibleTracks = new Set((root.nestedTracks ?? []).filter((track) => track.visible !== false).map((track) => track.id));
  const serializedById = new Map((composition.timelineData?.clips ?? []).map((clip) => [generateNestedClipId(rig.id, clip.id), clip]));
  const owners = new Map<string, string>();
  const nestedClips: TimelineClip[] = [];
  for (const clip of root.nestedClips ?? []) {
    // A pinned preview is silent.
    if (clip.source?.type === 'audio') continue;
    const serialized = serializedById.get(clip.id);
    if (!clip.isComposition || !serialized || !visibleTracks.has(clip.trackId)) {
      nestedClips.push(clip);
      continue;
    }
    const key = sharedContentKey(serialized);
    const owner = clip.compositionId === liveId ? 'live' : key ? owners.get(key) : undefined;
    if (owner) {
      borrowed.set(clip.id, owner);
      nestedClips.push({ ...clip, ...createBorrowedContent(clip) });
      continue;
    }
    if (key) owners.set(key, clip.id);
    nestedClips.push(clip);
  }
  nestedClips.push(...createSceneControlClips(rig.id, composition));
  rig.store.clips = [{ ...root, nestedClips }];
  rig.sourceIds.clear();
  collectSlotRigSourceIds(rig.store.clips[0], rig.sourceIds);
  attachSlotRigMedia(rig, useMediaStore.getState().files);
  return { rig, signature, borrowed };
}

/** Puts the borrowed pictures in place; null while the editor's frame is not available. */
export function resolveBorrowedLayers(
  layers: Layer[],
  borrowed: ReadonlyMap<string, string>,
  liveFrame: LiveCompositionFrame | null,
  showsSlotProgram: (compositionId: string) => boolean,
): Layer[] | null {
  if (borrowed.size === 0) return layers;
  const byClipId = new Map(layers.map((layer) => [layer.sourceClipId, layer]));
  const result: Layer[] = [];
  for (const layer of layers) {
    const owner = layer.sourceClipId ? borrowed.get(layer.sourceClipId) : undefined;
    const nested = layer.source?.nestedComposition;
    if (!owner || !nested || !layer.source || showsSlotProgram(nested.compositionId)) {
      result.push(layer);
      continue;
    }
    if (owner === 'live') {
      if (liveFrame?.compositionId !== nested.compositionId) return null;
      result.push({ ...layer, source: { ...layer.source, nestedComposition: {
        ...nested, layers: liveFrame.layers, sceneClips: undefined, sceneTracks: undefined,
      } } });
      continue;
    }
    // An owner without a picture (media still loading) leaves its borrowers empty too.
    const ownerNested = byClipId.get(owner)?.source?.nestedComposition;
    if (ownerNested) result.push({ ...layer, source: { ...layer.source, nestedComposition: ownerNested } });
  }
  return result;
}

function buildLightLayers(clips: readonly TimelineClip[], tracks: readonly TimelineTrack[], time: number, size: Composition): Layer[] {
  const visible = new Set(tracks.filter((track) => track.type === 'video' && track.visible !== false).map((track) => track.id));
  const result: Layer[] = [];
  for (const clip of clips) {
    if (clip.source?.type !== 'light' || !visible.has(clip.trackId)) continue;
    const localTime = time - clip.startTime;
    if (localTime < 0 || localTime >= clip.duration) continue;
    const base = buildNestedLayerBase(clip, localTime, { clips, timelineTime: time, compositionSize: size });
    if (!base) continue;
    result.push({
      ...base.baseLayer,
      effects: [],
      is3D: true,
      source: {
        type: 'light',
        lightSettings: getInterpolatedClipLightSettings(base.keyframes, localTime, mergeLightClipSettings(clip.source.lightSettings)),
      },
    });
  }
  return result;
}

class PinnedSceneRigs {
  private readonly entries = new Map<string, PinnedEntry>();
  private readonly proxyFrames = new LayerBuilderProxyFrames();

  private createEntry(compositionId: string, now: number): PinnedEntry {
    const entry: PinnedEntry = {
      current: null, building: false, failedSignature: null, buildStartedAt: -Infinity, usedAt: now, signature: '', signatureInputs: [],
    };
    this.entries.set(compositionId, entry);
    return entry;
  }

  /**
   * The rig for a composition's current content, or the previous one while a new one is built.
   * Null: nothing to show yet. 'failed': the composition could not be hydrated.
   */
  acquire(composition: Composition, now: number): SlotRig | 'failed' | null {
    const { compositions, files, activeCompositionId } = useMediaStore.getState();
    const entry = this.entries.get(composition.id) ?? this.createEntry(composition.id, now);
    entry.usedAt = now;
    const inputs = [composition, compositions, files, activeCompositionId];
    if (inputs.some((input, index) => input !== entry.signatureInputs[index])) {
      entry.signature = buildSignature(composition, compositions, activeCompositionId);
      entry.signatureInputs = inputs;
    }
    const { signature } = entry;
    if (entry.current?.signature !== signature && entry.failedSignature !== signature
      && !entry.building && now - entry.buildStartedAt >= REBUILD_INTERVAL_MS) {
      entry.building = true;
      entry.buildStartedAt = now;
      void this.build(entry, composition, activeCompositionId, signature);
    }
    return entry.current?.rig ?? (entry.failedSignature === signature ? 'failed' : null);
  }

  private async build(entry: PinnedEntry, composition: Composition, activeCompositionId: string | null, signature: string): Promise<void> {
    try {
      const next = await createPinnedRig(composition, activeCompositionId, signature);
      if (next.rig.status !== 'ready' || this.entries.get(composition.id) !== entry) {
        if (next.rig.status === 'failed') entry.failedSignature = signature;
        disposeSlotRig(next.rig);
        return;
      }
      if (entry.current) disposeSlotRig(entry.current.rig);
      entry.current = next;
      entry.failedSignature = null;
    } catch (error) {
      entry.failedSignature = signature;
      log.warn('Pinned 3D composition could not be prepared', { compositionId: composition.id, error });
    } finally {
      entry.building = false;
    }
  }

  /** Layers and scene of a pinned composition at `time`; null keeps the target's last picture. */
  buildFrame(composition: Composition, time: number, playing: boolean, liveFrame: LiveCompositionFrame | null): PinnedSceneFrame | null {
    const pinned = this.entries.get(composition.id)?.current;
    if (!pinned) return null;
    const ctx = createFrameContext();
    syncSlotRigMedia(pinned.rig, {
      compositionId: composition.id,
      currentTime: time,
      trimIn: 0,
      trimOut: pinned.rig.duration,
      endBehavior: 'hold',
      playbackState: playing ? 'playing' : 'paused',
      shouldRender: true,
    });
    const built = buildSlotRigInnerLayers({ rig: pinned.rig, time, playing }, ctx, this.proxyFrames);
    if (!built) return null;
    const layers = resolveBorrowedLayers(built.layers, pinned.borrowed, liveFrame, (compositionId) => (
      isSlotProgramLive() && isSlotOutputComposition(ctx.compositionById.get(compositionId))
    ));
    if (!layers) return null;
    const clips = built.root.nestedClips ?? [];
    const tracks = built.root.nestedTracks ?? [];
    const clipKeyframes = new Map<string, Keyframe[]>();
    for (const clip of clips) {
      const keyframes = getNestedClipKeyframes(clip);
      if (keyframes.length > 0) clipKeyframes.set(clip.id, keyframes);
    }
    return {
      layers: [...layers, ...buildLightLayers(clips, tracks, time, composition)],
      scene: { clips, tracks, clipKeyframes },
    };
  }

  /** Pauses media nobody looks at and frees rigs that stayed unused. */
  releaseUnused(now: number): void {
    for (const [compositionId, entry] of this.entries) {
      if (now === entry.usedAt) continue;
      if (now - entry.usedAt >= UNUSED_RELEASE_MS) {
        this.release(compositionId, entry);
      } else if (entry.current) {
        forEachSlotRigClip(getSlotRigRoot(entry.current.rig)?.nestedClips, (clip) => {
          if (clip.source?.videoElement && !clip.source.videoElement.paused) clip.source.videoElement.pause();
        });
      }
    }
  }

  releaseAll(): void {
    for (const [compositionId, entry] of this.entries) this.release(compositionId, entry);
  }

  private release(compositionId: string, entry: PinnedEntry): void {
    if (entry.current) disposeSlotRig(entry.current.rig);
    entry.current = null;
    this.entries.delete(compositionId);
  }
}

export const pinnedSceneRigs = new PinnedSceneRigs();
if (import.meta.hot) import.meta.hot.dispose(() => pinnedSceneRigs.releaseAll());
