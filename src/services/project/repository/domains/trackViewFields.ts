import { ProjectTrackFields } from './fieldClassifications';

/**
 * Track fields that are view state: the repository stores them per device ('workspace'), today the height.
 * Derived from the classification, so a new workspace field of a track leaves Undo and history steps by itself
 * (decision 2026-12-09: view state never belongs to Undo).
 */
export const TRACK_VIEW_FIELDS: readonly string[] = Object.entries(ProjectTrackFields)
  .filter(([, field]) => field.class === 'workspace')
  .map(([name]) => name);

type Track = { readonly id: string };

/** Restored tracks keep the view fields the user has now; tracks that no longer exist take theirs from the restore. */
export function keepTrackViewFields<T extends Track>(restored: readonly T[], live: readonly Track[] | undefined): T[] {
  const liveById = new Map((live ?? []).map(track => [track.id, track as Record<string, unknown>]));
  return restored.map(track => {
    const current = liveById.get(track.id);
    if (!current) return track;
    const kept = Object.fromEntries(TRACK_VIEW_FIELDS.filter(name => name in current).map(name => [name, current[name]]));
    return Object.keys(kept).length ? { ...track, ...kept } : track;
  });
}

/** Whether two track lists differ only in view fields (or not at all): no history step. */
export function tracksMatchIgnoringView(next: readonly Track[], previous: readonly Track[]): boolean {
  if (next === previous) return true;
  if (next.length !== previous.length) return false;
  return next.every((track, index) => {
    const before = previous[index] as Record<string, unknown>, after = track as Record<string, unknown>;
    if (after === before) return true;
    const keys = new Set([...Object.keys(after), ...Object.keys(before)]);
    for (const key of keys) if (!TRACK_VIEW_FIELDS.includes(key) && after[key] !== before[key]) return false;
    return true;
  });
}
