// Slot rig: a slotted composition hydrated for live playback on a Slot Grid layer,
// independent of the editor timeline (docs/Features/Slot-Grid.md, "Live session").
//
// The rig is one synthetic composition clip whose nested clips are restored with the
// editor's nested-composition loader, so a live layer renders through the same
// nested builder as a composition clip in the editor: solids, text, effects with
// keyframes, masks, 3D models with the composition camera and nested compositions.
// Media elements (video, top-level audio, images) are owned by the rig and released
// with it. Preparing a rig before its slot is triggered makes the trigger instant.

import type { Composition } from '../../stores/mediaStore/types';
import type { CompositionTimelineData, TimelineClip } from '../../types/timeline';
import type { Keyframe } from '../../types/keyframes';
import { DEFAULT_TRANSFORM } from '../../stores/timeline/constants';
import { loadNestedClips } from '../../stores/timeline/nestedCompositionLoader';
import type { NestedCompositionStoreState } from '../../stores/timeline/nestedCompositionLoader';
import { resolveTimelineDataTracks } from '../../stores/timeline/trackGroups/trackGroupEffectiveState';
import { renderHostPort } from '../render/renderHostPort';
import { Logger } from '../logger';

const log = Logger.create('SlotRig');

let rigCounter = 0;

export type SlotRigStatus = 'warming' | 'ready' | 'failed' | 'disposed';

export interface SlotRig {
  /** Unique per rig instance; prefix of every rig clip id. */
  readonly id: string;
  readonly compositionId: string;
  /** Composition data the rig was built from (a newer one means the rig is stale). */
  readonly timelineData: CompositionTimelineData | undefined;
  composition: Composition;
  readonly duration: number;
  status: SlotRigStatus;
  lastError: string | null;
  /** Mutable store the nested loader patches (vector runtimes replace the root clip). */
  readonly store: NestedCompositionStoreState;
  /** Rig clip id -> id of the same clip in its own composition (MIDI bindings use that id). */
  readonly sourceIds: Map<string, string>;
  /** Releases the rig's media elements and runtimes. Set by slotRigMedia. */
  disposeMedia: (() => void) | null;
}

/** The current root composition clip of a rig. */
export function getSlotRigRoot(rig: SlotRig): TimelineClip | undefined {
  return rig.store.clips[0];
}

/** Track id of a rig's root clip, the slot composition itself (not a nesting of it). */
export const SLOT_RIG_ROOT_TRACK_ID = '__slot-rig__';

function createRootClip(rigId: string, composition: Composition): TimelineClip {
  const duration = Math.max(composition.timelineData?.duration ?? composition.duration ?? 0, 0.05);
  return {
    id: rigId,
    trackId: SLOT_RIG_ROOT_TRACK_ID,
    name: composition.name,
    file: new File([], composition.name || 'slot'),
    startTime: 0,
    duration,
    inPoint: 0,
    outPoint: duration,
    source: null,
    transform: { ...DEFAULT_TRANSFORM },
    effects: [],
    isComposition: true,
    compositionId: composition.id,
    nestedClips: [],
    nestedTracks: resolveTimelineDataTracks(composition.timelineData),
  };
}

/**
 * Source id of a restored nested clip: `nested-<parent id>-<source id>` (see
 * generateNestedClipId), recorded for the whole tree.
 */
export function collectSlotRigSourceIds(
  parent: TimelineClip,
  sourceIds: Map<string, string> = new Map(),
): Map<string, string> {
  const prefix = `nested-${parent.id}-`;
  for (const clip of parent.nestedClips ?? []) {
    sourceIds.set(clip.id, clip.id.startsWith(prefix) ? clip.id.slice(prefix.length) : clip.id);
    if (clip.nestedClips?.length) collectSlotRigSourceIds(clip, sourceIds);
  }
  return sourceIds;
}

/** Keyframes restored for nested clips are embedded on the clips (no timeline store entry). */
function embedKeyframes(clips: readonly TimelineClip[] | undefined, keyframes: ReadonlyMap<string, Keyframe[]>): void {
  for (const clip of clips ?? []) {
    const clipKeyframes = keyframes.get(clip.id);
    if (clipKeyframes?.length) {
      (clip as TimelineClip & { keyframes?: Keyframe[] }).keyframes = clipKeyframes;
    }
    if (clip.nestedClips?.length) embedKeyframes(clip.nestedClips, keyframes);
  }
}

/** Visit every clip of a rig (depth first, compositions before their content). */
export function forEachSlotRigClip(
  clips: readonly TimelineClip[] | undefined,
  visit: (clip: TimelineClip, depth: number) => void,
  depth = 0,
): void {
  for (const clip of clips ?? []) {
    visit(clip, depth);
    if (clip.nestedClips?.length) forEachSlotRigClip(clip.nestedClips, visit, depth + 1);
  }
}

/**
 * Restore a composition as a slot rig. The returned rig is `ready` once its clip tree
 * exists; media elements attach afterwards (slotRigMedia) and show as they load.
 */
export async function createSlotRig(composition: Composition): Promise<SlotRig> {
  rigCounter += 1;
  const rigId = `slotrig${rigCounter}`;
  const rootClip = createRootClip(rigId, composition);
  const store: NestedCompositionStoreState = {
    clips: [rootClip],
    tracks: [],
    thumbnailsEnabled: false,
    clipKeyframes: new Map(),
    invalidateCache: () => renderHostPort.requestRender(),
  };
  const rig: SlotRig = {
    id: rigId,
    compositionId: composition.id,
    timelineData: composition.timelineData,
    composition,
    duration: rootClip.duration,
    status: 'warming',
    lastError: null,
    store,
    sourceIds: new Map(),
    disposeMedia: null,
  };

  if (!composition.timelineData?.clips?.length) {
    rig.status = 'ready';
    return rig;
  }

  const deferredKeyframes = new Map<string, Keyframe[]>();
  try {
    const nestedClips = await loadNestedClips({
      compClipId: rigId,
      composition,
      get: () => store,
      set: (patch) => { Object.assign(store, patch); },
      // A slot plays its composition at the root: the editor's open composition is no cycle.
      compositionPath: [],
      deferNestedKeyframeMerge: (keyframes) => {
        keyframes.forEach((value, key) => deferredKeyframes.set(key, value));
      },
    });
    const root = store.clips[0] ?? rootClip;
    store.clips = [{ ...root, nestedClips }];
    store.clipKeyframes.forEach((value, key) => {
      if (!deferredKeyframes.has(key)) deferredKeyframes.set(key, value);
    });
    embedKeyframes(nestedClips, deferredKeyframes);
    collectSlotRigSourceIds(store.clips[0], rig.sourceIds);
    if (rig.status === 'warming') rig.status = 'ready';
  } catch (error) {
    rig.status = 'failed';
    rig.lastError = error instanceof Error ? error.message : String(error);
    log.warn('Slot composition could not be prepared', {
      compositionId: composition.id,
      compositionName: composition.name,
      error: rig.lastError,
    });
  }
  return rig;
}

export function disposeSlotRig(rig: SlotRig): void {
  if (rig.status === 'disposed') return;
  rig.status = 'disposed';
  rig.disposeMedia?.();
  rig.disposeMedia = null;
}
