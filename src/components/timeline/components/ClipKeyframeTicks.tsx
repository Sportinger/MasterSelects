import { memo } from 'react';
import './ClipKeyframeTicks.css';
import { plural } from '../../../i18n';

export interface ClipKeyframeTickGroupView {
  time: number;
  keyframeIds: string[];
  hasStateChange?: boolean;
}

interface ClipKeyframeTicksProps {
  groups: readonly ClipKeyframeTickGroupView[];
  displayDuration: number;
  /** Clip width in pixels; with edgeGuardPx, ticks this close to an edge let the trim edge take the pointer. */
  clipWidthPx?: number;
  edgeGuardPx?: number;
  draggingKeyframeIds?: readonly string[] | null;
  bypassedKeyframeIds?: ReadonlySet<string>;
  isTrackLocked: boolean;
  formatTime: (seconds: number) => string;
  onTickMouseDown: (e: React.MouseEvent<HTMLButtonElement>, group: ClipKeyframeTickGroupView) => void;
}

export const ClipKeyframeTicks = memo(function ClipKeyframeTicks({
  groups,
  displayDuration,
  clipWidthPx = 0,
  edgeGuardPx = 0,
  draggingKeyframeIds,
  bypassedKeyframeIds,
  isTrackLocked,
  formatTime,
  onTickMouseDown,
}: ClipKeyframeTicksProps) {
  if (groups.length === 0) return null;

  return (
    <div className="clip-keyframe-ticks">
      {groups.map((group, i) => {
        const xPercent = (group.time / displayDuration) * 100;
        if (xPercent < 0 || xPercent > 100) return null;
        const isDraggingKeyframeGroup = draggingKeyframeIds
          ? group.keyframeIds.some(id => draggingKeyframeIds.includes(id))
          : false;
        const keyframeCount = group.keyframeIds.length || 1;
        const bypassedCount = group.keyframeIds.filter(id => bypassedKeyframeIds?.has(id)).length;
        const bypassed = bypassedCount === keyframeCount;
        const bypassTitle = bypassedCount
          ? ` · ${plural(bypassedCount, '{count} transform keyframes bypassed', '{count} transform keyframes bypassed')}`
          : '';
        const tickX = (xPercent / 100) * clipWidthPx;
        const yieldsToEdge = edgeGuardPx > 0 && (tickX < edgeGuardPx || clipWidthPx - tickX < edgeGuardPx);

        return (
          <button
            type="button"
            key={`${group.time}:${group.keyframeIds.join('|') || i}`}
            className={`keyframe-tick${isDraggingKeyframeGroup ? ' dragging' : ''}${group.hasStateChange ? ' state-change' : ''}${bypassed ? ' bypassed' : ''}${yieldsToEdge ? ' yields-to-edge' : ''}`}
            style={{ left: `${xPercent}%` }}
            onMouseDown={isTrackLocked ? undefined : (e) => onTickMouseDown(e, group)}
            onClick={(e) => e.stopPropagation()}
            onPointerUp={event => event.currentTarget.blur()}
            aria-label={plural(keyframeCount, 'Move {count} keyframe at {time}', 'Move {count} keyframes at {time}', { time: formatTime(group.time) }) + bypassTitle}
            title={plural(keyframeCount, 'Drag to move {count} keyframe at {time} (Shift snaps to clip keyframes)', 'Drag to move {count} keyframes at {time} (Shift snaps to clip keyframes)', { time: formatTime(group.time) }) + bypassTitle}
          />
        );
      })}
    </div>
  );
});
