import { liveInputRuntime } from '../../services/mediaRuntime/liveInputRuntime';
import type { TimelineClip } from '../../stores/timeline/types';
import type { Composition, MediaFile } from '../../stores/mediaStore/types';
import { getCompositionFeedbackSourceId } from '../../services/liveInputTimeline';

const LIVE_EXPORT_POLL_INTERVAL_MS = 100;

export function isLiveInputClip(
  clip: Pick<TimelineClip, 'source'>,
): boolean {
  return clip.source?.type === 'video' && Boolean(clip.source.liveInputId);
}

export function hasLiveInputClip(
  clips: readonly TimelineClip[],
  depth = 0,
): boolean {
  if (depth > 8) return false;
  return clips.some((clip) => (
    isLiveInputClip(clip) ||
    (clip.nestedClips ? hasLiveInputClip(clip.nestedClips, depth + 1) : false)
  ));
}

export function getLiveInputExportVideo(
  clip: Pick<TimelineClip, 'name' | 'source'>,
): HTMLVideoElement | null {
  const liveInputId = clip.source?.liveInputId;
  if (!liveInputId) return null;
  return liveInputRuntime.getVideoElement(liveInputId, true);
}

export function requireLiveInputExportVideo(
  clip: Pick<TimelineClip, 'name' | 'source'>,
): HTMLVideoElement {
  const video = getLiveInputExportVideo(clip);
  if (video) return video;
  throw new Error(
    `Live Input "${clip.name}" is disconnected. Reconnect it in Properties > Live before exporting.`,
  );
}

export function getLiveInputExportCanvas(
  clip: Pick<TimelineClip, 'source'>,
): HTMLCanvasElement | null {
  const liveInputId = clip.source?.liveInputId;
  return liveInputId ? liveInputRuntime.getPresentationCanvas(liveInputId) : null;
}

export function getLiveInputExportPresentation(
  clip: Pick<TimelineClip, 'source'>,
): { width: number; height: number; rotation: 0 | 90 | 180 | 270 } | null {
  const liveInputId = clip.source?.liveInputId;
  return liveInputId ? liveInputRuntime.getVideoPresentation(liveInputId) : null;
}

export async function waitForLiveInputExportTime(input: {
  startedAtMs: number;
  elapsedSeconds: number;
  isCancelled?: () => boolean;
}): Promise<void> {
  const targetMs = input.startedAtMs + Math.max(0, input.elapsedSeconds) * 1000;
  while (!input.isCancelled?.()) {
    const remainingMs = targetMs - performance.now();
    if (remainingMs <= 0) return;
    await new Promise<void>((resolve) => {
      setTimeout(resolve, Math.min(remainingMs, LIVE_EXPORT_POLL_INTERVAL_MS));
    });
  }
}

export interface ExportCompositionFeedback {
  compositionId: string;
  width?: number;
  height?: number;
}

/**
 * A composition-feedback Live Input in export draws the previous exported frame of its composition
 * (the renderer's feedback memory), not the editor preview canvas, and needs no stream or wall clock.
 */
export function resolveExportCompositionFeedback(
  clip: Pick<TimelineClip, 'source'>,
  mediaFiles: readonly Pick<MediaFile, 'id' | 'liveInput'>[],
  mediaCompositions: readonly Pick<Composition, 'id' | 'width' | 'height'>[],
): ExportCompositionFeedback | null {
  const compositionId = getCompositionFeedbackSourceId(clip, (id) => mediaFiles.find((file) => file.id === id));
  if (!compositionId) return null;
  const composition = mediaCompositions.find((candidate) => candidate.id === compositionId);
  return { compositionId, width: composition?.width, height: composition?.height };
}

export function buildExportCompositionFeedbackSource(feedback: ExportCompositionFeedback) {
  return {
    type: 'video' as const,
    compositionFeedbackId: feedback.compositionId,
    ...(feedback.width && feedback.height ? { intrinsicWidth: feedback.width, intrinsicHeight: feedback.height } : {}),
  };
}
