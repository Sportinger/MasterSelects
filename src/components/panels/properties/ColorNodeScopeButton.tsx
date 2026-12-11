import type { TimelineClip } from '../../../types/timeline';
import type { ColorNode } from '../../../types/colorCorrection';
import { useTimelineStore } from '../../../stores/timeline';
import { startBatch, endBatch } from '../../../stores/historyStore';
import { t } from '../../../i18n';

/**
 * Shows and switches whether a node of a shared grade (whole camera or label group) changes every
 * clip of that grade or only this one. Hidden when the clip's grade is not shared.
 */
export function ColorNodeScopeButton({ clip, node, sharedWith, disabled }: {
  clip: TimelineClip; node: ColorNode; sharedWith: number; disabled?: boolean;
}) {
  const setScope = useTimelineStore(state => state.setColorNodeScope);
  if (sharedWith < 2) return null;
  const clipOnly = node.scope === 'clip';
  const title = clipOnly
    ? t('Only this clip: changes stay here. Click to share it with all {count} clips.', { count: sharedWith })
    : t('All {count} clips: changes apply to every clip of this grade. Click to keep it on this clip only.', { count: sharedWith });
  return (
    <button type="button" className={`effect-bypass-btn color-node-scope-btn${clipOnly ? ' is-clip-only' : ''}`}
      disabled={disabled} aria-pressed={clipOnly} aria-label={title} title={title}
      onClick={event => {
        event.stopPropagation();
        const batch = startBatch(clipOnly ? 'Share color node' : 'Keep color node on this clip');
        try { setScope(clip.id, node.id, clipOnly ? 'shared' : 'clip'); } finally { if (batch.opened) endBatch(); }
      }}>
      {clipOnly ? t('This clip') : t('All {count}', { count: sharedWith })}
    </button>
  );
}
