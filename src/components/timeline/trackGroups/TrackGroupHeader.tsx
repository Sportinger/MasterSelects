// Header row of a track group (folder) in the timeline's track header column.
// Arrow collapses/expands, double-click on the name renames, the switches act
// on the whole group without touching each track's own switches.

import { memo, useEffect, useRef, useState, type CSSProperties, type MouseEvent as ReactMouseEvent } from 'react';
import { IconFolder, IconFolderOpen, IconRepeat } from '@tabler/icons-react';
import { useTimelineStore } from '../../../stores/timeline';
import type { TimelineTrack } from '../../../types/timeline';
import { trackGroupIdFromRowId } from '../../../types/trackGroup';
import { getLabelHex } from '../../panels/media/labelColors';
import { TrackHeaderIcon } from '../components/TimelineHeaderTrackIcons';
import { useTrackReorderDrag } from '../hooks/useTrackReorderDrag';
import { useTrackGroupRowDetails } from './useTrackGroupTimeline';
import './TimelineTrackGroups.css';
import { t, plural } from '../../../i18n';

interface TrackGroupHeaderProps {
  /** Pseudo track of the group row (id `trackgroup:<groupId>`). */
  row: TimelineTrack;
  height: number;
  onContextMenu: (event: ReactMouseEvent, row: TimelineTrack) => void;
}

function stop(event: ReactMouseEvent) {
  event.stopPropagation();
}

function TrackGroupHeaderComponent({ row, height, onContextMenu }: TrackGroupHeaderProps) {
  const groupId = trackGroupIdFromRowId(row.id);
  const details = useTrackGroupRowDetails(groupId);
  const selected = useTimelineStore(state => (groupId ? state.selectedTrackGroupIds.has(groupId) : false));
  const [isEditing, setIsEditing] = useState(false);
  const [editValue, setEditValue] = useState(row.name);
  const inputRef = useRef<HTMLInputElement>(null);
  const reorderRow = details?.group.locked ? { ...row, locked: true } : row;
  const { onReorderPointerDown } = useTrackReorderDrag(reorderRow);

  useEffect(() => {
    if (!isEditing) return;
    inputRef.current?.focus();
    inputRef.current?.select();
  }, [isEditing]);

  if (!groupId || !details) return null;
  const { group, depth, childCount, inherited } = details;
  const isVideoSection = row.type === 'video';
  const collapsed = group.collapsed === true;
  const visible = group.visible !== false;
  const muted = group.muted === true;
  const solo = group.solo === true;
  const locked = group.locked === true;
  const freeRun = isVideoSection && group.freeRun === true;
  const color = group.labelColor && group.labelColor !== 'none' ? getLabelHex(group.labelColor) : undefined;
  const store = () => useTimelineStore.getState();

  const finishEdit = () => {
    const trimmed = editValue.trim();
    if (trimmed && trimmed !== group.name) store().renameTrackGroup(groupId, trimmed);
    setIsEditing(false);
  };

  const classes = [
    'track-header',
    'track-group-header',
    isVideoSection ? 'video-section' : 'audio-section',
    collapsed ? 'collapsed' : 'open',
    selected ? 'track-row-selected' : '',
    !visible || inherited.hidden ? 'group-hidden' : '',
    muted || inherited.muted ? 'group-muted' : '',
    locked || inherited.locked ? 'group-locked' : '',
    color ? 'has-group-color' : '',
    freeRun ? 'group-free-run' : '',
  ].filter(Boolean).join(' ');
  const style = {
    height,
    '--track-group-depth': depth,
    ...(color ? { '--track-group-color': color } : {}),
  } as CSSProperties;

  return (
    <div
      className={classes}
      style={style}
      data-track-reorder-id={row.id}
      data-track-reorder-section={isVideoSection ? 'video' : 'audio'}
      data-track-group-id={groupId}
      onContextMenu={(event) => onContextMenu(event, row)}
    >
      <div className="track-header-top track-group-header-top" style={{ height }}>
        <div
          className="track-reorder-handle"
          title={t('Drag to move the group')}
          onPointerDown={onReorderPointerDown}
          onClick={stop}
        >
          <span className="track-reorder-grip" aria-hidden="true">{'⋮'}</span>
        </div>
        <div className="track-header-main">
          <button
            type="button"
            className={`track-group-toggle ${collapsed ? '' : 'expanded'}`}
            title={collapsed ? t('Expand group') : t('Collapse group')}
            aria-expanded={!collapsed}
            onClick={(event) => {
              event.stopPropagation();
              store().setTrackGroupCollapsed(groupId, !collapsed);
            }}
          >
            {'▶'}
          </button>
          <span className="track-group-icon" aria-hidden="true">
            {collapsed ? <IconFolder /> : <IconFolderOpen />}
          </span>
          {isEditing ? (
            <input
              ref={inputRef}
              type="text"
              className="track-name-input"
              value={editValue}
              onChange={(event) => setEditValue(event.target.value)}
              onBlur={finishEdit}
              onKeyDown={(event) => {
                if (event.key === 'Enter') finishEdit();
                if (event.key === 'Escape') {
                  setEditValue(group.name);
                  setIsEditing(false);
                }
              }}
              onClick={stop}
            />
          ) : (
            <span
              className="track-name track-group-name"
              title={t('Double-click to rename')}
              onDoubleClick={(event) => {
                event.stopPropagation();
                setEditValue(group.name);
                setIsEditing(true);
              }}
            >
              {group.name}
            </span>
          )}
          <span className="track-group-count" title={plural(childCount, '{count} item in this group', '{count} items in this group')}>
            {childCount}
          </span>
        </div>
        <div className="track-controls track-group-controls">
          <button
            type="button"
            className={`btn-icon ${solo ? 'solo-active' : ''}`}
            onClick={(event) => { event.stopPropagation(); store().setTrackGroupSolo(groupId, !solo); }}
            title={solo ? t('Group solo on') : t('Solo group')}
          >
            S
          </button>
          {isVideoSection ? (
            <button
              type="button"
              className={`btn-icon ${visible ? '' : 'hidden'}`}
              onClick={(event) => { event.stopPropagation(); store().setTrackGroupVisible(groupId, !visible); }}
              title={visible ? t('Hide group') : t('Show group')}
            >
              <TrackHeaderIcon name={visible ? 'eye' : 'eyeOff'} />
            </button>
          ) : (
            <button
              type="button"
              className={`btn-icon ${muted ? 'muted' : ''}`}
              onClick={(event) => { event.stopPropagation(); store().setTrackGroupMuted(groupId, !muted); }}
              title={muted ? t('Unmute group') : t('Mute group')}
            >
              M
            </button>
          )}
          <button
            type="button"
            className={`btn-icon ${locked ? 'locked-active' : ''}`}
            onClick={(event) => { event.stopPropagation(); store().setTrackGroupLocked(groupId, !locked); }}
            title={locked ? t('Unlock group') : t('Lock group')}
          >
            <TrackHeaderIcon name={locked ? 'lock' : 'unlock'} />
          </button>
          {isVideoSection && (
            <button
              type="button"
              className={`btn-icon track-group-free-run-toggle ${freeRun ? 'free-run-active' : ''}`}
              onClick={(event) => { event.stopPropagation(); store().setTrackGroupFreeRun(groupId, !freeRun); }}
              title={freeRun
                ? t('Free run on: the group loops on its own clock. Click to lock it to the timeline')
                : t('Free run: loop the group on its own clock, also while paused')}
              aria-pressed={freeRun}
            >
              <IconRepeat className="track-header-icon" aria-hidden="true" focusable="false" />
            </button>
          )}
        </div>
      </div>
    </div>
  );
}

export const TrackGroupHeader = memo(TrackGroupHeaderComponent);
