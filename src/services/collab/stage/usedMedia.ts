import type { TimelineClip } from '../../../types/timeline';

/** Media that clips show or play, also inside nested compositions. */
export function usedMedia(clips: readonly TimelineClip[], found = new Set<string>()): Set<string> {
  for (const clip of clips) {
    const id = clip.source?.mediaFileId ?? clip.mediaFileId;
    if (id) found.add(id);
    if (clip.nestedClips) usedMedia(clip.nestedClips, found);
  }
  return found;
}
