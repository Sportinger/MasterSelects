// What runs free: composition clips with `freeRun` and video track groups with
// `freeRun`. Pure helpers shared by the layer builder, the video sync and the
// render loop's demand check.
//
// Track group semantics: a free-run group behaves like a free-run composition
// clip that spans the group's content, from the first clip start to the last
// clip end on all tracks inside the group (nested groups included). While the
// playhead is inside that range, every clip on the group's tracks is evaluated at
// the group clock instead of the playhead; outside it the group shows nothing,
// as a clip outside its range would. A free-run group inside another free-run
// group runs on its own clock, and the outer group's clock decides whether it is
// in range. Only video groups run free; audio stays on the timeline.

import type { TimelineClip, TimelineTrack } from '../../types/timeline';
import type { TimelineTrackGroup } from '../../types/trackGroup';
import { getTrackGroupChain, indexTrackGroups } from '../../stores/timeline/trackGroups/trackGroupModel';
import { resolveEffectiveTracks } from '../../stores/timeline/trackGroups/trackGroupEffectiveState';
import { MAX_NESTING_DEPTH } from '../../stores/timeline/constants';

export interface FreeRunGroupWindow {
  groupId: string;
  /** Nearest enclosing free-run group; its clock decides whether this group is in range. */
  parentGroupId?: string;
  /** Video tracks whose nearest free-run group this is: they play on this group's clock. */
  trackIds: ReadonlySet<string>;
  /** Every video track inside the group, nested groups included. */
  allTrackIds: ReadonlySet<string>;
  /** First clip start on `allTrackIds`. */
  start: number;
  /** Last clip end on `allTrackIds`. */
  end: number;
}

export function freeRunCompositionClockKey(clipId: string): string {
  return `comp:${clipId}`;
}

export function freeRunGroupClockKey(groupId: string): string {
  return `group:${groupId}`;
}

const NO_WINDOWS: readonly FreeRunGroupWindow[] = [];
let windowsMemo: {
  tracks: readonly TimelineTrack[];
  trackGroups: readonly TimelineTrackGroup[];
  clips: readonly TimelineClip[];
  windows: readonly FreeRunGroupWindow[];
} | null = null;

/**
 * Free-run video groups with their content range, outer groups before inner ones.
 * Groups without clips are left out.
 */
export function resolveFreeRunTrackGroups(
  tracks: readonly TimelineTrack[],
  trackGroups: readonly TimelineTrackGroup[] | undefined,
  clips: readonly TimelineClip[],
): readonly FreeRunGroupWindow[] {
  if (!trackGroups?.some(group => group.freeRun === true)) return NO_WINDOWS;
  if (
    windowsMemo
    && windowsMemo.tracks === tracks
    && windowsMemo.trackGroups === trackGroups
    && windowsMemo.clips === clips
  ) {
    return windowsMemo.windows;
  }

  const groupsById = indexTrackGroups(trackGroups);
  type Draft = { groupId: string; parentGroupId?: string; depth: number; trackIds: Set<string>; allTrackIds: Set<string>; start: number; end: number };
  const drafts = new Map<string, Draft>();
  const groupsByTrackId = new Map<string, Draft[]>();
  const draftFor = (groupId: string, parentGroupId: string | undefined, depth: number): Draft => {
    let draft = drafts.get(groupId);
    if (!draft) {
      draft = { groupId, parentGroupId, depth, trackIds: new Set(), allTrackIds: new Set(), start: Infinity, end: -Infinity };
      drafts.set(groupId, draft);
    }
    return draft;
  };

  for (const track of tracks) {
    if (track.type !== 'video' || !track.trackGroupId) continue;
    let parentFreeRunId: string | undefined;
    let nearest: Draft | undefined;
    const enclosing: Draft[] = [];
    // Outermost first, so each group learns its nearest free-run ancestor.
    getTrackGroupChain(track.trackGroupId, groupsById).forEach((groupId, depth) => {
      if (groupsById.get(groupId)?.freeRun !== true) return;
      const draft = draftFor(groupId, parentFreeRunId, depth);
      draft.allTrackIds.add(track.id);
      enclosing.push(draft);
      nearest = draft;
      parentFreeRunId = groupId;
    });
    if (!nearest) continue;
    nearest.trackIds.add(track.id);
    groupsByTrackId.set(track.id, enclosing);
  }

  for (const clip of clips) {
    const enclosing = groupsByTrackId.get(clip.trackId);
    if (!enclosing) continue;
    const end = clip.startTime + clip.duration;
    if (!Number.isFinite(clip.startTime) || !Number.isFinite(end)) continue;
    for (const draft of enclosing) {
      if (clip.startTime < draft.start) draft.start = clip.startTime;
      if (end > draft.end) draft.end = end;
    }
  }

  const windows = [...drafts.values()]
    .filter(draft => draft.end > draft.start)
    .toSorted((a, b) => a.depth - b.depth)
    .map(({ depth: _depth, ...window }): FreeRunGroupWindow => window);
  windowsMemo = { tracks, trackGroups, clips, windows };
  return windows;
}

/** Window lookup by group id. */
export function indexFreeRunGroupWindows(
  windows: readonly FreeRunGroupWindow[],
): Map<string, FreeRunGroupWindow> {
  return new Map(windows.map(window => [window.groupId, window]));
}

const NO_TRACK_IDS: ReadonlySet<string> = new Set();

/**
 * Video tracks of free-run groups that are in range at `playhead` (outermost groups;
 * their inner groups included). Their clips can show at any time of the group.
 */
export function getFreeRunGroupTrackIdsInRange(
  tracks: readonly TimelineTrack[],
  trackGroups: readonly TimelineTrackGroup[] | undefined,
  clips: readonly TimelineClip[],
  playhead: number,
): ReadonlySet<string> {
  const windows = resolveFreeRunTrackGroups(tracks, trackGroups, clips);
  if (windows.length === 0) return NO_TRACK_IDS;
  const epsilon = 1e-6;
  const trackIds = new Set<string>();
  for (const window of windows) {
    if (window.parentGroupId || playhead + epsilon < window.start || playhead >= window.end) continue;
    for (const trackId of window.allTrackIds) trackIds.add(trackId);
  }
  return trackIds;
}

const freeRunCompositionMemo = new WeakMap<readonly TimelineClip[], boolean>();

/** True when a composition clip runs free or holds a free-run composition at any depth. */
export function containsFreeRunComposition(clip: TimelineClip, depth = 0): boolean {
  if (!clip.isComposition) return false;
  if (clip.freeRun === true) return true;
  const nested = clip.nestedClips;
  if (!nested?.length || depth >= MAX_NESTING_DEPTH) return false;
  const cached = freeRunCompositionMemo.get(nested);
  if (cached !== undefined) return cached;
  const result = nested.some(child => containsFreeRunComposition(child, depth + 1));
  freeRunCompositionMemo.set(nested, result);
  return result;
}

function visibleVideoTrackIds(tracks: readonly TimelineTrack[]): Set<string> {
  const videoTracks = tracks.filter(track => track.type === 'video' && track.visible !== false);
  const hasSolo = videoTracks.some(track => track.solo);
  return new Set(videoTracks.filter(track => !hasSolo || track.solo).map(track => track.id));
}

/**
 * Cheap store-level check for the render loop: may a free-running element be in the
 * picture at `playhead`? It keeps the preview rendering while the timeline is paused.
 * Conservative for compositions nested deeper (their own time is not evaluated here);
 * the render callback still skips frames in which no running clock advanced.
 */
export function hasActiveFreeRunElement(
  clips: readonly TimelineClip[],
  tracks: readonly TimelineTrack[],
  trackGroups: readonly TimelineTrackGroup[] | undefined,
  playhead: number,
): boolean {
  const effectiveTracks = resolveEffectiveTracks(tracks as TimelineTrack[], trackGroups);
  const visible = visibleVideoTrackIds(effectiveTracks);
  if (visible.size === 0) return false;
  const epsilon = 1e-6;
  for (const clip of clips) {
    if (!clip.isComposition || !visible.has(clip.trackId)) continue;
    if (playhead + epsilon < clip.startTime || playhead >= clip.startTime + clip.duration) continue;
    if (containsFreeRunComposition(clip)) return true;
  }
  for (const window of resolveFreeRunTrackGroups(effectiveTracks, trackGroups, clips)) {
    if (window.parentGroupId) continue;
    if (playhead + epsilon < window.start || playhead >= window.end) continue;
    for (const trackId of window.allTrackIds) {
      if (visible.has(trackId)) return true;
    }
  }
  return false;
}
