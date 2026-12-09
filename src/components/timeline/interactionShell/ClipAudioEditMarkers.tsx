import { useMemo } from 'react';
import { ClipAudioEditOperationOverlays } from '../components/ClipAudioEditOperationOverlays';
import { resolveAudioEditOperationOverlays } from '../utils/activeRegionOverlays';
import { sourceTimeToAudioRegionTimelineTime } from '../utils/audioRegionDisplay';
import type { ClipAudioRegionSelection } from './clipAudioRegionControlsModel';
import type { ClipInteractionShellCommandContext } from './types';

interface ClipAudioEditMarkersProps {
  context: ClipInteractionShellCommandContext;
  selection: ClipAudioRegionSelection | null;
  onSelect: (selection: ClipAudioRegionSelection) => void;
}

/** The labelled marks of a clip's sound edits. A click marks the edited piece again. */
export function ClipAudioEditMarkers({ context, selection, onSelect }: ClipAudioEditMarkersProps) {
  const { clip, geometry } = context;
  const operations = clip.audioState?.editStack;
  const overlays = useMemo(
    () =>
      resolveAudioEditOperationOverlays({
        operations: operations ?? [],
        audioRegionSelection: selection,
        clipId: clip.id,
        trackId: clip.trackId,
        displayStartTime: clip.startTime,
        displayDuration: Math.max(0.001, clip.duration),
        width: geometry.clip.width,
        trackBaseHeight: geometry.clip.height,
        sourceTimeToDisplayTimelineTime: sourceTime => sourceTimeToAudioRegionTimelineTime(clip, sourceTime),
      }),
    [clip, geometry.clip.height, geometry.clip.width, operations, selection],
  );

  return (
    <ClipAudioEditOperationOverlays overlays={overlays} onActivateOverlay={overlay => onSelect(overlay.selection)} />
  );
}
