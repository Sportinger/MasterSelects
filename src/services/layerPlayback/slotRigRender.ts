// Render layers of a slot rig (slotRig.ts) at its layer's clock, through the
// editor's nested-composition builder. MIDI live values (midiLiveValues.ts) apply
// to the rig's clips by their source clip id, so a knob that drives a clip of the
// slot composition also drives it while the slot plays on a live layer.

import type { Layer, NestedCompositionData } from '../../types/layers';
import type { TimelineClip } from '../../types/timeline';
import { createFrameContextAtTime } from '../layerBuilder/FrameContext';
import { buildLayerBuilderNestedLayers } from '../layerBuilder/layerBuilderNestedLayerBuilder';
import type { LayerBuilderProxyFrames } from '../layerBuilder/layerBuilderProxyFrames';
import type { FrameContext } from '../layerBuilder/types';
import {
  applyMIDILiveValuesToEffects,
  applyMIDILiveValuesToTransform,
  getMIDILiveValueRevision,
  hasMIDILiveValues,
} from '../midi/midiLiveValues';
import { getSlotRigRoot, type SlotRig } from './slotRig';

/**
 * The clip tree with live values applied. Unchanged subtrees keep their objects, so a
 * frame without live values builds from the rig's own clips.
 */
export function applyMIDILiveValuesToSlotRigClips(
  clips: TimelineClip[] | undefined,
  sourceIds: ReadonlyMap<string, string>,
): TimelineClip[] | undefined {
  if (!clips?.length || !hasMIDILiveValues()) return clips;
  let result: TimelineClip[] | null = null;
  for (let index = 0; index < clips.length; index++) {
    const clip = clips[index];
    const sourceId = sourceIds.get(clip.id) ?? clip.id;
    let next = clip;
    if (hasMIDILiveValues(sourceId)) {
      const effects = applyMIDILiveValuesToEffects(sourceId, clip.effects ?? []);
      const transform = applyMIDILiveValuesToTransform(sourceId, clip.transform);
      if (effects !== (clip.effects ?? []) || transform !== clip.transform) {
        next = { ...clip, effects, transform };
      }
    }
    const nestedClips = applyMIDILiveValuesToSlotRigClips(clip.nestedClips, sourceIds);
    if (nestedClips !== clip.nestedClips) next = { ...next, nestedClips };
    if (next !== clip) {
      result ??= [...clips];
      result[index] = next;
    }
  }
  return result ?? clips;
}

export interface SlotRigFrame {
  rig: SlotRig;
  /** Time inside the slot composition. */
  time: number;
  playing: boolean;
}

/** Inner layers of the rig's composition at `time`, or an empty list. */
export function buildSlotRigInnerLayers(
  frame: SlotRigFrame,
  ctx: FrameContext,
  proxyFrames: LayerBuilderProxyFrames,
): { layers: Layer[]; root: TimelineClip } | null {
  const root = getSlotRigRoot(frame.rig);
  if (!root || frame.rig.status !== 'ready') return null;
  const nestedClips = applyMIDILiveValuesToSlotRigClips(root.nestedClips, frame.rig.sourceIds);
  const liveRoot = nestedClips === root.nestedClips ? root : { ...root, nestedClips };
  const layerCtx = createFrameContextAtTime(ctx, frame.time, { playing: frame.playing });
  const layers = buildLayerBuilderNestedLayers({
    clip: liveRoot,
    clipTime: frame.time,
    ctx: layerCtx,
    proxyFrames,
  });
  return { layers, root: liveRoot };
}

/** The full-frame layer that shows a rig on a live layer. */
export function buildSlotRigLayer(params: {
  id: string;
  name: string;
  frame: SlotRigFrame;
  opacity: number;
  ctx: FrameContext;
  proxyFrames: LayerBuilderProxyFrames;
}): Layer | null {
  const built = buildSlotRigInnerLayers(params.frame, params.ctx, params.proxyFrames);
  if (!built || built.layers.length === 0) return null;
  const { composition } = params.frame.rig;
  const nestedComposition: NestedCompositionData = {
    compositionId: composition.id,
    layers: built.layers,
    width: composition.width,
    height: composition.height,
    frameRate: composition.frameRate,
    currentTime: params.frame.time,
    sceneClips: built.root.nestedClips,
    sceneTracks: built.root.nestedTracks,
    liveSlot: true,
    contentRevision: getMIDILiveValueRevision(),
    ...(params.frame.playing ? { realtimePreview: true } : {}),
  };
  return {
    id: params.id,
    name: params.name,
    visible: true,
    opacity: params.opacity,
    blendMode: 'normal',
    source: { type: 'image', mediaTime: params.frame.time, nestedComposition },
    effects: [],
    position: { x: 0, y: 0, z: 0 },
    scale: { x: 1, y: 1 },
    rotation: { x: 0, y: 0, z: 0 },
  };
}
