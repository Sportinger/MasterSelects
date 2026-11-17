/**
 * Timeline view state saved per composition in the project workspace (never a content revision and
 * never an undo step): restored when the project opens and when the composition is switched back to.
 */
export const TIMELINE_VIEW_FIELDS = ['playheadPosition', 'zoom', 'scrollX', 'timelineSplitRatio', 'videoScrollY', 'audioScrollY'] as const;

const TRACK_FOCUS_MODES = new Set(['balanced', 'audio', 'video']);

/** The saved focus of the video/audio divider (collapsed up or down), as store fields to restore. */
export function restoredTrackFocus(value: unknown): { trackFocusMode: 'balanced' | 'audio' | 'video'; audioFocusMode: boolean } | null {
  if (typeof value !== 'string' || !TRACK_FOCUS_MODES.has(value)) return null;
  const trackFocusMode = value as 'balanced' | 'audio' | 'video';
  return { trackFocusMode, audioFocusMode: trackFocusMode === 'audio' };
}
