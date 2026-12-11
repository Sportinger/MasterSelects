import { PickWhip } from '../PickWhip';
import { useTimelinePickWhipContext } from '../TimelinePickWhipContext';
import type { ClipInteractionShellCommandContext } from './types';
import { NARROW_CLIP_PX } from '../utils/timelineNarrowClip';
import { t } from '../../../i18n';

export function ClipParentingControls({ context }: { context: ClipInteractionShellCommandContext }) {
  const pickWhip = useTimelinePickWhipContext();
  const module = context.activeModules.parenting;
  if (!pickWhip || !module?.enabled) return null;

  const drag = pickWhip.drag;
  // Narrow clips keep their width for moving; the pick whip returns once the clip is wider or while a
  // parenting drag is running (it is then a drop target).
  if (context.geometry.clip.width < NARROW_CLIP_PX && !drag) return null;
  const isSource = drag?.sourceClipId === context.clip.id;
  const isTarget = drag?.targetClipId === context.clip.id;
  const targetStatus = isTarget ? drag.status : 'idle';

  return (
    <div
      className={`shell-parenting-module ${drag ? 'drag-active' : ''} ${isSource ? 'source' : ''} ${isTarget ? `target-${targetStatus}` : ''}`}
      data-clip-interaction-slot="parenting"
      data-parent-drop-status={isTarget ? targetStatus : undefined}
      title={isTarget ? drag.diagnostic : undefined}
    >
      <PickWhip
        clipId={context.clip.id}
        clipName={context.clip.name}
        parentClipId={module.parentClipId}
        parentClipName={module.parentClipName}
        isDragging={isSource}
        disabled={module.locked}
        diagnostic={module.locked ? t('Unlock the track before parenting.') : undefined}
        onSetParent={(clipId) => pickWhip.clearParent(clipId)}
        onDragStart={pickWhip.startDrag}
        onDragEnd={pickWhip.cancelDrag}
      />
    </div>
  );
}
