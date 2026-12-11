import type { TimelineClip, TimelineTrack } from '../../../types/timeline';
import { announceEditRejection } from '../../../services/editRejection';
import { findNewClipOverlaps } from '../helpers/clipTrackRoom';
import { getActiveCompositionFrameRate } from './activeCompositionFrameRate';
import { resultFromWarnings } from './editOperationResults';
import type { TimelineEditOperationSource, TimelineEditResult } from './types';
import { formatNumber, t } from '../../../i18n';

function formatSeconds(time: number): string {
  return `${Number(time.toFixed(2))} s`;
}

/** The same time for a person, in the notation of the interface language. */
function displaySeconds(time: number): string {
  return t('{seconds} s', { seconds: formatNumber(Number(time.toFixed(2)), { useGrouping: false }) });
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
  // The person reads the notice in the interface language; the warning for tools stays English.
  if (source !== 'ai-tool' && source !== 'guided-replay') {
    announceEditRejection(new Error(t('"{clip}" would overlap "{other}" on {track} ({start} to {end}).', {
      clip: overlap.clip.name,
      other: overlap.other.name,
      track: tracks.find(track => track.id === overlap.clip.trackId)?.name ?? t('the track'),
      start: displaySeconds(overlap.startTime),
      end: displaySeconds(overlap.endTime),
    })));
  }
  return resultFromWarnings(operationId, [{
    code: 'clip-overlap',
    message,
    clipId: overlap.clip.id,
    trackId: overlap.clip.trackId,
  }]);
}
