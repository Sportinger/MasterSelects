import { ProjectorTrackCollector } from '../projectorTrack/projectorTrackLayers';
import { MAX_NESTING_DEPTH } from '../../stores/timeline/constants';
import { createClipSpeedSource, resolveClipSourceTime, videoFrameSourceTime } from '../timeline/retime/clipRetime';
import type { Layer, LayerSource, NestedCompositionData } from '../../types/layers';
import type { SerializableClip, TimelineClip, TimelineTrack } from '../../types/timeline';
import type { Keyframe } from '../../types/keyframes';
import { isVectorAnimationSourceType, type VectorAnimationClipSettings } from '../../types/vectorAnimation';
import type { Composition } from '../../stores/mediaStore/types';
import { getEffectiveScale } from '../../utils/transformScale';
import { degreesToRadians, rotationDegreesToRadians } from '../../utils/rotationUnits';
import { getInterpolatedMotionLayer } from '../../utils/motionInterpolation';
import { evaluateTransitionRenderState } from '../../utils/transitionRenderInterpolation';
import { mathSceneRenderer } from '../mathScene/MathSceneRenderer';
import { resolveTransitionRecipeBlendMode } from '../timeline/transitionRecipeBlendWindows';
import {
  getRuntimeFrameProvider,
  updateRuntimePlaybackTime,
} from '../mediaRuntime/runtimePlayback';
import { proxyFrameCache } from '../proxyFrameCache';
import { vectorAnimationRuntimeManager } from '../vectorAnimation/VectorAnimationRuntimeManager';
import { getBackgroundSessionKey, getBaseLayerSource } from './sourceSetup';
import {
  evaluateCompositionClipEffects,
  evaluateCompositionClipMasks,
  evaluateCompositionClipTransform,
} from './keyframeEvaluation';
import { evaluateTransitionMappedAnimation } from './transitionMappedAnimation';
import { evaluateParameterSourceColorGrade } from '../parameterSources/parameterSourceRendering';
import type {
  CompositionClipSourceEntry,
  CompositionInfo,
  CompositionMediaFile,
  CompositionSources,
  EvaluatedLayer,
} from './sourceTypes';
import { buildCompositionTransitionLayersForTrack } from './transitionEvaluation';

type VectorSettingsReader = (clipId: string, localTime: number) => VectorAnimationClipSettings | undefined;
type ClipKeyframesReader = (clipId: string) => readonly Keyframe[] | undefined;

function getCompositionClipKeyframes(
  clip: TimelineClip,
  getClipKeyframes?: ClipKeyframesReader,
): Keyframe[] {
  const keyframes = getClipKeyframes?.(clip.id);
  if (keyframes?.length) return [...keyframes];
  const embeddedKeyframes = (clip as TimelineClip & { keyframes?: readonly Keyframe[] }).keyframes;
  return embeddedKeyframes ? [...embeddedKeyframes] : keyframes ? [...keyframes] : [];
}

export interface BackgroundVideoPlaybackOptions {
  isPlaying?: boolean;
  playbackRate?: number;
  continuousPlayback?: boolean;
}

const PAUSED_BACKGROUND_VIDEO_SEEK_THRESHOLD = 0.05;
const PLAYING_BACKGROUND_VIDEO_START_DRIFT_THRESHOLD = 0.12;
const PLAYING_BACKGROUND_VIDEO_DRIFT_THRESHOLD = 0.35;

function getSafeVideoTime(video: HTMLVideoElement, time: number): number {
  const duration = video.duration;
  if (!Number.isFinite(duration) || duration <= 0) return Math.max(0, time);
  return Math.max(0, Math.min(time, duration - 0.001));
}

function syncBackgroundVideoElement(
  video: HTMLVideoElement,
  clipTime: number,
  options: BackgroundVideoPlaybackOptions | undefined,
): void {
  const playbackRate = options?.playbackRate ?? 1;
  const canPlayContinuously =
    options?.isPlaying === true &&
    options.continuousPlayback !== false &&
    playbackRate > 0;
  const drift = Math.abs(video.currentTime - clipTime);

  if (!canPlayContinuously) {
    if (!video.paused) video.pause();
    if (!video.seeking && drift > PAUSED_BACKGROUND_VIDEO_SEEK_THRESHOLD) {
      video.currentTime = getSafeVideoTime(video, clipTime);
    }
    return;
  }

  const driftThreshold = video.paused
    ? PLAYING_BACKGROUND_VIDEO_START_DRIFT_THRESHOLD
    : PLAYING_BACKGROUND_VIDEO_DRIFT_THRESHOLD;
  if (!video.seeking && drift > driftThreshold) {
    video.currentTime = getSafeVideoTime(video, clipTime);
  }

  const safePlaybackRate = Math.min(16, Math.max(0.0625, playbackRate));
  if (Math.abs(video.playbackRate - safePlaybackRate) > 0.001) {
    video.playbackRate = safePlaybackRate;
  }
  if (!video.muted) video.muted = true;
  if (video.paused) {
    void video.play().catch(() => {});
  }
}

export function buildBackgroundVideoLayerSource(
  entry: CompositionClipSourceEntry,
  clipTime: number,
  options?: BackgroundVideoPlaybackOptions,
): LayerSource {
  const baseSource = getBaseLayerSource(entry);
  const binding = updateRuntimePlaybackTime(baseSource, clipTime, 'background');
  const runtimeProvider =
    binding?.frameProvider ?? getRuntimeFrameProvider(baseSource, 'background');
  const isRuntimeFullWebCodecs =
    !!baseSource.runtimeSourceId && !!runtimeProvider?.isFullMode();

  if (
    entry.videoElement &&
    !entry.isLiveInput &&
    !isRuntimeFullWebCodecs
  ) {
    syncBackgroundVideoElement(entry.videoElement, clipTime, options);
  }

  return {
    ...baseSource,
    mediaTime: entry.isLiveInput ? undefined : clipTime,
    targetMediaTime: entry.isLiveInput ? undefined : clipTime,
    webCodecsPlayer: runtimeProvider ?? baseSource.webCodecsPlayer,
  };
}

export function buildEvaluatedClipLayer(params: {
  compositionId: string;
  time: number;
  clipAtTime: SerializableClip | TimelineClip;
  source: CompositionClipSourceEntry;
  isActiveComposition: boolean;
  getVectorAnimationSettings: VectorSettingsReader;
  getClipKeyframes?: ClipKeyframesReader;
  opacityOverride?: number;
  playbackOptions?: BackgroundVideoPlaybackOptions;
}): EvaluatedLayer | null {
  const {
    compositionId,
    time,
    clipAtTime,
    source,
    isActiveComposition,
    getVectorAnimationSettings,
    getClipKeyframes,
    opacityOverride,
    playbackOptions,
  } = params;
  const timelineClip = clipAtTime as TimelineClip;
  const timelineLocalTime = time - clipAtTime.startTime;
  const keyframes = isActiveComposition
    ? getClipKeyframes?.(clipAtTime.id)
    : (clipAtTime as SerializableClip).keyframes;
  const mappedAnimation = timelineClip.transitionSourceMap?.version === 2
    ? evaluateTransitionMappedAnimation(timelineClip, keyframes, timelineLocalTime)
    : undefined;
  if (mappedAnimation === null) return null;
  const timing = resolveClipSourceTime(timelineClip, timelineLocalTime,
    createClipSpeedSource(timelineClip, keyframes));
  const isHold = timing.isHold;
  const defaultSpeed = timing.sourceRate * (playbackOptions?.playbackRate ?? 1);
  const clipTime = timing.sourceTime;

  const baseTransform = clipAtTime.transform || {
    position: { x: 0, y: 0, z: 0 },
    scale: { x: 1, y: 1 },
    rotation: { x: 0, y: 0, z: 0 },
    anchor: { x: 0.5, y: 0.5 },
    opacity: 1,
  };
  const transform = mappedAnimation?.transform ?? evaluateCompositionClipTransform(baseTransform, keyframes, timelineLocalTime, clipAtTime.videoInspectorSections?.stabilization, clipAtTime);
  const masks = mappedAnimation?.masks ?? evaluateCompositionClipMasks(clipAtTime.masks, keyframes, timelineLocalTime);
  const effects = mappedAnimation?.effects ?? evaluateCompositionClipEffects(clipAtTime.effects, keyframes, timelineLocalTime, clipAtTime);
  const transitionRender = evaluateTransitionRenderState(
    timelineClip.transitionRender,
    keyframes,
    timelineLocalTime,
  );

  let layerSource: EvaluatedLayer['source'] = null;
  // Codec-provider video (MXF, HAP, TurboRes, HEVC) has a decoder runtime instead of a video element.
  if (source.videoElement || (source.type === 'video' && source.runtimeSourceId)) {
    layerSource = buildBackgroundVideoLayerSource(source, videoFrameSourceTime(timing), {
      ...playbackOptions,
      playbackRate: Math.abs(defaultSpeed),
      continuousPlayback: !isHold && defaultSpeed > 0,
    });
  } else if (source.imageElement) {
    layerSource = getBaseLayerSource(source);
  } else if (isVectorAnimationSourceType(source.type)) {
    const runtimeClip =
      isActiveComposition && isVectorAnimationSourceType(timelineClip.source?.type)
        ? timelineClip
        : source.lottieClip;
    if (runtimeClip) {
      const runtimeClipLocalTime = Math.max(0, time - runtimeClip.startTime);
      vectorAnimationRuntimeManager.renderClipAtTime(
        runtimeClip,
        time,
        getVectorAnimationSettings(runtimeClip.id, runtimeClipLocalTime),
      );
      layerSource = {
        type: 'text',
        textCanvas: runtimeClip.source?.textCanvas ?? source.textCanvas,
      };
    }
  } else if (source.type === 'math-scene') {
    if (source.mathSceneClip) {
      mathSceneRenderer.renderClip(source.mathSceneClip, clipTime);
    }
    layerSource = {
      type: 'text',
      textCanvas: source.mathSceneClip?.source?.textCanvas ?? source.textCanvas,
    };
  } else if (source.textCanvas) {
    layerSource = getBaseLayerSource(source);
  }

  return {
    id: `${compositionId}-${clipAtTime.id}`,
    clipId: clipAtTime.id,
    name: clipAtTime.name,
    visible: true,
    opacity: (transform.opacity ?? 1) * (opacityOverride ?? 1),
    blendMode: resolveTransitionRecipeBlendMode(
      timelineClip.transitionRecipeBlendWindows,
      time,
      transform.blendMode || 'normal',
    ),
    source: layerSource,
    effects,
    colorCorrection: evaluateParameterSourceColorGrade(clipAtTime, keyframes ?? [], timelineLocalTime),
    position: transform.position || { x: 0, y: 0, z: 0 },
    anchor: transform.anchor ?? { x: 0, y: 0, z: 0 },
    scale: getEffectiveScale(transform.scale),
    rotation: typeof transform.rotation === 'number'
      ? degreesToRadians(transform.rotation)
      : rotationDegreesToRadians(transform.rotation ?? {}),
    sourceRect: clipAtTime.sourceRect ? { ...clipAtTime.sourceRect } : undefined,
    ...(masks?.some((mask) => mask.enabled !== false) ? { maskClipId: clipAtTime.id, maskInvert: false, masks } : {}),
    ...(transitionRender ? { transitionRender } : {}),
    sceneGraph: timelineClip.nodeGraph?.scene,
    ...(timelineClip.is3D ? { is3D: true } : {}),
  };
}

export function evaluateNestedComposition(params: {
  depth?: number;
  clip: TimelineClip;
  parentTime: number;
  parentCompId: string;
  sources: CompositionSources;
  compositions: CompositionInfo[];
  mediaFiles: CompositionMediaFile[];
  proxyEnabled: boolean;
  getVectorAnimationSettings: VectorSettingsReader;
  getClipKeyframes?: ClipKeyframesReader;
  playbackOptions?: BackgroundVideoPlaybackOptions;
  getComposition: (compositionId: string) => Composition | null | undefined;
  isCompositionReady: (compositionId: string) => boolean;
  prepareComposition: (compositionId: string) => void;
  evaluateCompositionAtTime: (
    compositionId: string,
    time: number,
    options?: { playbackOptions?: BackgroundVideoPlaybackOptions },
  ) => Layer[];
}): EvaluatedLayer | null {
  const {
    clip,
    parentTime,
    parentCompId,
    sources,
    compositions,
    mediaFiles,
    proxyEnabled,
    getVectorAnimationSettings,
    getClipKeyframes,
    playbackOptions,
    getComposition,
    isCompositionReady,
    prepareComposition,
    evaluateCompositionAtTime,
  } = params;

  const depth = params.depth ?? 0;
  if (depth >= MAX_NESTING_DEPTH) return null;
  const clipLocalTime = parentTime - clip.startTime;
  const keyframes = getCompositionClipKeyframes(clip, getClipKeyframes);
  const mappedAnimation = clip.transitionSourceMap?.version === 2
    ? evaluateTransitionMappedAnimation(clip, keyframes, clipLocalTime)
    : undefined;
  if (mappedAnimation === null) return null;
  const parentTiming = resolveClipSourceTime(clip, clipLocalTime, createClipSpeedSource(clip, keyframes));
  const nestedTime = videoFrameSourceTime(parentTiming);
  const nestedPlaybackOptions = { ...playbackOptions,
    playbackRate: (playbackOptions?.playbackRate ?? 1) * parentTiming.sourceRate };
  const referencedComposition = clip.compositionId
    ? getComposition(clip.compositionId)
    : undefined;
  const nestedComp = referencedComposition
    ?? compositions.find(c => c.id === clip.compositionId);
  const compWidth = nestedComp?.width || 1920;
  const compHeight = nestedComp?.height || 1080;

  const buildNestedCompositionLayer = (
    nestedComposition: NestedCompositionData,
  ): EvaluatedLayer => {
    const clipTransform = clip.transform || {
      position: { x: 0, y: 0, z: 0 },
      scale: { x: 1, y: 1 },
      rotation: { x: 0, y: 0, z: 0 },
      opacity: 1,
      blendMode: 'normal' as const,
    };
    const transform = mappedAnimation?.transform ?? clipTransform;
    const transitionRender = evaluateTransitionRenderState(
      clip.transitionRender,
      keyframes,
      clipLocalTime,
    );

    return {
      id: `${parentCompId}-${clip.id}`,
      clipId: clip.id,
      name: clip.name,
      visible: true,
      opacity: transform.opacity ?? 1,
      blendMode: resolveTransitionRecipeBlendMode(
        clip.transitionRecipeBlendWindows,
        parentTime,
        transform.blendMode || 'normal',
      ),
      source: {
        type: 'video',
        nestedComposition,
      },
      effects: mappedAnimation?.effects
        ?? evaluateCompositionClipEffects(clip.effects, keyframes, clipLocalTime, clip),
      colorCorrection: evaluateParameterSourceColorGrade(clip, keyframes, clipLocalTime),
      position: transform.position || { x: 0, y: 0, z: 0 },
      anchor: transform.anchor ?? { x: 0, y: 0, z: 0 },
      scale: getEffectiveScale(transform.scale),
      rotation: typeof transform.rotation === 'number'
        ? degreesToRadians(transform.rotation)
        : rotationDegreesToRadians(transform.rotation ?? {}),
      ...(mappedAnimation?.masks?.some((mask) => mask.enabled !== false)
        ? { maskClipId: clip.id, maskInvert: false, masks: mappedAnimation.masks }
        : {}),
      ...(transitionRender ? { transitionRender } : {}),
      sceneGraph: clip.nodeGraph?.scene,
    ...(clip.is3D ? { is3D: true } : {}),
    };
  };

  // Serialized composition clips retain the referenced composition ID, but
  // deliberately do not persist runtime-only nestedClips/nestedTracks. This
  // is the normal shape when a parent composition is rendered in an
  // independent preview while another composition owns the live timeline.
  if (!clip.nestedClips || !clip.nestedTracks) {
    if (!clip.compositionId || !referencedComposition) {
      return null;
    }
    if (!isCompositionReady(clip.compositionId)) {
      prepareComposition(clip.compositionId);
      return null;
    }

    const nestedLayers = evaluateCompositionAtTime(
      clip.compositionId,
      nestedTime,
      { playbackOptions: nestedPlaybackOptions },
    );
    if (nestedLayers.length === 0) {
      return null;
    }

    return buildNestedCompositionLayer({
      compositionId: clip.compositionId,
      layers: nestedLayers,
      width: compWidth,
      height: compHeight,
      currentTime: nestedTime,
    });
  }

  const nestedVideoTracks = clip.nestedTracks.filter((t: TimelineTrack) => t.type === 'video' && t.visible);
  const nestedLayers: Layer[] = [];
  const projectors = new ProjectorTrackCollector();

  // Nested renderers consume the same top-to-bottom layer contract as the main
  // renderer and reverse it once while collecting GPU layer data.
  for (let i = 0; i < nestedVideoTracks.length; i++) {
    const nestedTrack = nestedVideoTracks[i];
    projectors.begin(nestedTrack, nestedLayers);
    const transitionLayers = buildCompositionTransitionLayersForTrack({
      compositionId: clip.compositionId || clip.id,
      time: nestedTime,
      track: nestedTrack,
      trackIndex: i,
      clips: clip.nestedClips,
      sources,
      mediaFiles,
      width: compWidth,
      height: compHeight,
      isActiveComposition: false,
      getVectorAnimationSettings,
      getClipKeyframes,
      playbackOptions: nestedPlaybackOptions,
      getComposition,
      isCompositionReady,
      prepareComposition,
      evaluateCompositionAtTime,
    });
    if (transitionLayers) {
      nestedLayers.push(...transitionLayers);
      continue;
    }

    const nestedClip = clip.nestedClips.find(
      nc =>
        nc.trackId === nestedTrack.id &&
        nestedTime >= nc.startTime &&
        nestedTime < nc.startTime + nc.duration
    );

    if (!nestedClip) continue;
    if (nestedClip.isComposition) {
      const layer = evaluateNestedComposition({ ...params, clip: nestedClip,
        parentTime: nestedTime, parentCompId: clip.compositionId || clip.id,
        playbackOptions: nestedPlaybackOptions, depth: depth + 1 });
      if (layer) nestedLayers.push(layer as Layer);
      continue;
    }

    const nestedLocalTime = nestedTime - nestedClip.startTime;
    const nestedKeyframes = getCompositionClipKeyframes(nestedClip, getClipKeyframes);
    const nestedAnimation = nestedClip.transitionSourceMap?.version === 2
      ? evaluateTransitionMappedAnimation(nestedClip, nestedKeyframes, nestedLocalTime)
      : undefined;
    if (nestedAnimation === null) continue;
    const nestedTiming = resolveClipSourceTime(nestedClip, nestedLocalTime,
      createClipSpeedSource(nestedClip, nestedKeyframes));
    const nestedSpeed = nestedTiming.sourceRate * nestedPlaybackOptions.playbackRate;
    const nestedClipTime = nestedClip.source?.type === 'video'
      ? videoFrameSourceTime(nestedTiming) : nestedTiming.sourceTime;
    const nestedIsHold = nestedTiming.isHold;

    const transform = nestedAnimation?.transform ?? (nestedClip.transform || {
      position: { x: 0, y: 0, z: 0 },
      scale: { x: 1, y: 1 },
      rotation: { x: 0, y: 0, z: 0 },
      anchor: { x: 0, y: 0, z: 0 },
      opacity: 1,
      blendMode: 'normal' as const,
    });
    const transitionRender = evaluateTransitionRenderState(
      nestedClip.transitionRender,
      nestedKeyframes,
      nestedLocalTime,
    );

    const nestedMasks = nestedAnimation?.masks
      ?? evaluateCompositionClipMasks(nestedClip.masks, nestedKeyframes, nestedLocalTime);
    const baseLayer = {
      id: `${parentCompId}-nested-${nestedClip.id}`,
      name: nestedClip.name,
      visible: true,
      opacity: transform.opacity ?? 1,
      blendMode: resolveTransitionRecipeBlendMode(
        nestedClip.transitionRecipeBlendWindows,
        nestedTime,
        transform.blendMode || 'normal',
      ),
      effects: nestedAnimation?.effects ?? evaluateCompositionClipEffects(nestedClip.effects, nestedKeyframes, nestedLocalTime, nestedClip),
      position: {
        x: transform.position?.x || 0,
        y: transform.position?.y || 0,
        z: transform.position?.z || 0,
      },
      anchor: {
        x: transform.anchor?.x ?? 0,
        y: transform.anchor?.y ?? 0,
        z: transform.anchor?.z ?? 0,
      },
      scale: getEffectiveScale(transform.scale),
      rotation: rotationDegreesToRadians(transform.rotation ?? {}),
      ...(nestedMasks?.some((mask) => mask.enabled !== false)
        ? { maskClipId: nestedClip.id, maskInvert: false, masks: nestedMasks }
        : {}),
      ...(transitionRender ? { transitionRender } : {}),
      sceneGraph: nestedClip.nodeGraph?.scene,
    ...(nestedClip.is3D ? { is3D: true } : {}),
    };

    if (nestedClip.source?.videoElement) {
      const nestedMediaFile = mediaFiles.find(f =>
        f.id === nestedClip.source?.mediaFileId ||
        f.name === nestedClip.file?.name ||
        f.name === nestedClip.name
      );

      const shouldUseProxy = proxyEnabled &&
        nestedMediaFile?.proxyFps &&
        nestedMediaFile.proxyFormat !== 'mp4-all-intra' &&
        (nestedMediaFile.proxyStatus === 'ready' || nestedMediaFile.proxyStatus === 'generating');

      if (shouldUseProxy && nestedMediaFile) {
        const proxyFps = nestedMediaFile.proxyFps || 30;
        const frameIndex = Math.floor(nestedClipTime * proxyFps);
        const cachedFrame = proxyFrameCache.getCachedFrame(nestedMediaFile.id, frameIndex, proxyFps);

        if (cachedFrame) {
          nestedLayers.push({
            ...baseLayer,
            source: {
              type: 'image',
              imageElement: cachedFrame,
              mediaTime: frameIndex / proxyFps,
              targetMediaTime: nestedClipTime,
              previewPath: 'nested-proxy-image-frame',
              proxyFrameIndex: frameIndex,
            },
          } as Layer);
          continue;
        }
        void proxyFrameCache.getFrame(nestedMediaFile.id, nestedClipTime, proxyFps);
      }

      nestedLayers.push({
        ...baseLayer,
        source: buildBackgroundVideoLayerSource(
          {
            clipId: nestedClip.id,
            type: 'video',
            videoElement: nestedClip.source.videoElement,
            webCodecsPlayer: nestedClip.source.webCodecsPlayer,
            file: nestedClip.file,
            naturalDuration: nestedClip.source.naturalDuration || nestedClip.source.videoElement.duration || 0,
            runtimeSourceId: nestedClip.source.runtimeSourceId,
            runtimeSessionKey: getBackgroundSessionKey(
              parentCompId,
              nestedClip.id,
              nestedClip.source
            ),
          },
          nestedClipTime,
          {
            ...playbackOptions,
            playbackRate: nestedIsHold ? 0 : Math.abs(nestedSpeed),
            continuousPlayback:
              playbackOptions?.continuousPlayback === true &&
              !nestedIsHold &&
              nestedSpeed > 0,
          }
        ),
      } as Layer);
    } else if (nestedClip.source?.type === 'image') {
      const imageElement =
        nestedClip.source.imageElement ??
        sources.clipSources.get(nestedClip.id)?.imageElement;
      if (!imageElement) {
        continue;
      }

      nestedLayers.push({
        ...baseLayer,
        source: {
          type: 'image',
          imageElement,
        },
      } as Layer);
    } else if (nestedClip.source?.type === 'motion-shape' && nestedClip.motion?.kind === 'shape') {
      nestedLayers.push({
        ...baseLayer,
        source: {
          type: 'motion',
          motion: getInterpolatedMotionLayer(
            nestedClip,
            nestedKeyframes,
            nestedLocalTime,
          ) ?? nestedClip.motion,
        },
      } as Layer);
    } else if (nestedClip.source?.textCanvas) {
      if (isVectorAnimationSourceType(nestedClip.source.type)) {
        vectorAnimationRuntimeManager.renderClipAtTime(
          nestedClip,
          nestedTime,
          getVectorAnimationSettings(nestedClip.id, nestedLocalTime),
        );
      } else if (nestedClip.source.type === 'math-scene') {
        mathSceneRenderer.renderClip(nestedClip, nestedClipTime);
      }
      nestedLayers.push({
        ...baseLayer,
        source: {
          type: 'text',
          textCanvas: nestedClip.source.textCanvas,
        },
      } as Layer);
    }
  }

  projectors.finish(nestedLayers, { compositionId: clip.compositionId || clip.id, time: nestedTime,
    frameRate: nestedComp?.frameRate, clips: clip.nestedClips });
  if (nestedLayers.length === 0) {
    return null;
  }

  const nestedCompData: NestedCompositionData = {
    compositionId: clip.compositionId || clip.id,
    layers: nestedLayers,
    width: compWidth,
    height: compHeight,
    frameRate: nestedComp?.frameRate ?? 30,
    currentTime: nestedTime,
    sceneClips: clip.nestedClips,
    sceneTracks: clip.nestedTracks,
  };

  return buildNestedCompositionLayer(nestedCompData);
}
