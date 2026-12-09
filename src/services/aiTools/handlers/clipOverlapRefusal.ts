import type { TimelineEditResult } from '../../../stores/timeline/editOperations/types';
import type { ToolResult } from '../types';
import { useTimelineStore } from '../../../stores/timeline';

const REFUSAL = 'clip-overlap';

/** The tool result of a refused clip edit; an overlap names both clips and the ways out. */
export function clipEditFailure(result: TimelineEditResult): ToolResult {
  const error = result.warnings.map((warning) => warning.message).join(' ');
  if (!result.warnings.some((warning) => warning.code === REFUSAL)) return { success: false, error };
  return {
    success: false,
    error: `${error} Use a free time or track, make room first, or use reorderClips to swap clips.`,
    data: { refusal: REFUSAL },
  };
}

/**
 * A new clip whose track had no room at its time goes to a free track (newClipPlacement.ts).
 * The result names that, so the caller continues with the clip's real track.
 */
export function describeTrackReroute(requestedTrackId: string, clipId: string): { trackId?: string; note?: string } {
  const state = useTimelineStore.getState();
  const trackId = state.clips.find(clip => clip.id === clipId)?.trackId;
  if (!trackId || trackId === requestedTrackId) return {};
  const name = (id: string) => state.tracks.find(track => track.id === id)?.name ?? id;
  return { trackId, note: `${name(requestedTrackId)} is occupied at that time, so the clip was placed on ${name(trackId)} (${trackId}).` };
}

export function isClipOverlapRefusal(result: Pick<ToolResult, 'success' | 'data'>): boolean {
  return !result.success && (result.data as { refusal?: unknown } | undefined)?.refusal === REFUSAL;
}
