// Group switches (eye, mute, solo, lock) combine with each track's own switch
// instead of overwriting it: a track inside a hidden group is hidden, a track
// inside a soloed group counts as soloed, and so on. Consumers that decide what
// renders or sounds read the effective tracks; the track headers keep showing
// the track's own state.

import type { TimelineTrack } from '../../../types/timeline';
import type { TimelineTrackGroup } from '../../../types/trackGroup';
import { getTrackGroupChain, indexTrackGroups } from './trackGroupModel';

export interface TrackGroupFlags {
  hidden: boolean;
  muted: boolean;
  solo: boolean;
  locked: boolean;
}

const NO_FLAGS: TrackGroupFlags = { hidden: false, muted: false, solo: false, locked: false };

/** Combined switches of every group a track sits in. */
export function getTrackGroupFlags(
  trackGroupId: string | undefined,
  groupsById: ReadonlyMap<string, TimelineTrackGroup>,
): TrackGroupFlags {
  if (!trackGroupId) return NO_FLAGS;
  const flags = { ...NO_FLAGS };
  for (const groupId of getTrackGroupChain(trackGroupId, groupsById)) {
    const group = groupsById.get(groupId);
    if (!group) continue;
    if (group.visible === false) flags.hidden = true;
    if (group.muted === true) flags.muted = true;
    if (group.solo === true) flags.solo = true;
    if (group.locked === true) flags.locked = true;
  }
  return flags;
}

function applyFlags(track: TimelineTrack, flags: TrackGroupFlags): TimelineTrack {
  const visible = track.visible && !flags.hidden;
  const muted = track.muted || flags.muted;
  const solo = track.solo || flags.solo;
  const locked = track.locked === true || flags.locked;
  const audioMuted = track.audioState ? (track.audioState.muted ?? track.muted) || flags.muted : undefined;
  const audioSolo = track.audioState ? (track.audioState.solo ?? track.solo) || flags.solo : undefined;
  const audioChanged = !!track.audioState
    && (audioMuted !== track.audioState.muted || audioSolo !== track.audioState.solo);
  if (visible === track.visible && muted === track.muted && solo === track.solo
    && locked === (track.locked === true) && !audioChanged) {
    return track;
  }
  return {
    ...track,
    visible,
    muted,
    solo,
    locked,
    ...(track.audioState && audioChanged
      ? { audioState: { ...track.audioState, muted: audioMuted!, solo: audioSolo! } }
      : {}),
  };
}

const effectiveCache = new WeakMap<readonly TimelineTrack[], { groups: readonly TimelineTrackGroup[]; result: TimelineTrack[] }>();

/**
 * Tracks with their group switches folded in. Returns the given array itself
 * when no group changes anything, so callers that compare by reference keep
 * their caches.
 */
export function resolveEffectiveTracks(
  tracks: TimelineTrack[],
  trackGroups: readonly TimelineTrackGroup[] | undefined,
): TimelineTrack[] {
  if (!trackGroups || trackGroups.length === 0 || !Array.isArray(tracks)) return tracks;
  const cached = effectiveCache.get(tracks);
  if (cached && cached.groups === trackGroups) return cached.result;
  const groupsById = indexTrackGroups(trackGroups);
  let changed = false;
  const next = tracks.map((track) => {
    if (!track.trackGroupId) return track;
    const resolved = applyFlags(track, getTrackGroupFlags(track.trackGroupId, groupsById));
    if (resolved !== track) changed = true;
    return resolved;
  });
  const result = changed ? next : tracks;
  effectiveCache.set(tracks, { groups: trackGroups, result });
  return result;
}

/** True when the track or one of its groups is locked. */
export function isTrackLockedWithGroups(
  track: Pick<TimelineTrack, 'locked' | 'trackGroupId'> | undefined,
  trackGroups: readonly TimelineTrackGroup[] | undefined,
): boolean {
  if (!track) return false;
  if (track.locked) return true;
  if (!track.trackGroupId || !trackGroups?.length) return false;
  return getTrackGroupFlags(track.trackGroupId, indexTrackGroups(trackGroups)).locked;
}

/** Effective tracks of a saved composition timeline, for nested composition clips. */
export function resolveTimelineDataTracks(
  timelineData: { tracks: TimelineTrack[]; trackGroups?: readonly TimelineTrackGroup[] } | undefined,
): TimelineTrack[] {
  if (!timelineData) return [];
  return resolveEffectiveTracks(timelineData.tracks, timelineData.trackGroups);
}

// Lock checks run deep inside edit operations that only receive the track
// list. The timeline store publishes its current groups here (see
// installTrackGroupStoreGuards) so those checks honour a locked group too.
let lockCheckTrackGroups: readonly TimelineTrackGroup[] = [];

export function publishTrackGroupsForLockChecks(trackGroups: readonly TimelineTrackGroup[] | undefined): void {
  lockCheckTrackGroups = trackGroups ?? [];
}

/** Track lock as edit operations see it: the track's own lock or a locked group. */
export function isTimelineTrackLocked(
  tracks: readonly Pick<TimelineTrack, 'id' | 'locked' | 'trackGroupId'>[],
  trackId: string | undefined,
): boolean {
  if (!trackId) return false;
  return isTrackLockedWithGroups(tracks.find(track => track.id === trackId), lockCheckTrackGroups);
}
