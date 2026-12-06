// Media of a slot rig (slotRig.ts): video elements for every video clip in the
// rig's tree, audio elements for its top-level audio clips, image elements for
// images. The rig owns them; a live layer syncs them to its own clock.

import type { TimelineClip } from '../../types/timeline';
import { isVectorAnimationSourceType } from '../../types/vectorAnimation';
import type { MediaFile } from '../../stores/mediaStore/types';
import { blobUrlManager } from '../../stores/timeline/helpers/blobUrlManager';
import { mediaRuntimeRegistry } from '../mediaRuntime/registry';
import { renderHostPort } from '../render/renderHostPort';
import type { TimelineImageHydrationHandle } from '../timeline/imageRuntimeHydrator';
import {
  releaseReportedClipRuntimeResources,
  reportClipRuntimeResources,
} from '../timeline/runtimeResourceReporting';
import { vectorAnimationRuntimeManager } from '../vectorAnimation/VectorAnimationRuntimeManager';
import { getNestedClipSourceTime } from '../layerBuilder/layerBuilderNestedSourceTiming';
import {
  loadAudioForLayerClip,
  loadImageForLayerClip,
  loadVideoForLayerClip,
  type LayerClipMediaHost,
} from './clipMediaLoaders';
import type { LayerPlaybackInfo } from './layerPlaybackState';
import { syncAudioClipToPlayback, syncVideoClipToPlayback } from './mediaSync';
import { forEachSlotRigClip, getSlotRigRoot, type SlotRig } from './slotRig';

function cleanupVideoElement(video: HTMLVideoElement): void {
  video.pause();
  renderHostPort.cleanupVideo(video);
  video.removeAttribute('src');
  video.src = '';
  try {
    video.load();
  } catch {
    // Browser teardown can race media loading; releasing GPU/cache state is the important part.
  }
}

/** Number of media elements a rig holds or loads (decoder budget of prepared slots). */
export function countSlotRigMediaClips(rig: SlotRig): number {
  let count = 0;
  forEachSlotRigClip(getSlotRigRoot(rig)?.nestedClips, (clip) => {
    const type = clip.source?.type;
    if (type === 'video' || type === 'audio') count += 1;
  });
  return count;
}

/** Attach media elements to the rig's clips. Elements show as they finish loading. */
export function attachSlotRigMedia(rig: SlotRig, files: readonly MediaFile[], layerIndexForLabels = 0): void {
  const root = getSlotRigRoot(rig);
  if (!root || rig.status === 'disposed') return;
  const pendingVideoDisposers = new Map<string, () => void>();
  const pendingImageHydrations = new Map<string, TimelineImageHydrationHandle>();
  const ownerId = (clipId: string) => `slot-rig:${rig.id}:${clipId}`;
  const host: LayerClipMediaHost = {
    pendingVideoDisposers,
    pendingImageHydrations,
    getRuntimeOwnerId: (_layerIndex, clipId) => ownerId(clipId),
    isClipActive: () => rig.status !== 'disposed',
    cleanupVideoElement,
    disposePendingVideo: (id) => pendingVideoDisposers.get(id)?.(),
    reportClipResources: (layerIndex, clip) => reportClipRuntimeResources({
      policyId: 'background',
      ownerId: ownerId(clip.id),
      ownerType: 'clip',
      clip,
      label: `Slot layer ${layerIndex} clip resource`,
      tags: ['background-layer', 'slot-rig'],
    }),
  };
  const mediaClips: TimelineClip[] = [];

  forEachSlotRigClip(root.nestedClips, (clip, depth) => {
    const type = clip.source?.type;
    const mediaFileId = clip.mediaFileId ?? clip.source?.mediaFileId;
    const url = mediaFileId ? files.find((file) => file.id === mediaFileId)?.url : undefined;
    if (!url || !mediaFileId) return;
    if (type === 'video' && !clip.source?.videoElement) {
      clip.isLoading = true;
      mediaClips.push(clip);
      loadVideoForLayerClip(host, clip, layerIndexForLabels, url, mediaFileId);
    } else if (type === 'audio' && depth === 0 && !clip.source?.audioElement) {
      clip.isLoading = true;
      mediaClips.push(clip);
      loadAudioForLayerClip(host, clip, layerIndexForLabels, url, mediaFileId);
    } else if (type === 'image' && !clip.source?.imageElement) {
      const imageUrl = clip.source?.imageUrl ?? url;
      clip.isLoading = true;
      mediaClips.push(clip);
      loadImageForLayerClip(host, clip, layerIndexForLabels, imageUrl);
    }
  });

  rig.disposeMedia = () => {
    for (const handle of pendingImageHydrations.values()) handle.cancel();
    pendingImageHydrations.clear();
    for (const dispose of [...pendingVideoDisposers.values()]) dispose();
    forEachSlotRigClip(getSlotRigRoot(rig)?.nestedClips, (clip) => {
      const id = ownerId(clip.id);
      releaseReportedClipRuntimeResources('background', id);
      const source = clip.source;
      if (source?.videoElement) cleanupVideoElement(source.videoElement);
      if (source?.audioElement) {
        source.audioElement.pause();
        source.audioElement.src = '';
        source.audioElement.load();
      }
      if (source?.imageElement && mediaClips.includes(clip)) {
        source.imageElement.removeAttribute('src');
        source.imageElement.src = '';
      }
      if (isVectorAnimationSourceType(source?.type)) {
        vectorAnimationRuntimeManager.destroyClipRuntime(clip.id, source.type);
      }
      if (source?.runtimeSourceId && source.runtimeSessionKey) {
        mediaRuntimeRegistry.releaseSession(source.runtimeSourceId, source.runtimeSessionKey);
        mediaRuntimeRegistry.releaseRuntime(source.runtimeSourceId, id);
      }
      blobUrlManager.revokeAll(clip.id);
    });
  };
}

function isClipAt(clip: TimelineClip, time: number): boolean {
  return time >= clip.startTime && time < clip.startTime + clip.duration;
}

function syncClips(
  clips: readonly TimelineClip[] | undefined,
  compositionTime: number,
  playback: LayerPlaybackInfo,
  depth: number,
): void {
  for (const clip of clips ?? []) {
    if (clip.isComposition && clip.nestedClips?.length) {
      const active = Number.isFinite(compositionTime) && isClipAt(clip, compositionTime);
      const innerTime = active ? getNestedClipSourceTime(clip, compositionTime - clip.startTime) : Number.NaN;
      syncClips(clip.nestedClips, innerTime, playback, depth + 1);
      continue;
    }
    const source = clip.source;
    if (!source?.videoElement && !(depth === 0 && source?.audioElement)) continue;
    const clipPlayback: LayerPlaybackInfo = Number.isFinite(compositionTime)
      ? { ...playback, currentTime: compositionTime }
      : { ...playback, shouldRender: false };
    if (source.videoElement) syncVideoClipToPlayback(clip, clipPlayback);
    if (depth === 0 && source.audioElement) syncAudioClipToPlayback(clip, clipPlayback);
  }
}

/** Follow the layer clock with the rig's video and audio elements. */
export function syncSlotRigMedia(rig: SlotRig, playback: LayerPlaybackInfo): void {
  if (rig.status === 'disposed') return;
  syncClips(getSlotRigRoot(rig)?.nestedClips, playback.currentTime, playback, 0);
}

/** Pause every media element of a rig (paused layer, rig waiting in a deck). */
export function pauseSlotRigMedia(rig: SlotRig): void {
  forEachSlotRigClip(getSlotRigRoot(rig)?.nestedClips, (clip) => {
    clip.source?.videoElement?.pause();
    clip.source?.audioElement?.pause();
  });
}
