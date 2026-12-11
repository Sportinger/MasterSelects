import type { TimelineClip } from '../../types/timeline';
import {
  ensureRuntimeFrameProvider,
  getPreviewRuntimeSource,
  getRuntimeFrameProvider,
  getScrubRuntimeSource,
  isProviderBackedRuntimeSource,
  updateRuntimePlaybackTime,
} from '../mediaRuntime/runtimePlayback';
import type { RuntimeFrameProvider } from '../mediaRuntime/types';
import { getNestedClipSourceTiming } from './layerBuilderNestedLayers';
import type { FrameContext } from './types';
import { Logger } from '../logger';

const log = Logger.create('VideoSyncNested');
const warnedClipIds = new Set<string>();

/**
 * Codec-provider media (HAP, ProRes, HEVC, MXF) is decoded only by its provider, as at the top level.
 * Such a clip can still own a lazy HTML element that cannot decode it; deciding by the element sent
 * HAP down the HTML path and its decoder never started (black nested preview).
 */
export function usesNestedCodecProvider(nestedClip: TimelineClip): boolean {
  return isProviderBackedRuntimeSource(nestedClip.source);
}

/**
 * Nested clips decoded by a codec provider (HAP, MXF, HEVC, ProRes) cannot be decoded by an HTML video
 * element (some still own one that never shows a frame), so the element-based nested sync failed them: inside a nested composition or a transition composition
 * their decoder was never moved and kept showing whatever frame it last had (a crossfade between
 * two MXF shots showed footage from the wrong moment). This keeps that decoder on the clip's source
 * time, the same way the top-level sync does: advance during playback, exact seek while paused.
 */
export function syncNestedCodecProviderClip(input: {
  nestedClip: TimelineClip;
  compositionTime: number;
  compositionRate: number;
  ctx: Pick<FrameContext, 'isPlaying' | 'isDraggingPlayhead' | 'hasClipDragPreview'>;
  shouldSeekPaused: (provider: RuntimeFrameProvider, time: number) => boolean;
}): boolean {
  const { nestedClip, compositionTime, compositionRate, ctx, shouldSeekPaused } = input;
  const source = nestedClip.source;
  if (source?.type !== 'video' || !isProviderBackedRuntimeSource(source)) return false;
  const localTime = compositionTime - nestedClip.startTime;
  if (localTime < 0 || localTime >= nestedClip.duration) return false;

  const timing = getNestedClipSourceTiming(nestedClip, localTime);
  const time = timing.sourceTime;
  // Exactly the session the nested layer builder reads (resolveRuntimeLayerBuilderVideoSource with a
  // shared preview session): a decoder in any other session is never drawn.
  const runtimeSource = ctx.isDraggingPlayhead || ctx.hasClipDragPreview
    ? getScrubRuntimeSource(source, nestedClip.trackId, true)
    : getPreviewRuntimeSource(source, nestedClip.trackId, true);
  updateRuntimePlaybackTime(runtimeSource, time);
  const provider = getRuntimeFrameProvider(runtimeSource);
  if (!provider) {
    void ensureRuntimeFrameProvider(runtimeSource, 'interactive', time).then((started) => {
      // Without a decoder the clip stays empty: say so once instead of showing silent black.
      if (started || warnedClipIds.has(nestedClip.id)) return;
      warnedClipIds.add(nestedClip.id);
      log.warn(`Nested clip "${nestedClip.name}" has no decoder for its codec and stays empty`, {
        clipId: nestedClip.id,
        mediaFileId: source.mediaFileId ?? nestedClip.mediaFileId,
      });
    }, (error: unknown) => log.warn(`Nested clip "${nestedClip.name}": decoder start failed`, error));
    return true;
  }
  const playingForward = ctx.isPlaying && !timing.isHold && timing.sourceRate * compositionRate > 0;
  if (playingForward && provider.advanceToTime) {
    provider.advanceToTime(time);
  } else if (shouldSeekPaused(provider, time)) {
    provider.seek(time);
  }
  return true;
}
