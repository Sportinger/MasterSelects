import type { TimelineClip } from '../../types/timeline';

/** Avoids probing runtime media registries for clips that cannot own video. */
export function canClipOwnVideoSyncMedia(clip: TimelineClip): boolean {
  const source = clip.source;
  return !!source && (
    source.type === 'video' ||
    !!source.liveInputId ||
    !!source.videoElement ||
    !!source.webCodecsPlayer ||
    !!source.nativeDecoder ||
    (!!source.runtimeSourceId && !!source.runtimeSessionKey)
  );
}

/** Reject out-of-window and transition-owned clips before resolving their media or source clock. */
export function needsStandardWarmup(
  clip: TimelineClip,
  playhead: number,
  windowStart: number,
  windowEnd: number,
  interactive: boolean,
  transitionStarts: ReadonlyMap<string, number>,
): boolean {
  const start = clip.startTime;
  if (start > windowEnd || (transitionStarts.get(clip.id) ?? Infinity) < start) return false;
  if (start <= playhead) {
    const end = start + clip.duration;
    if (!interactive || end > playhead || end <= windowStart) return false;
  }
  return canClipOwnVideoSyncMedia(clip);
}
