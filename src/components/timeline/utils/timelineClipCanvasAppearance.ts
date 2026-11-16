import type { TimelinePaintSourceClip } from '../../../timeline';
import { getLabelHex } from '../../panels/media/labelColors';
import type { LabelColor } from '../../../stores/mediaStore/types';
import { withTimelineClipCanvasAlpha } from './timelineClipCanvasColor';

export const TIMELINE_MISSING_MEDIA_FILL = 'rgba(92, 32, 38, 0.82)';
export const TIMELINE_MISSING_MEDIA_TINT = 'rgba(248, 113, 113, 0.12)';
export const TIMELINE_MISSING_MEDIA_BORDER = 'rgba(248, 113, 113, 0.96)';

function getSolidFill(clip: TimelinePaintSourceClip): string | undefined {
  if (clip.source?.type !== 'solid') return undefined;
  return (clip as TimelinePaintSourceClip & { solidColor?: string }).solidColor
    ?? (clip.source as { color?: string }).color;
}

/** A clip's own color label wins over its track color (solid clips keep showing their color). */
function getLabelFill(clip: TimelinePaintSourceClip): string | undefined {
  const label = clip.labelColor as LabelColor | undefined;
  if (!label || label === 'none') return undefined;
  const hex = getLabelHex(label);
  return hex === 'transparent' ? undefined : withTimelineClipCanvasAlpha(hex, 0.72);
}

export function resolveTimelineClipCanvasBodyFill(
  clip: TimelinePaintSourceClip,
  fallback?: string,
): string | undefined {
  if (clip.needsReload) return TIMELINE_MISSING_MEDIA_FILL;
  return getSolidFill(clip) ?? getLabelFill(clip) ?? fallback;
}

