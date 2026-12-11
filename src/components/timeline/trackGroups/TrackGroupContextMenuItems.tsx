// Track group entries of the track header context menu: grouping for a track
// row, and the menu of a group header row.

import { useTimelineStore } from '../../../stores/timeline';
import type { LabelColor } from '../../../stores/mediaStore/types';
import { LABEL_COLORS, getLabelHex } from '../../panels/media/labelColors';
import { handleSubmenuHover, handleSubmenuLeave } from '../../panels/media/submenuPosition';
import { Logger } from '../../../services/logger';
import { getTrackGroupTrackIds, indexTrackGroups } from '../../../stores/timeline/trackGroups/trackGroupModel';
import './TimelineTrackGroups.css';
import { t } from '../../../i18n';

const log = Logger.create('TrackGroupMenu');

function reportFailure(result: { ok: boolean; error?: string }) {
  if (!result.ok) log.warn('Track group action rejected', { error: result.error });
}

/** Rows to act on: the header selection when it holds the clicked row, else the clicked row. */
function groupingItemsFor(rowTrackId: string | null, rowGroupId: string | null) {
  const state = useTimelineStore.getState();
  const clickedSelected = rowGroupId
    ? state.selectedTrackGroupIds.has(rowGroupId)
    : rowTrackId !== null && state.selectedTrackIds.has(rowTrackId);
  if (clickedSelected) {
    return { trackIds: [...state.selectedTrackIds], groupIds: [...state.selectedTrackGroupIds] };
  }
  return rowGroupId ? { groupIds: [rowGroupId] } : { trackIds: rowTrackId ? [rowTrackId] : [] };
}

function Shortcut({ keys }: { keys: string }) {
  return <span className="track-group-menu-shortcut">{keys}</span>;
}

interface TrackGroupTrackMenuItemsProps {
  trackId: string;
  onClose: () => void;
}

export function TrackGroupTrackMenuItems({ trackId, onClose }: TrackGroupTrackMenuItemsProps) {
  const track = useTimelineStore(state => state.tracks.find(candidate => candidate.id === trackId));
  if (!track) return null;
  return (
    <>
      <div
        className="context-menu-item"
        onClick={() => {
          reportFailure(useTimelineStore.getState().createTrackGroup(groupingItemsFor(trackId, null)));
          onClose();
        }}
      >
        {t('Group Tracks')}
        <Shortcut keys={t('Ctrl+G')} />
      </div>
      {track.trackGroupId && (
        <div
          className="context-menu-item"
          onClick={() => {
            reportFailure(useTimelineStore.getState().removeTracksFromTrackGroups([trackId]));
            onClose();
          }}
        >
          {t('Remove from Group')}
          <Shortcut keys={t('Ctrl+Shift+G')} />
        </div>
      )}
      <div className="context-menu-separator" />
    </>
  );
}

interface TrackGroupRowMenuItemsProps {
  groupId: string;
  onClose: () => void;
}

export function TrackGroupRowMenuItems({ groupId, onClose }: TrackGroupRowMenuItemsProps) {
  const tracks = useTimelineStore(state => state.tracks);
  const trackGroups = useTimelineStore(state => state.trackGroups);
  const group = trackGroups.find(candidate => candidate.id === groupId);
  if (!group) return null;
  const store = () => useTimelineStore.getState();
  const groupTrackIds = new Set(getTrackGroupTrackIds(groupId, tracks, indexTrackGroups(trackGroups)));
  const isVideoGroup = tracks.some(track => groupTrackIds.has(track.id))
    && tracks.every(track => !groupTrackIds.has(track.id) || track.type === 'video');
  const currentColor: LabelColor = group.labelColor ?? 'none';
  const run = (action: () => { ok: boolean; error?: string }) => {
    reportFailure(action());
    onClose();
  };

  return (
    <>
      <div className="context-menu-item" onClick={() => run(() => store().setTrackGroupCollapsed(groupId, !group.collapsed))}>
        {group.collapsed ? t('Expand Group') : t('Collapse Group')}
      </div>
      {isVideoGroup && (
        <div
          className="context-menu-item"
          title={t("Loop the group's clips on the group's own clock, also while the timeline is paused")}
          onClick={() => run(() => store().setTrackGroupFreeRun(groupId, !group.freeRun))}
        >
          {group.freeRun ? t('✓ Free Run') : t('Free Run')}
        </div>
      )}
      <div className="context-menu-separator" />
      <div className="context-menu-item" onClick={() => run(() => store().createTrackGroup(groupingItemsFor(null, groupId)))}>
        {t('Group into New Group')}
        <Shortcut keys={t('Ctrl+G')} />
      </div>
      <div className="context-menu-item" onClick={() => run(() => store().dissolveTrackGroup(groupId))}>
        {t('Ungroup')}
        <Shortcut keys={t('Ctrl+Shift+G')} />
      </div>
      <div className="context-menu-separator" />
      <div className="context-menu-item has-submenu" onMouseEnter={handleSubmenuHover} onMouseLeave={handleSubmenuLeave}>
        <span className="track-group-menu-color-label">
          <span
            className="clip-color-indicator track-group-menu-color-chip"
            style={{ background: currentColor === 'none' ? 'var(--bg-tertiary)' : getLabelHex(currentColor) }}
          />
          {t('Group Color')}
        </span>
        <span className="submenu-arrow">{'▶'}</span>
        <div className="context-submenu clip-color-submenu">
          <div className="clip-color-grid">
            {LABEL_COLORS.map(color => (
              <span
                key={color.key}
                className={`label-picker-swatch ${color.key === 'none' ? 'none' : ''} ${currentColor === color.key ? 'active' : ''}`}
                title={color.name}
                style={{ background: color.key === 'none' ? 'var(--bg-tertiary)' : color.hex }}
                onClick={() => run(() => store().setTrackGroupLabelColor(groupId, color.key))}
              >
                {color.key === 'none' && <span className="label-picker-x">{'×'}</span>}
              </span>
            ))}
          </div>
        </div>
      </div>
    </>
  );
}
