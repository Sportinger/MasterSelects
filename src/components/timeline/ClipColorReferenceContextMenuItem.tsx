import type { TimelineClip } from '../../types/timeline';
import { useTimelineStore } from '../../stores/timeline';
import { captureColorReference, colorReferenceTimeForClip } from '../../services/colorGrades/colorReference';

/** "Set as Color Reference": keeps a still of this clip (as rendered) beside the preview for matching. */
export function ClipColorReferenceContextMenuItem({ clip, onDone }: { clip: TimelineClip | null | undefined; onDone: () => void }) {
  const visual = clip && ['video', 'image', 'composition'].includes(clip.source?.type ?? '');
  if (!clip || !visual) return null;
  return (
    <div className="context-menu-item" title="Keep a still of this clip in the preview to match others to it (wipe or side by side)"
      onClick={() => {
        const time = colorReferenceTimeForClip(clip, useTimelineStore.getState().playheadPosition);
        onDone();
        void captureColorReference({ time, label: clip.name });
      }}>
      Set as Color Reference
    </div>
  );
}
