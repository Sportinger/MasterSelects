import { useTimelineStore } from '../../../stores/timeline';
import { getRuntimeTransition } from '../../../transitions';
import type { TimelineClip, TimelineTransition } from '../../../types';
import type { ToolResult } from '../types';
import {
  captureMutationEntitySnapshot,
  describeMutationEntities,
} from './mutationEntityResults';

type TimelineStore = ReturnType<typeof useTimelineStore.getState>;

export async function handleAddTransition(
  args: Record<string, unknown>,
  timelineStore: TimelineStore
): Promise<ToolResult> {
  const clipAId = args.clipAId as string;
  const clipBId = args.clipBId as string;
  const type = (args.type as string) || 'crossfade';
  const definition = getRuntimeTransition(type);
  if (!definition) return { success: false, error: `Unsupported transition type: ${type}` };
  const duration = (args.duration as number) || definition?.defaultDuration || 2;

  const clipA = timelineStore.clips.find(c => c.id === clipAId);
  const clipB = timelineStore.clips.find(c => c.id === clipBId);
  if (!clipA) return { success: false, error: `Clip not found: ${clipAId}` };
  if (!clipB) return { success: false, error: `Clip not found: ${clipBId}` };

  const mutationSnapshot = captureMutationEntitySnapshot(
    'transition',
    collectTransitions(useTimelineStore.getState().clips),
  );
  const { applyTransition } = useTimelineStore.getState();
  const result = applyTransition(clipAId, clipBId, type, duration, {
    source: 'ai-tool',
    historyLabel: 'AI: add transition',
  });
  if (!result.success) {
    return {
      success: false,
      error: result.warnings.map(warning => warning.message).join('; ') || 'Could not add transition',
      data: result,
    };
  }

  // Report the length the editor stored: it clamps to the kind's limits (X16).
  const stored = useTimelineStore.getState().clips.find((clip) => clip.id === clipAId)?.transitionOut;
  const clampWarnings = result.warnings.filter((warning) => warning.code === 'clamped').map((warning) => warning.message);
  return {
    success: true,
    data: {
      clipAId,
      clipBId,
      type,
      duration: stored?.duration ?? duration,
      ...(clampWarnings.length > 0 ? { requestedDuration: duration, warnings: clampWarnings } : {}),
      changedClipIds: result.changedClipIds,
      ...describeMutationEntities(
        mutationSnapshot,
        collectTransitions(useTimelineStore.getState().clips),
      ),
    },
  };
}

export async function handleRemoveTransition(
  args: Record<string, unknown>,
  timelineStore: TimelineStore
): Promise<ToolResult> {
  const clipId = args.clipId as string;
  const edge = args.edge as 'in' | 'out';
  if (edge !== 'in' && edge !== 'out') {
    return { success: false, error: 'Edge must be "in" or "out"' };
  }

  const clip = timelineStore.clips.find(c => c.id === clipId);
  if (!clip) return { success: false, error: `Clip not found: ${clipId}` };

  const mutationSnapshot = captureMutationEntitySnapshot(
    'transition',
    collectTransitions(useTimelineStore.getState().clips),
  );
  const { removeTransition } = useTimelineStore.getState();
  const result = removeTransition(clipId, edge, {
    source: 'ai-tool',
    historyLabel: 'AI: remove transition',
  });
  if (!result.success) {
    return {
      success: false,
      error: result.warnings.map(warning => warning.message).join('; ') || 'Could not remove transition',
      data: result,
    };
  }

  return {
    success: true,
    data: {
      clipId,
      edge,
      removed: true,
      changedClipIds: result.changedClipIds,
      ...describeMutationEntities(
        mutationSnapshot,
        collectTransitions(useTimelineStore.getState().clips),
      ),
    },
  };
}

function collectTransitions(clips: readonly TimelineClip[]): TimelineTransition[] {
  const transitionsById = new Map<string, TimelineTransition>();
  for (const clip of clips) {
    if (clip.transitionIn) transitionsById.set(clip.transitionIn.id, clip.transitionIn);
    if (clip.transitionOut) transitionsById.set(clip.transitionOut.id, clip.transitionOut);
  }
  return [...transitionsById.values()];
}
