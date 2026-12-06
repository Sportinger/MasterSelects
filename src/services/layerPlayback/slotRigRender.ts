// Render layers of a slot rig (slotRig.ts) at its layer's clock, through the
// editor's nested-composition builder. MIDI live values (midiLiveValues.ts) apply
// to the rig's clips by their source clip id, so a knob that drives a clip of the
// slot composition also drives it while the slot plays on a live layer; values of a slot
// knob only to the rig of its own composition (duplicated slots share clip ids). The slot
// is the program picture: it fits the program frame whatever its own size.

import type { Layer, NestedCompositionData } from '../../types/layers';
import type { TimelineClip } from '../../types/timeline';
import { getPreviewRenderReferenceSize } from '../../engine/render/renderReferenceSize';
import { calculateFitToFrameScale } from '../../utils/sourcePixelScale';
import { compositionPixelSizeOf, type CompositionPixelSize } from '../../utils/parentPositionFrame';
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
  compositionId: string | null = null,
): TimelineClip[] | undefined {
  if (!clips?.length || !hasMIDILiveValues()) return clips;
  let result: TimelineClip[] | null = null;
  for (let index = 0; index < clips.length; index++) {
    const clip = clips[index];
    const sourceId = sourceIds.get(clip.id) ?? clip.id;
    let next = clip;
    if (hasMIDILiveValues(sourceId, compositionId)) {
      const effects = applyMIDILiveValuesToEffects(sourceId, clip.effects ?? [], compositionId);
      const transform = applyMIDILiveValuesToTransform(sourceId, clip.transform, compositionId);
      if (effects !== (clip.effects ?? []) || transform !== clip.transform) {
        next = { ...clip, effects, transform };
      }
    }
    const nestedClips = applyMIDILiveValuesToSlotRigClips(clip.nestedClips, sourceIds, compositionId);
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
  const nestedClips = applyMIDILiveValuesToSlotRigClips(root.nestedClips, frame.rig.sourceIds, frame.rig.compositionId);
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

/**
 * The composition-space frame a live layer composites in: the preview's render reference
 * (the active composition, or the output resolution without one), else the active
 * composition of the frame context. Null when neither is known.
 */
export function resolveSlotProgramFrameSize(ctx: Pick<FrameContext, 'activeCompId' | 'compositionById'>): CompositionPixelSize | null {
  return getPreviewRenderReferenceSize()
    ?? compositionPixelSizeOf(ctx.compositionById.get(ctx.activeCompId))
    ?? null;
}

/**
 * Uniform layer scale that fits a slot composition into the program frame (centred,
 * letterboxed when the aspects differ). Layer scale 1 means native source pixels
 * (utils/sourcePixelScale.ts): at scale 1 a 3840×2160 slot covered twice a 1920×1080
 * program and a 1920×1080 slot half a 3840×2160 one. Without a known frame, 1.
 */
export function resolveSlotRigFitScale(
  composition: { width?: number; height?: number },
  frame: CompositionPixelSize | null | undefined,
): number {
  const size = compositionPixelSizeOf(composition);
  if (!size || !frame || !compositionPixelSizeOf(frame)) return 1;
  return calculateFitToFrameScale(size.width, size.height, frame.width, frame.height);
}

/** The full-frame layer that shows a rig on a live layer. */
export function buildSlotRigLayer(params: {
  id: string;
  name: string;
  frame: SlotRigFrame;
  opacity: number;
  ctx: FrameContext;
  proxyFrames: LayerBuilderProxyFrames;
  /** Program frame the layer fits; defaults to resolveSlotProgramFrameSize(ctx). */
  programFrame?: CompositionPixelSize | null;
}): Layer | null {
  const built = buildSlotRigInnerLayers(params.frame, params.ctx, params.proxyFrames);
  if (!built || built.layers.length === 0) return null;
  const { composition } = params.frame.rig;
  const fitScale = resolveSlotRigFitScale(
    composition,
    params.programFrame === undefined ? resolveSlotProgramFrameSize(params.ctx) : params.programFrame,
  );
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
    scale: { x: fitScale, y: fitScale },
    rotation: { x: 0, y: 0, z: 0 },
  };
}
