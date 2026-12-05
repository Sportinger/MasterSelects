// Store-backed hooks for the track group rows of the timeline: the view list
// with group header rows, a group row's details, and how a member track header
// presents its group (indent, selection, switches inherited from its groups).

import { useCallback, useMemo } from 'react';
import { useTimelineStore } from '../../../stores/timeline';
import type { TimelineTrack } from '../../../types/timeline';
import type { TimelineTrackGroup } from '../../../types/trackGroup';
import {
  getTrackGroupChain,
  getTrackGroupTrackIds,
  indexTrackGroups,
} from '../../../stores/timeline/trackGroups/trackGroupModel';
import { getTrackGroupFlags, type TrackGroupFlags } from '../../../stores/timeline/trackGroups/trackGroupEffectiveState';
import { buildTrackGroupViewTracks } from '../utils/trackGroupDisplayRows';
import { getLabelHex } from '../../panels/media/labelColors';

export function useTrackGroupViewTracks(viewTracks: TimelineTrack[]): TimelineTrack[] {
  const trackGroups = useTimelineStore(state => state.trackGroups);
  return useMemo(() => buildTrackGroupViewTracks(viewTracks, trackGroups), [trackGroups, viewTracks]);
}

export interface TrackGroupRowDetails {
  group: TimelineTrackGroup;
  /** 0 = top level. */
  depth: number;
  /** Every track inside, nested groups included, in track order. */
  trackIds: string[];
  /** Direct children: tracks plus groups. */
  childCount: number;
  /** Switches set on the groups around this one. */
  inherited: TrackGroupFlags;
}

export function useTrackGroupRowDetails(groupId: string | null): TrackGroupRowDetails | null {
  const tracks = useTimelineStore(state => state.tracks);
  const trackGroups = useTimelineStore(state => state.trackGroups);
  return useMemo(() => {
    if (!groupId) return null;
    const groupsById = indexTrackGroups(trackGroups);
    const group = groupsById.get(groupId);
    if (!group) return null;
    return {
      group,
      depth: Math.max(0, getTrackGroupChain(groupId, groupsById).length - 1),
      trackIds: getTrackGroupTrackIds(groupId, tracks, groupsById),
      childCount: tracks.filter(track => track.trackGroupId === groupId).length
        + trackGroups.filter(candidate => candidate.parentGroupId === groupId).length,
      inherited: getTrackGroupFlags(group.parentGroupId, groupsById),
    };
  }, [groupId, trackGroups, tracks]);
}

export interface TrackGroupMemberPresentation {
  className: string;
  /** CSS variables: --track-group-depth and the innermost group colour --track-group-color. */
  style: Record<string, string | number>;
}

const NO_GROUP_PRESENTATION: TrackGroupMemberPresentation = { className: '', style: {} };
const SELECTED_PRESENTATION: TrackGroupMemberPresentation = { className: 'track-row-selected', style: {} };

/** Indent and state classes for a track header inside groups, plus its header selection. */
export function useTrackGroupMemberPresentation(trackId: string, trackGroupId: string | undefined): TrackGroupMemberPresentation {
  const selected = useTimelineStore(state => state.selectedTrackIds.has(trackId));
  const trackGroups = useTimelineStore(state => state.trackGroups);
  return useMemo(() => {
    if (!trackGroupId || trackGroups.length === 0) return selected ? SELECTED_PRESENTATION : NO_GROUP_PRESENTATION;
    const groupsById = indexTrackGroups(trackGroups);
    const chain = getTrackGroupChain(trackGroupId, groupsById);
    const flags = getTrackGroupFlags(trackGroupId, groupsById);
    const classes = [
      chain.length > 0 ? 'in-track-group' : '',
      selected ? 'track-row-selected' : '',
      flags.hidden ? 'group-hidden' : '',
      flags.muted ? 'group-muted' : '',
      flags.solo ? 'group-solo' : '',
      flags.locked ? 'group-locked' : '',
    ].filter(Boolean);
    const coloredGroup = chain
      .map(groupId => groupsById.get(groupId))
      .findLast(group => group?.labelColor && group.labelColor !== 'none');
    return {
      className: classes.join(' '),
      style: {
        '--track-group-depth': chain.length,
        ...(coloredGroup?.labelColor ? { '--track-group-color': getLabelHex(coloredGroup.labelColor) } : {}),
      },
    };
  }, [selected, trackGroupId, trackGroups]);
}

/** Effective solo per track id (own solo or a soloed group), for dimming. */
export function useTrackGroupSoloLookup(): (track: TimelineTrack) => boolean {
  const trackGroups = useTimelineStore(state => state.trackGroups);
  const groupsById = useMemo(() => indexTrackGroups(trackGroups), [trackGroups]);
  return useCallback(
    (track: TimelineTrack) => track.solo || (groupsById.size > 0 && getTrackGroupFlags(track.trackGroupId, groupsById).solo),
    [groupsById],
  );
}
