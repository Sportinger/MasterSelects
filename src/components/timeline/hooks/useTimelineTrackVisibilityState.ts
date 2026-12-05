import { useCallback, useMemo } from 'react';

import type { TimelineTrack as TimelineTrackType } from '../../../types';
import { isAudioSectionTrackType } from '../utils/trackSection';
import { useTimelineStore } from '../../../stores/timeline';
import { resolveEffectiveTracks } from '../../../stores/timeline/trackGroups/trackGroupEffectiveState';

interface UseTimelineTrackVisibilityStateProps {
  tracks: TimelineTrackType[];
  timelineViewTracks: TimelineTrackType[];
}

interface UseTimelineTrackVisibilityStateReturn {
  videoTracks: TimelineTrackType[];
  audioTracks: TimelineTrackType[];
  anyViewVideoSolo: boolean;
  anyViewAudioSolo: boolean;
  isVideoTrackVisible: (track: TimelineTrackType) => boolean;
  isAudioTrackMuted: (track: TimelineTrackType) => boolean;
}

export function useTimelineTrackVisibilityState({
  tracks: storeTracks,
  timelineViewTracks: viewTracks,
}: UseTimelineTrackVisibilityStateProps): UseTimelineTrackVisibilityStateReturn {
  // Solo, eye and mute of track groups count like the tracks' own switches.
  const trackGroups = useTimelineStore(state => state.trackGroups);
  const tracks = useMemo(() => resolveEffectiveTracks(storeTracks, trackGroups), [storeTracks, trackGroups]);
  const timelineViewTracks = useMemo(
    () => resolveEffectiveTracks(viewTracks, trackGroups),
    [trackGroups, viewTracks],
  );
  const effectiveTrackById = useMemo(
    () => (tracks === storeTracks ? null : new Map(tracks.map(track => [track.id, track]))),
    [storeTracks, tracks],
  );
  const { videoTracks, audioTracks, anyVideoSolo, anyAudioSolo } = useMemo(() => {
    const nextVideoTracks = tracks.filter(track => track.type === 'video');
    const nextAudioTracks = tracks.filter(track => isAudioSectionTrackType(track.type));

    return {
      videoTracks: nextVideoTracks,
      audioTracks: nextAudioTracks,
      anyVideoSolo: nextVideoTracks.some(track => track.solo),
      anyAudioSolo: nextAudioTracks.some(track => track.solo),
    };
  }, [tracks]);

  const { anyViewVideoSolo, anyViewAudioSolo } = useMemo(() => {
    const viewVideoTracks = timelineViewTracks.filter(track => track.type === 'video');
    const viewAudioTracks = timelineViewTracks.filter(track => isAudioSectionTrackType(track.type));

    return {
      anyViewVideoSolo: viewVideoTracks.some(track => track.solo),
      anyViewAudioSolo: viewAudioTracks.some(track => track.solo),
    };
  }, [timelineViewTracks]);

  const isVideoTrackVisible = useCallback((inputTrack: TimelineTrackType) => {
    const track = effectiveTrackById?.get(inputTrack.id) ?? inputTrack;
    if (!track.visible) return false;
    if (anyVideoSolo) return track.solo;
    return true;
  }, [anyVideoSolo, effectiveTrackById]);

  const isAudioTrackMuted = useCallback((inputTrack: TimelineTrackType) => {
    const track = effectiveTrackById?.get(inputTrack.id) ?? inputTrack;
    if (track.muted) return true;
    if (anyAudioSolo) return !track.solo;
    return false;
  }, [anyAudioSolo, effectiveTrackById]);

  return {
    videoTracks,
    audioTracks,
    anyViewVideoSolo,
    anyViewAudioSolo,
    isVideoTrackVisible,
    isAudioTrackMuted,
  };
}
