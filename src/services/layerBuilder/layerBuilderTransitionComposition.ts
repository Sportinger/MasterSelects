import { normalizeSolidClipSize } from '../timeline/solidClipSize';
import type { Composition } from '../../stores/mediaStore/types';
import { cloneAudioParameterSources } from '../parameterSources/audioParameterContext';
import { DEFAULT_TRANSFORM } from '../../stores/timeline/constants';
import type { ActiveTransitionPlan } from '../../stores/timeline/editOperations/transitionPlanner';
import type { Keyframe } from '../../types/keyframes';
import type {
  Layer,
  SerializableClip,
  TimelineClip,
  TimelineClipSource,
  TimelineTrack,
} from '../../types';
import { isVectorAnimationSourceType } from '../../types/vectorAnimation';
import { getRuntimeTransition } from '../../transitions';
import { calculateFitToFrameScale } from '../../utils/sourcePixelScale';
import {
  createTimelineMathSceneCanvasRuntime,
  createTimelineTransitionOverlayCanvasRuntime,
  renderTimelineSolidCanvasRuntime,
  renderTimelineTextCanvasRuntime,
} from '../timeline/timelineGeneratedCanvasRuntime';
import { buildMaterializedLightLeakTimelineData } from '../timeline/transitionCompositionLightLeakTemplate';
import { buildTransitionTimelineData } from '../timeline/transitionCompositionRecipeTemplate';
import {
  resolveTransitionCompositionMediaDuration,
  serializeFallbackClip,
} from '../timeline/transitionCompositionSourceClips';
import { buildLayerBuilderNestedLayers } from './layerBuilderNestedLayerBuilder';
import type { LayerBuilderProxyFrames } from './layerBuilderProxyFrames';
import { createTransitionNestedCompositionLayers } from './transitionNestedCompositionLayer';
import type { FrameContext } from './types';
import { resolveTimelineDataTracks } from '../../stores/timeline/trackGroups/trackGroupEffectiveState';

const generatedCanvasCache = new Map<string, HTMLCanvasElement>();

type TransitionCompositionMediaFileLike = { file?: File; width?: number; height?: number };

export interface TransientTransitionCompositionInput {
  activeTransition: ActiveTransitionPlan;
  parentCompositionId: string;
  width: number;
  height: number;
  frameRate: number;
  getMediaDuration: (mediaFileId: string) => number | undefined;
  getClipKeyframes?: (clipId: string) => readonly Keyframe[] | undefined;
}

export type TransitionCompositionSourceResolver = (
  clip: SerializableClip,
  runtimeClip: TimelineClip | null,
  composition: Composition,
) => TimelineClipSource | null | undefined;

function createPlaceholderFile(name: string): File {
  return typeof File !== 'undefined'
    ? new File([], name || 'transition-comp')
    : ({} as File);
}

function clone<T>(value: T): T {
  return structuredClone(value);
}

function optionalClone<T>(value: T | undefined): T | undefined {
  return value === undefined ? undefined : clone(value);
}

function serializeTransitionSource(
  clip: TimelineClip,
  getClipKeyframes: TransientTransitionCompositionInput['getClipKeyframes'],
): SerializableClip {
  const keyframes = getClipKeyframes?.(clip.id);
  return {
    ...serializeFallbackClip(clip),
    ...(keyframes?.length ? { keyframes: clone([...keyframes]) } : {}),
  };
}

/** Builds the same mapped-v3 scene used by a saved transition without persisting it. */
export function createTransientTransitionComposition(
  input: TransientTransitionCompositionInput,
): Composition | null {
  const { activeTransition, parentCompositionId, width, height, frameRate, getMediaDuration, getClipKeyframes } = input;
  const transition = activeTransition.outgoingClip.transitionOut;
  if (!transition) return null;

  const outgoingSource = serializeTransitionSource(activeTransition.outgoingClip, getClipKeyframes);
  const incomingSource = serializeTransitionSource(activeTransition.incomingClip, getClipKeyframes);
  const outgoingMediaDuration = resolveTransitionCompositionMediaDuration(outgoingSource, getMediaDuration);
  const incomingMediaDuration = resolveTransitionCompositionMediaDuration(incomingSource, getMediaDuration);
  if (outgoingMediaDuration === null || incomingMediaDuration === null) return null;

  const resolvedTransition = { ...transition, duration: activeTransition.plan.resolvedDuration };
  const generated = transition.type === 'light-leak'
    ? buildMaterializedLightLeakTimelineData({
        outgoingClip: activeTransition.outgoingClip,
        incomingClip: activeTransition.incomingClip,
        transition: resolvedTransition,
        plan: activeTransition.plan,
        serializableClips: [outgoingSource, incomingSource],
        outgoingMediaDuration,
        incomingMediaDuration,
      })
    : buildTransitionTimelineData({
        outgoingClip: activeTransition.outgoingClip,
        incomingClip: activeTransition.incomingClip,
        transition: resolvedTransition,
        plan: activeTransition.plan,
        serializableClips: [outgoingSource, incomingSource],
        outgoingMediaDuration,
        incomingMediaDuration,
        frameSize: { width, height },
      });
  const timelineData = generated.timelineData;

  return {
    id: `transition-preview:${parentCompositionId}:${transition.id}`,
    name: `Transition - ${getRuntimeTransition(transition.type)?.name ?? transition.type}`,
    type: 'composition',
    parentId: parentCompositionId,
    createdAt: 0,
    width,
    height,
    frameRate,
    duration: timelineData.duration,
    backgroundColor: '#000000',
    timelineData,
    transitionComp: {
      ...generated.link,
      parentCompositionId,
      bodyStart: 0,
      bodyEnd: timelineData.duration,
      paddingBefore: 0,
      paddingAfter: 0,
    },
  };
}

function matchesLinkedClipId(clipId: string, baseId: string): boolean {
  return clipId === baseId || clipId.startsWith(`${baseId}:`);
}

function getClipMediaIds(clip: TimelineClip): Set<string> {
  return new Set(
    [clip.mediaFileId, clip.source?.mediaFileId].filter((id): id is string => !!id)
  );
}

function getLinkedRuntimeClip(
  clip: SerializableClip,
  composition: Composition,
  activeTransition: ActiveTransitionPlan,
): TimelineClip | null {
  const link = composition.transitionComp;
  if (link?.kind === 'transition-comp') {
    if (matchesLinkedClipId(clip.id, link.linkedOutgoingClipId)) {
      return activeTransition.outgoingClip;
    }
    if (matchesLinkedClipId(clip.id, link.linkedIncomingClipId)) {
      return activeTransition.incomingClip;
    }
  }

  if (!clip.mediaFileId) return null;
  if (getClipMediaIds(activeTransition.outgoingClip).has(clip.mediaFileId)) {
    return activeTransition.outgoingClip;
  }
  if (getClipMediaIds(activeTransition.incomingClip).has(clip.mediaFileId)) {
    return activeTransition.incomingClip;
  }
  return null;
}

function getGeneratedCanvas(cacheKey: string, factory: (current?: HTMLCanvasElement) => HTMLCanvasElement): HTMLCanvasElement {
  const next = factory(generatedCanvasCache.get(cacheKey));
  generatedCanvasCache.set(cacheKey, next);
  return next;
}

function buildGeneratedSource(
  clip: SerializableClip,
  composition: Composition,
): TimelineClipSource | null {
  const dimensions = { width: composition.width, height: composition.height };
  const mediaFileId = clip.mediaFileId || undefined;
  const naturalDuration = clip.naturalDuration ?? clip.duration;
  const cacheKey = `${composition.id}:${clip.id}:${clip.sourceType}:${composition.width}x${composition.height}`;

  if (clip.sourceType === 'transition-overlay' && clip.transitionOverlay) {
    return {
      type: 'transition-overlay',
      mediaFileId,
      naturalDuration,
      transitionOverlay: clip.transitionOverlay,
      textCanvas: createTimelineTransitionOverlayCanvasRuntime({
        overlay: clip.transitionOverlay,
        dimensions,
      }),
    };
  }

  if (clip.sourceType === 'solid') {
    return {
      type: 'solid',
      mediaFileId,
      naturalDuration,
      textCanvas: getGeneratedCanvas(cacheKey, currentCanvas =>
        renderTimelineSolidCanvasRuntime({
          color: clip.solidColor ?? '#000000',
          currentCanvas,
          dimensions,
          size: normalizeSolidClipSize(clip.solidSize),
        })
      ),
    };
  }

  if (clip.sourceType === 'text' && clip.textProperties) {
    return {
      type: 'text',
      mediaFileId,
      naturalDuration,
      textCanvas: getGeneratedCanvas(cacheKey, currentCanvas =>
        renderTimelineTextCanvasRuntime({
          textProperties: clip.textProperties!,
          currentCanvas,
          dimensions,
        })
      ),
    };
  }

  if (clip.sourceType === 'math-scene' && clip.mathScene) {
    return {
      type: 'math-scene',
      mediaFileId,
      naturalDuration,
      textCanvas: createTimelineMathSceneCanvasRuntime({
        mathScene: clip.mathScene,
        duration: clip.duration,
        dimensions,
      }),
    };
  }

  return {
    type: clip.sourceType,
    mediaFileId,
    naturalDuration,
    vectorAnimationSettings: clip.vectorAnimationSettings,
    modelSequence: clip.modelSequence,
    gaussianSplatSequence: clip.gaussianSplatSequence,
    threeDEffectorsEnabled: clip.threeDEffectorsEnabled,
    meshType: clip.meshType,
    cameraSettings: clip.cameraSettings,
    splatEffectorSettings: clip.splatEffectorSettings,
    gaussianBlendshapes: clip.gaussianBlendshapes,
    gaussianSplatSettings: clip.gaussianSplatSettings,
  } as TimelineClipSource;
}

function buildHydratedSource(
  clip: SerializableClip,
  runtimeClip: TimelineClip | null,
  composition: Composition,
  resolveSource?: TransitionCompositionSourceResolver,
): TimelineClipSource | null {
  const resolvedSource = resolveSource?.(clip, runtimeClip, composition);
  if (resolvedSource !== undefined) {
    return resolvedSource;
  }

  if (runtimeClip?.source) {
    return {
      ...runtimeClip.source,
      type: runtimeClip.source.type ?? clip.sourceType,
      mediaFileId: clip.mediaFileId || runtimeClip.source.mediaFileId || runtimeClip.mediaFileId,
      naturalDuration: clip.naturalDuration ?? runtimeClip.source.naturalDuration ?? runtimeClip.duration,
    };
  }

  return buildGeneratedSource(clip, composition);
}

function buildHydratedTransform(
  clip: SerializableClip,
  composition: Composition,
  mediaFile: TransitionCompositionMediaFileLike | undefined,
) {
  const transform = clip.transform ? clone(clip.transform) : clone(DEFAULT_TRANSFORM);
  const link = composition.transitionComp;
  const isBakedDatamoshClip = link?.templateType === 'datamosh-baked'
    && clip.id === `transition-comp:${link.parentTransitionId}:datamosh`;
  const sourceWidth = mediaFile?.width;
  const sourceHeight = mediaFile?.height;
  if (
    !isBakedDatamoshClip
    || typeof sourceWidth !== 'number'
    || typeof sourceHeight !== 'number'
    || sourceWidth <= 0
    || sourceHeight <= 0
  ) {
    return transform;
  }

  // The codec bake is deliberately resolution-capped. It represents the
  // complete transition frame, so restore it to the composition footprint.
  const fitScale = calculateFitToFrameScale(
    sourceWidth,
    sourceHeight,
    composition.width,
    composition.height,
  );
  return {
    ...transform,
    scale: {
      ...transform.scale,
      x: transform.scale.x * fitScale,
      y: transform.scale.y * fitScale,
    },
  };
}

function hydrateTransitionClip(
  clip: SerializableClip,
  composition: Composition,
  activeTransition: ActiveTransitionPlan,
  mediaFileById?: ReadonlyMap<string, TransitionCompositionMediaFileLike>,
  resolveSource?: TransitionCompositionSourceResolver,
): TimelineClip {
  const runtimeClip = getLinkedRuntimeClip(clip, composition, activeTransition);
  const mediaFile = clip.mediaFileId ? mediaFileById?.get(clip.mediaFileId) : undefined;
  const hydrated: TimelineClip & { keyframes?: SerializableClip['keyframes'] } = {
    id: clip.id,
    trackId: clip.trackId,
    name: clip.name,
    file: runtimeClip?.file ?? mediaFile?.file ?? createPlaceholderFile(clip.name),
    startTime: clip.startTime,
    duration: clip.duration,
    inPoint: clip.inPoint,
    outPoint: clip.outPoint,
    source: buildHydratedSource(clip, runtimeClip, composition, resolveSource),
    mediaFileId: clip.mediaFileId || runtimeClip?.mediaFileId || runtimeClip?.source?.mediaFileId,
    signalAssetId: clip.signalAssetId,
    signalRefId: clip.signalRefId,
    signalRenderAdapterId: clip.signalRenderAdapterId,
    linkedClipId: clip.linkedClipId,
    linkedGroupId: clip.linkedGroupId,
    ...((runtimeClip?.parentClipId ?? clip.parentClipId)
      ? { parentClipId: runtimeClip?.parentClipId ?? clip.parentClipId }
      : {}),
    videoState: optionalClone(clip.videoState),
    audioState: optionalClone(clip.audioState),
    waveform: clip.waveform,
    waveformChannels: clip.waveformChannels,
    transform: buildHydratedTransform(clip, composition, mediaFile),
    sourceRect: optionalClone(clip.sourceRect),
    effects: clone(clip.effects ?? []),
    // The grade comes from the live clip: the transition composition stores a copy taken when the
    // transition was made, so later grade edits (another version, new values, a camera-wide grade)
    // would show only after the transition and the picture jumped at its end (2026-11-17).
    colorCorrection: optionalClone(runtimeClip?.colorCorrection ?? clip.colorCorrection),
    nodeGraph: clip.nodeGraph ? { ...optionalClone(clip.nodeGraph)!, parameterSources: cloneAudioParameterSources(clip.nodeGraph.parameterSources) } : undefined,
    masks: optionalClone(clip.masks),
    transcript: optionalClone(clip.transcript),
    transcriptStatus: clip.transcriptStatus,
    analysis: optionalClone(clip.analysis),
    analysisStatus: clip.analysisStatus,
    sceneDescriptions: optionalClone(clip.sceneDescriptions),
    sceneDescriptionStatus: clip.sceneDescriptionStatus,
    reversed: clip.reversed,
    timeRemap: optionalClone(clip.timeRemap),
    speed: clip.speed,
    preservesPitch: clip.preservesPitch,
    followsLinkedVideoSpeed: clip.followsLinkedVideoSpeed,
    textProperties: optionalClone(clip.textProperties),
    text3DProperties: optionalClone(clip.text3DProperties),
    solidColor: clip.solidColor,
    solidSize: optionalClone(clip.solidSize),
    transitionOverlay: optionalClone(clip.transitionOverlay),
    midiData: optionalClone(clip.midiData),
    mathScene: optionalClone(clip.mathScene),
    motion: optionalClone(clip.motion),
    transitionIn: optionalClone(clip.transitionIn),
    transitionOut: optionalClone(clip.transitionOut),
    transitionSourceTimeOverride: clip.transitionSourceTimeOverride,
    transitionSourceHold: clip.transitionSourceHold,
    transitionSourceMap: optionalClone(clip.transitionSourceMap),
    transitionRecipeBlendWindows: optionalClone(clip.transitionRecipeBlendWindows),
    // The shader mask of Clock, pattern, Noise and Blocks transitions (driven by transitionRender.progress keyframes).
    transitionRender: optionalClone(clip.transitionRender),
    is3D: clip.is3D,
    meshType: clip.meshType,
    isLoading: false,
  };

  if (clip.keyframes?.length) {
    hydrated.keyframes = clone(clip.keyframes);
  }
  if (isVectorAnimationSourceType(clip.sourceType) && hydrated.source) {
    hydrated.source.vectorAnimationSettings = clip.vectorAnimationSettings;
  }

  return hydrated;
}

export function hydrateTransitionCompositionTimeline(params: {
  composition: Composition;
  activeTransition: ActiveTransitionPlan;
  mediaFileById?: ReadonlyMap<string, TransitionCompositionMediaFileLike>;
  resolveSource?: TransitionCompositionSourceResolver;
}): { clips: TimelineClip[]; tracks: TimelineTrack[] } {
  const { composition, activeTransition, mediaFileById, resolveSource } = params;
  const timelineData = composition.timelineData;
  return {
    tracks: (timelineData?.tracks ?? []) as TimelineTrack[],
    clips: (timelineData?.clips ?? []).map(clip =>
      hydrateTransitionClip(clip, composition, activeTransition, mediaFileById, resolveSource)
    ),
  };
}

export function getTransitionCompositionTime(
  activeTransition: ActiveTransitionPlan,
  composition: Composition,
  parentTime: number,
): number {
  const compositionDuration = Math.max(0.0001, composition.timelineData?.duration ?? composition.duration);
  const maxSampleTime = Math.max(0, compositionDuration - 0.0001);
  return Math.min(maxSampleTime, Math.max(0, parentTime - activeTransition.plan.bodyStart));
}

export interface TransitionCompositionRuntime {
  composition: Composition;
  compositionTime: number;
  nestedTimeline: { clips: TimelineClip[]; tracks: TimelineTrack[] };
  syntheticClip: TimelineClip;
}

/** Materializes the runtime clip tree shared by preview rendering and video sync. */
export function resolveTransitionCompositionRuntime(
  activeTransition: ActiveTransitionPlan,
  ctx: FrameContext,
): TransitionCompositionRuntime | null {
  const transition = activeTransition.outgoingClip.transitionOut;
  const compositionId = transition?.compositionId;
  if (!transition || compositionId === ctx.activeCompId) return null;

  const activeComposition = ctx.compositionById.get(ctx.activeCompId);
  const composition = compositionId
    ? ctx.compositionById.get(compositionId)
    : createTransientTransitionComposition({
        activeTransition,
        parentCompositionId: ctx.activeCompId,
        width: activeComposition?.width ?? 1920,
        height: activeComposition?.height ?? 1080,
        frameRate: ctx.frameRate ?? 30,
        getMediaDuration: (mediaFileId) => ctx.mediaFileById.get(mediaFileId)?.duration,
        getClipKeyframes: ctx.getClipKeyframes,
      });
  if (!composition?.timelineData || composition.transitionComp?.kind !== 'transition-comp') {
    return null;
  }

  const compositionTime = getTransitionCompositionTime(activeTransition, composition, ctx.playheadPosition);
  const nestedTimeline = hydrateTransitionCompositionTimeline({
    composition,
    activeTransition,
    mediaFileById: ctx.mediaFileById,
  });
  const duration = Math.max(0.0001, composition.timelineData.duration ?? composition.duration);
  const syntheticClip: TimelineClip = {
    id: `transition-comp-parent:${composition.id}`,
    trackId: activeTransition.outgoingClip.trackId,
    name: composition.name,
    file: createPlaceholderFile(composition.name),
    startTime: 0,
    duration,
    inPoint: 0,
    outPoint: duration,
    source: null,
    transform: clone(DEFAULT_TRANSFORM),
    effects: [],
    isComposition: true,
    compositionId: composition.id,
    nestedClips: nestedTimeline.clips,
    nestedTracks: resolveTimelineDataTracks(nestedTimeline),
    isLoading: false,
  };

  return { composition, compositionTime, nestedTimeline, syntheticClip };
}

/** The transition's layers, top first (one per blend part, see createTransitionNestedCompositionLayers). */
export function buildLayerBuilderTransitionCompositionLayers(
  activeTransition: ActiveTransitionPlan,
  layerIndex: number,
  ctx: FrameContext,
  proxyFrames: LayerBuilderProxyFrames,
): Layer[] {
  const transition = activeTransition.outgoingClip.transitionOut;
  if (!transition) return [];
  const runtime = resolveTransitionCompositionRuntime(activeTransition, ctx);
  if (!runtime) return [];
  const { composition, compositionTime, nestedTimeline, syntheticClip } = runtime;
  const nestedLayers = buildLayerBuilderNestedLayers({
    clip: syntheticClip,
    clipTime: compositionTime,
    ctx,
    proxyFrames,
    parentTransformClips: [...nestedTimeline.clips, ...ctx.clips],
    parentTransformTimelineTime: ctx.playheadPosition,
  });

  return createTransitionNestedCompositionLayers({
    transition,
    composition,
    compositionTime,
    nestedLayers,
    layerIndex,
    layerIdPrefix: ctx.activeCompId,
    sceneClips: nestedTimeline.clips,
    sceneTracks: nestedTimeline.tracks,
  });
}
