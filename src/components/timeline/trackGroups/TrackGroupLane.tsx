// Lane of a track group row: a compact summary of the clips inside the group,
// merged into bars, so a collapsed group still shows where its content sits.

import { memo, useMemo, type CSSProperties } from 'react';
import type { TimelineClip, TimelineTrack } from '../../../types/timeline';
import { trackGroupIdFromRowId } from '../../../types/trackGroup';
import { getLabelHex } from '../../panels/media/labelColors';
import { useTrackGroupRowDetails } from './useTrackGroupTimeline';
import { buildTrackGroupSummaryBars } from '../utils/trackGroupDisplayRows';
import './TimelineTrackGroups.css';
import { plural } from '../../../i18n';

interface TrackGroupLaneProps {
  row: TimelineTrack;
  height: number;
  clips: TimelineClip[];
  zoom: number;
}

function TrackGroupLaneComponent({ row, height, clips, zoom }: TrackGroupLaneProps) {
  const details = useTrackGroupRowDetails(trackGroupIdFromRowId(row.id));
  const trackIds = details?.trackIds;
  const bars = useMemo(() => (trackIds ? buildTrackGroupSummaryBars(clips, trackIds) : []), [clips, trackIds]);
  if (!details) return <div className="track-lane track-group-lane" style={{ height }} />;
  const { group, inherited } = details;
  const collapsed = group.collapsed === true;
  const hidden = group.visible === false || inherited.hidden;
  const muted = group.muted === true || inherited.muted;
  const color = group.labelColor && group.labelColor !== 'none' ? getLabelHex(group.labelColor) : undefined;
  const style = { height, ...(color ? { '--track-group-color': color } : {}) } as CSSProperties;

  return (
    <div
      className={`track-lane track-group-lane ${row.type === 'video' ? 'video-section' : 'audio-section'} ${
        collapsed ? 'collapsed' : 'open'} ${hidden ? 'group-hidden' : ''} ${muted ? 'group-muted' : ''}`}
      style={style}
      data-track-group-lane={details.group.id}
    >
      {bars.map(bar => (
        <div
          key={`${bar.start}:${bar.end}`}
          className="track-group-summary-bar"
          style={{ left: bar.start * zoom, width: Math.max(2, (bar.end - bar.start) * zoom) }}
          title={plural(bar.clipCount, '{count} clip', '{count} clips')}
        />
      ))}
    </div>
  );
}

export const TrackGroupLane = memo(TrackGroupLaneComponent);
