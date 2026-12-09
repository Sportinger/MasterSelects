import type { TimelineEditResult } from '../../../stores/timeline/editOperations/types';
import type { ToolResult } from '../types';

const REFUSAL = 'clip-overlap';

/** The tool result of a refused clip edit; an overlap names both clips and the ways out. */
export function clipEditFailure(result: TimelineEditResult): ToolResult {
  const error = result.warnings.map((warning) => warning.message).join(' ');
  if (!result.warnings.some((warning) => warning.code === REFUSAL)) return { success: false, error };
  return {
    success: false,
    error: `${error} Use a free time or track, make room first, or use reorderClips to swap clips.`,
    data: { refusal: REFUSAL },
  };
}

export function isClipOverlapRefusal(result: Pick<ToolResult, 'success' | 'data'>): boolean {
  return !result.success && (result.data as { refusal?: unknown } | undefined)?.refusal === REFUSAL;
}
