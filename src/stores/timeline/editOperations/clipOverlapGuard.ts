import type { TimelineClip, TimelineTrack } from '../../../types/timeline';
import { announceEditRejection } from '../../../services/editRejection';
import { findNewClipOverlaps } from '../helpers/clipTrackRoom';
import { getActiveCompositionFrameRate } from './activeCompositionFrameRate';
import { resultFromWarnings } from './editOperationResults';
import type { TimelineEditOperationSource, TimelineEditResult } from './types';

function formatSeconds(time: number): string {
  return `${Number(time.toFixed(2))} s`;
}

/**
 * The last check before a move or trim is written: clips on one track never end up
 * on top of each other. Returns the refusal, or null when the edit may be written.
 * People see the reason as "Not applied"; tools get it as the result's warning.
 */
export function refuseNewClipOverlap(
  operationId: string,
  source: TimelineEditOperationSource,
  previousClips: readonly TimelineClip[],
  nextClips: readonly TimelineClip[],
  tracks: readonly TimelineTrack[],
): TimelineEditResult | null {
  const overlap = findNewClipOverlaps(previousClips, nextClips, tracks, getActiveCompositionFrameRate())[0];
  if (!overlap) return null;
  const trackName = tracks.find(track => track.id === overlap.clip.trackId)?.name ?? 'the track';
  const message = `"${overlap.clip.name}" would overlap "${overlap.other.name}" on ${trackName} `
    + `(${formatSeconds(overlap.startTime)} to ${formatSeconds(overlap.endTime)}).`;
  if (source !== 'ai-tool' && source !== 'guided-replay') announceEditRejection(new Error(message));
  return resultFromWarnings(operationId, [{
    code: 'clip-overlap',
    message,
    clipId: overlap.clip.id,
    trackId: overlap.clip.trackId,
  }]);
}
