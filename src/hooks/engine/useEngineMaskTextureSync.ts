import { useCallback, useEffect, useRef } from 'react';
import { Logger } from '../../services/logger';
import { renderHostPort } from '../../services/render/renderHostPort';
import { evaluateCompositionClipMasks } from '../../services/compositionRender/keyframeEvaluation';
import { evaluateTransitionMappedAnimation } from '../../services/compositionRender/transitionMappedAnimation';
import { useMediaStore } from '../../stores/mediaStore';
import { useSAM2Store, maskToImageData } from '../../stores/sam2Store';
import { useTimelineStore } from '../../stores/timeline';
import { applyClipDragPreview } from '../../stores/timeline/clipDragPreview';
import { applyMaskEditPreview } from '../../stores/timeline/maskEditPreview';
import {
  DEFAULT_TRANSITION_PLACEMENT,
  findActiveTransitionPlanForTrack,
} from '../../stores/timeline/editOperations/transitionPlanner';
import type { ClipMask, MaskVertex } from '../../types/masks';
import { generateMaskTexture } from '../../utils/maskRenderer';

const log = Logger.create('Engine');
const MASK_TEXTURE_DRAG_THROTTLE_MS = 33;
const MASK_TEXTURE_DRAG_MAX_EDGE = 384;
const MASK_TEXTURE_PLAYBACK_MAX_EDGE = 960;
/**
 * After a composition switch, masks first render at playback size (a 4K mask costs about
 * 50 ms at full size, a composition with ten of them half a second before its first frame);
 * the full-size pass follows when this time has passed.
 */
export const MASK_TEXTURE_SWITCH_REFINE_MS = 400;

export function resolvePreviewMaskTexturePlan(input: {
  width: number;
  height: number;
  isPlaying: boolean;
  maskDragging: boolean;
}): {
  width: number;
  height: number;
  scale: number;
  cacheSuffix: string;
  maxFeatherQualityScale?: number;
} {
  const maxEdge = input.maskDragging
    ? MASK_TEXTURE_DRAG_MAX_EDGE
    : input.isPlaying
      ? MASK_TEXTURE_PLAYBACK_MAX_EDGE
      : Number.POSITIVE_INFINITY;
  const scale = Math.min(1, maxEdge / Math.max(1, input.width, input.height));
  const width = Math.max(1, Math.round(input.width * scale));
  const height = Math.max(1, Math.round(input.height * scale));

  return {
    width,
    height,
    scale,
    cacheSuffix: input.maskDragging
      ? `drag_${width}x${height}`
      : input.isPlaying
        ? `playback_${width}x${height}`
        : 'full',
    ...(input.maskDragging
      ? { maxFeatherQualityScale: 0.5 }
      : input.isPlaying && scale < 1
        ? { maxFeatherQualityScale: 0.75 }
        : {}),
  };
}

function getMaskShapeHash(masks: ClipMask[]): string {
  return masks.map(m =>
    `${m.enabled !== false}|${m.compositeEnabled !== false}|${m.inverted}|${m.closed}|${m.mode}|` +
    `${m.vertices.map((v: MaskVertex) => [
      v.x.toFixed(4),
      v.y.toFixed(4),
      v.handleIn.x.toFixed(4),
      v.handleIn.y.toFixed(4),
      v.handleOut.x.toFixed(4),
      v.handleOut.y.toFixed(4),
    ].join(',')).join(';')}|` +
    `${m.position.x.toFixed(4)},${m.position.y.toFixed(4)},${(m.rotation ?? 0).toFixed(3)}|` +
    `${(m.feather || 0).toFixed(2)}|${m.featherQuality ?? 50}|` +
    `${Object.entries(m.edgeFeathers ?? {})
      .toSorted(([a], [b]) => a.localeCompare(b))
      .map(([edgeId, feather]) => `${edgeId}:${feather.toFixed(2)}`)
      .join(';')}`
  ).join('||');
}

interface MaskRenderOptions {
  cacheSuffix?: string;
  featherScale?: number;
  maxFeatherQualityScale?: number;
}

export function useEngineMaskTextureSync(isEngineReady: boolean): (
  force?: boolean,
  timelineTime?: number,
) => void {
  const maskVersionRef = useRef<Map<string, string>>(new Map());
  const mediaFiles = useMediaStore(state => state.files);
  const compositions = useMediaStore(state => state.compositions);

  const processClipMask = useCallback((
    clip: { id: string; masks?: ClipMask[] },
    engineDimensions: { width: number; height: number },
    options: MaskRenderOptions = {},
  ): boolean => {
    const sam2State = useSAM2Store.getState();
    if (sam2State.isActive && sam2State.currentClipId === clip.id && sam2State.liveMask) {
      const mask = sam2State.liveMask;
      const maskImageData = maskToImageData(mask.maskData, mask.width, mask.height, sam2State.inverted);
      const cacheKey = clip.id;
      const sam2Version = `sam2_${mask.maskData.length}_${sam2State.inverted}_${engineDimensions.width}x${engineDimensions.height}`;
      if (maskVersionRef.current.get(cacheKey) !== sam2Version) {
        maskVersionRef.current.set(cacheKey, sam2Version);
        renderHostPort.updateMaskTexture(clip.id, maskImageData);
        return true;
      }
      return false;
    }

    if (clip.masks && clip.masks.length > 0) {
      const maskVersion = `${getMaskShapeHash(clip.masks)}_${engineDimensions.width}x${engineDimensions.height}_${options.cacheSuffix ?? 'full'}`;
      const cacheKey = clip.id;
      const prevVersion = maskVersionRef.current.get(cacheKey);

      if (maskVersion !== prevVersion) {
        maskVersionRef.current.set(cacheKey, maskVersion);

        const maskImageData = generateMaskTexture(
          clip.masks,
          engineDimensions.width,
          engineDimensions.height,
          {
            featherScale: options.featherScale,
            maxFeatherQualityScale: options.maxFeatherQualityScale,
          },
        );

        if (maskImageData) {
          log.debug(`Generated mask texture for clip ${clip.id}: ${engineDimensions.width}x${engineDimensions.height}, masks: ${clip.masks.length}`);
          renderHostPort.updateMaskTexture(clip.id, maskImageData);
        } else {
          renderHostPort.removeMaskTexture(clip.id);
        }
        return true;
      }
    } else if (clip.id) {
      const cacheKey = clip.id;
      if (maskVersionRef.current.has(cacheKey)) {
        maskVersionRef.current.delete(cacheKey);
        renderHostPort.removeMaskTexture(clip.id);
        return true;
      }
    }
    return false;
  }, []);

  const lastMaskTextureUpdate = useRef(0);
  const switchPreviewUntil = useRef(0);

  const updateMaskTextures = useCallback((force = false, timelineTime?: number) => {
    const {
      clips: storeClips,
      tracks,
      playheadPosition,
      maskDragging,
      maskEditPreview,
      clipDragPreview,
      isPlaying,
      getInterpolatedMasks,
    } = useTimelineStore.getState();
    const clips = applyClipDragPreview(storeClips, clipDragPreview);
    const effectivePlayheadPosition = timelineTime ?? playheadPosition;

    if (maskDragging && !force) {
      const now = performance.now();
      if (now - lastMaskTextureUpdate.current < MASK_TEXTURE_DRAG_THROTTLE_MS) {
        return;
      }
      lastMaskTextureUpdate.current = now;
    }

    const engineDimensions = renderHostPort.getOutputDimensions();
    const maskTexturePlan = resolvePreviewMaskTexturePlan({
      ...engineDimensions,
      isPlaying: isPlaying || performance.now() < switchPreviewUntil.current,
      maskDragging,
    });
    const maskDimensions = {
      width: maskTexturePlan.width,
      height: maskTexturePlan.height,
    };
    const renderOptions = maskTexturePlan.cacheSuffix === 'full'
      ? undefined
      : {
          cacheSuffix: maskTexturePlan.cacheSuffix,
          featherScale: maskTexturePlan.scale,
          maxFeatherQualityScale: maskTexturePlan.maxFeatherQualityScale,
        };

    const clipsAtTime = clips.filter(c =>
      effectivePlayheadPosition >= c.startTime && effectivePlayheadPosition < c.startTime + c.duration
    );

    let changed = false;
    const activeMaskClipIds = new Set<string>();
    for (const clip of clipsAtTime) {
      activeMaskClipIds.add(clip.id);
      const clipLocalTime = effectivePlayheadPosition - clip.startTime;
      const masks = applyMaskEditPreview(
        clip.id,
        getInterpolatedMasks(clip.id, clipLocalTime),
        maskEditPreview,
      );
      changed = processClipMask({ id: clip.id, masks }, maskDimensions, renderOptions) || changed;

      // NestedCompRenderer evaluates and uploads nested masks at their own
      // composition dimensions with occurrence-specific resource IDs. Uploading
      // them here as well creates unused full-output-size textures per occurrence.
    }

    for (const track of tracks) {
      if (track.type !== 'video' || track.visible === false) continue;
      const activeTransition = findActiveTransitionPlanForTrack({
        clips,
        trackId: track.id,
        time: effectivePlayheadPosition,
        placement: DEFAULT_TRANSITION_PLACEMENT,
        edgePolicy: 'hold',
        getMediaDuration: (mediaFileId) => mediaFiles.find((file) => file.id === mediaFileId)?.duration,
      });
      const transition = activeTransition?.outgoingClip.transitionOut;
      const composition = transition?.compositionId
        ? compositions.find((candidate) => candidate.id === transition.compositionId)
        : undefined;
      if (!activeTransition || !transition || !composition?.timelineData) continue;

      const transitionDuration = Math.max(0.0001, activeTransition.plan.bodyEnd - activeTransition.plan.bodyStart);
      const progress = Math.min(
        1,
        Math.max(0, (effectivePlayheadPosition - activeTransition.plan.bodyStart) / transitionDuration),
      );
      const bodyStart = composition.timelineData.inPoint ?? composition.transitionComp?.bodyStart ?? 0;
      const bodyEnd = composition.timelineData.outPoint ??
        composition.transitionComp?.bodyEnd ??
        Math.max(bodyStart, composition.duration);
      const compositionTime = bodyStart + progress * Math.max(0.0001, bodyEnd - bodyStart);

      for (const clip of composition.timelineData.clips) {
        if (compositionTime < clip.startTime || compositionTime >= clip.startTime + clip.duration) continue;
        activeMaskClipIds.add(clip.id);
        const localTime = compositionTime - clip.startTime;
        const masks = clip.transitionSourceMap?.version === 2
          ? evaluateTransitionMappedAnimation(clip, clip.keyframes, localTime)?.masks
          : evaluateCompositionClipMasks(clip.masks, clip.keyframes, localTime);
        changed = processClipMask({ id: clip.id, masks }, maskDimensions, renderOptions) || changed;
      }
    }

    for (const clipId of maskVersionRef.current.keys()) {
      if (activeMaskClipIds.has(clipId)) continue;
      maskVersionRef.current.delete(clipId);
      renderHostPort.removeMaskTexture(clipId);
      changed = true;
    }

    if (changed) {
      renderHostPort.requestRender();
    }
  }, [compositions, mediaFiles, processClipMask]);

  useEffect(() => {
    if (!isEngineReady) return;

    updateMaskTextures();

    const unsubscribeClips = useTimelineStore.subscribe(
      (state) => state.clips,
      () => updateMaskTextures()
    );

    const unsubscribeTracks = useTimelineStore.subscribe(
      (state) => state.tracks,
      () => updateMaskTextures()
    );

    const unsubscribeKeyframes = useTimelineStore.subscribe(
      (state) => state.clipKeyframes,
      () => updateMaskTextures()
    );

    const unsubscribeMaskEditPreview = useTimelineStore.subscribe(
      (state) => state.maskEditPreview,
      () => updateMaskTextures()
    );

    let refineTimer: ReturnType<typeof setTimeout> | null = null;
    const unsubscribeComp = useMediaStore.subscribe(
      (state) => state.activeCompositionId,
      () => {
        switchPreviewUntil.current = performance.now() + MASK_TEXTURE_SWITCH_REFINE_MS;
        if (refineTimer) clearTimeout(refineTimer);
        refineTimer = setTimeout(() => {
          refineTimer = null;
          switchPreviewUntil.current = 0;
          updateMaskTextures();
        }, MASK_TEXTURE_SWITCH_REFINE_MS + 20);
        for (const clipId of maskVersionRef.current.keys()) {
          renderHostPort.removeMaskTexture(clipId);
        }
        maskVersionRef.current.clear();
        // A composition switch sets the active composition before it swaps the timeline
        // store (editorCompositionNavigation): rebuilding now would render every mask of
        // the composition being left (about 55 ms per 4K mask) and throw them away. The
        // timeline swap rebuilds through the clips subscription; this catch-up finds
        // nothing left to do then.
        queueMicrotask(() => updateMaskTextures());
      }
    );

    let wasDragging = false;
    const unsubscribeDragging = useTimelineStore.subscribe(
      (state) => state.maskDragging,
      (maskDragging) => {
        if (wasDragging && !maskDragging) {
          const { activeMaskId, clips } = useTimelineStore.getState();
          if (activeMaskId) {
            const activeClip = clips.find(c => c.masks?.some(m => m.id === activeMaskId));
            if (activeClip) {
              maskVersionRef.current.delete(activeClip.id);
            }
          }
          updateMaskTextures(true);
        }
        wasDragging = maskDragging;
      }
    );

    const unsubscribeSAM2 = useSAM2Store.subscribe(
      (state) => state.liveMask,
      () => {
        const clipId = useSAM2Store.getState().currentClipId;
        if (clipId) maskVersionRef.current.delete(clipId);
        updateMaskTextures();
      }
    );

    return () => {
      if (refineTimer) clearTimeout(refineTimer);
      unsubscribeClips();
      unsubscribeTracks();
      unsubscribeKeyframes();
      unsubscribeMaskEditPreview();
      unsubscribeComp();
      unsubscribeDragging();
      unsubscribeSAM2();
    };
  }, [isEngineReady, updateMaskTextures]);

  return updateMaskTextures;
}
