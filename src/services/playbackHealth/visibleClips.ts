import { isProviderBackedRuntimeSource } from '../mediaRuntime/runtimePlayback';
import type { RuntimeBackedSource } from '../mediaRuntime/runtimePlaybackPlanning';

type HtmlVideoHealthClip = {
  id: string;
  trackId?: string;
  source?: {
    videoElement?: HTMLVideoElement;
    runtimeSourceId?: string;
    runtimeSessionKey?: string;
    webCodecsPlayer?: {
      isFullMode?: () => boolean;
    } | null;
  } | null;
};

/**
 * Only an element that actually presents the clip has HTML health. A codec
 * provider (ProRes, HAP, MXF, HEVC) owns the picture of its source, and its
 * element usually cannot decode the media at all: its readyState 0 and frozen
 * currentTime are not a stall and must not trigger element recovery.
 */
export function shouldMonitorHtmlVideoHealth(clip: HtmlVideoHealthClip): boolean {
  if (clip.source?.webCodecsPlayer?.isFullMode?.()) return false;
  return !isProviderBackedRuntimeSource(clip.source as RuntimeBackedSource | null | undefined);
}

export function getVisibleHtmlVideoClipsAtPlayhead<TClip extends HtmlVideoHealthClip>(
  ctx: {
    clipsAtTime: TClip[];
    tracks: unknown[];
    videoTracks: unknown[];
    visibleVideoTrackIds: Set<string>;
  }
): TClip[] {
  const seenClipIds = new Set<string>();
  const seenVideos = new Set<HTMLVideoElement>();
  const result: TClip[] = [];

  for (const clip of ctx.clipsAtTime) {
    const video = clip.source?.videoElement;
    const hasTrackMetadata = ctx.tracks.length > 0 || ctx.videoTracks.length > 0;
    const trackVisible = hasTrackMetadata && clip.trackId
      ? ctx.visibleVideoTrackIds.has(clip.trackId)
      : true;
    if (!video || !clip.trackId || !trackVisible) {
      continue;
    }
    if (seenClipIds.has(clip.id) || seenVideos.has(video)) {
      continue;
    }

    seenClipIds.add(clip.id);
    seenVideos.add(video);
    result.push(clip);
  }

  return result;
}
