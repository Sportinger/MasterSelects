import { Logger } from '../../../services/logger';
import type { TimelineStore } from '../../../stores/timeline/types';
import { markClipRegion, resolveClipRegionKind } from './clipRegionMarking';

const log = Logger.create('ClipRegion');

type MarkStore = Parameters<typeof markClipRegion>[0] &
  Parameters<typeof resolveClipRegionKind>[2] &
  Pick<TimelineStore, 'clips' | 'tracks' | 'selectedClipIds' | 'inPoint' | 'outPoint'>;

/**
 * Keyboard and menu counterpart of Ctrl+drag: marks the first selected clip the current view can
 * mark, limited to the In/Out range where one overlaps it.
 */
export function markSelectedClipRegion(store: MarkStore, clipId?: string): boolean {
  const ids = clipId ? [clipId] : [...store.selectedClipIds];
  for (const id of ids) {
    const clip = store.clips.find(candidate => candidate.id === id);
    const track = clip && store.tracks.find(candidate => candidate.id === clip.trackId);
    const kind = clip && track ? resolveClipRegionKind(clip, track, store) : null;
    if (!clip || !kind) continue;
    const start = Math.max(clip.startTime, store.inPoint ?? clip.startTime);
    const end = Math.min(clip.startTime + clip.duration, store.outPoint ?? clip.startTime + clip.duration);
    markClipRegion(store, kind, clip, end > start ? { start, end } : undefined);
    // The marked sound can be moved with the arrow keys right away.
    if (kind === 'audio') {
      requestAnimationFrame(() => {
        document.querySelector<HTMLElement>('.clip-audio-region-selection')?.focus({ preventScroll: true });
      });
    }
    return true;
  }
  log.warn(
    'Nothing to mark: select a sound clip in Audio Focus with Detailed or Spectral Audio, or a picture clip in Video Focus',
  );
  return false;
}
