// Slot output ("Slot-Ausgang"): a composition flagged `slotOutput` shows the live slot program
// wherever it is nested. The program is what the Slot Grid plays on layers A-D (layer and master
// opacity, crossfades), fitted into the composition's frame. A 3D stage that nests the slot output
// on its screens therefore shows the slots on those screens, and the preview keeps showing the
// stage (LayerBuilderService). While no slot plays, the composition shows its own clips.
// docs/Features/Slot-Grid.md, "Slot Output".

import type { Layer } from '../../types/layers';
import type { TimelineClip } from '../../types/timeline';
import type { Composition } from '../../stores/mediaStore/types';
import type { CompositionPixelSize } from '../../utils/parentPositionFrame';
import { compositionPixelSizeOf } from '../../utils/parentPositionFrame';
import type { LayerBuilderProxyFrames } from '../layerBuilder/layerBuilderProxyFrames';
import type { FrameContext } from '../layerBuilder/types';
import { Logger } from '../logger';
import { SLOT_RIG_ROOT_TRACK_ID } from './slotRig';

const log = Logger.create('SlotOutput');

/** The live slot program, registered by layerPlaybackManager (no import cycle with the layer builder). */
export interface SlotProgramSource {
  /** A slot plays or fades out on some layer. */
  isLive(): boolean;
  /** All live layers, A on top, fitted into `programFrame`. */
  buildProgramLayers(ctx: FrameContext, proxyFrames: LayerBuilderProxyFrames, programFrame: CompositionPixelSize): Layer[];
}

let programSource: SlotProgramSource | null = null;

export function registerSlotProgramSource(source: SlotProgramSource | null): void {
  programSource = source;
}

/** A slot plays or fades out: slot-output compositions show the program, not their own clips. */
export function isSlotProgramLive(): boolean {
  return programSource?.isLive() ?? false;
}

export function isSlotOutputComposition(composition: Pick<Composition, 'slotOutput'> | null | undefined): boolean {
  return composition?.slotOutput === true;
}

type NestingClip = Pick<TimelineClip, 'isComposition' | 'compositionId'>;

/**
 * True when `clips` nest a slot-output composition at any depth. Deeper levels are read from the
 * stored compositions; every composition is visited once.
 */
export function clipsContainSlotOutput(
  clips: readonly NestingClip[] | undefined,
  compositionById: ReadonlyMap<string, Composition>,
  visited: Set<string> = new Set(),
): boolean {
  for (const clip of clips ?? []) {
    if (!clip.isComposition || !clip.compositionId) continue;
    const composition = compositionById.get(clip.compositionId);
    if (isSlotOutputComposition(composition)) return true;
    if (visited.has(clip.compositionId)) continue;
    visited.add(clip.compositionId);
    if (clipsContainSlotOutput(composition?.timelineData?.clips, compositionById, visited)) return true;
  }
  return false;
}

/** The composition clip nests a slot-output composition directly. */
export function isSlotOutputClip(clip: NestingClip, ctx: Pick<FrameContext, 'compositionById'>): boolean {
  return Boolean(clip.isComposition && clip.compositionId && isSlotOutputComposition(ctx.compositionById.get(clip.compositionId)));
}

// One program per frame and frame size: eight screens of one stage share it.
let frameCache: { now: number; layersBySize: Map<string, Layer[]> } | null = null;
let buildingProgram = false;
const loopWarnings = new Set<string>();

/**
 * Inner layers of a composition clip that nests a slot output: the live slot program fitted into
 * the composition's frame. Null when the clip nests no slot output or no slot is live; the clip then
 * shows its own clips. A slot output inside a playing slot (a slot that plays the stage itself)
 * stays empty there, because the program cannot contain itself; that is logged once.
 */
export function buildSlotOutputLayers(
  clip: NestingClip & Partial<Pick<TimelineClip, 'trackId'>>,
  ctx: FrameContext,
  proxyFrames: LayerBuilderProxyFrames,
): Layer[] | null {
  // A slot playing the slot output itself shows its own clips.
  if (!clip.isComposition || !clip.compositionId || clip.trackId === SLOT_RIG_ROOT_TRACK_ID) return null;
  const composition = ctx.compositionById.get(clip.compositionId);
  if (!composition || !isSlotOutputComposition(composition) || !programSource?.isLive()) return null;

  if (buildingProgram) {
    if (!loopWarnings.has(composition.id)) {
      loopWarnings.add(composition.id);
      log.warn(`Slot output "${composition.name}" is inside a playing slot; it stays empty there (the program cannot show itself)`);
    }
    return [];
  }

  const frame = compositionPixelSizeOf(composition) ?? { width: 1920, height: 1080 };
  const sizeKey = `${frame.width}x${frame.height}`;
  if (frameCache?.now !== ctx.now) frameCache = { now: ctx.now, layersBySize: new Map() };
  const cached = frameCache.layersBySize.get(sizeKey);
  if (cached) return cached;

  buildingProgram = true;
  try {
    const layers = programSource.buildProgramLayers(ctx, proxyFrames, frame);
    frameCache.layersBySize.set(sizeKey, layers);
    return layers;
  } finally {
    buildingProgram = false;
  }
}

/** Test hook: forget the frame cache and the logged loops. */
export function resetSlotOutputStateForTests(): void {
  frameCache = null;
  buildingProgram = false;
  loopWarnings.clear();
}
