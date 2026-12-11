import type { GuidedAction, GuidedActionFamily, GuidedTargetRef, GuidedToolCall } from './choreographyTypeAliases';
import type { GuidedToolChoreographyContext } from './types';
import { t } from '../../../i18n';
import {
  clipTarget,
  createCustomConfirmation,
  createExecutionAction,
  formatMaybeNumber,
  formatSeconds,
  formatToolName,
  readNumber,
  readNumberArray,
  readString,
  readStringArray,
} from './choreographyShared';

export function compileBasicTimelineEdit(
  toolCall: GuidedToolCall,
  context: GuidedToolChoreographyContext,
): GuidedAction[] {
  const family: GuidedActionFamily = 'timeline-edit';
  const clipIds = getTimelineClipIds(toolCall);
  const primaryClipId = clipIds[0];
  const primaryTarget = primaryClipId ? clipTarget(primaryClipId) : undefined;
  const splitTime = getTimelineTime(toolCall);
  const actions: GuidedAction[] = [
    { type: 'focusPanel', panel: 'timeline', family, label: t('Open timeline') },
  ];

  if (primaryTarget) {
    actions.push(
      { type: 'resolveTarget', target: primaryTarget, required: false, family },
      { type: 'highlightTarget', target: primaryTarget, tone: getTimelineTone(toolCall.tool), durationMs: 420, family },
    );
  }

  if (typeof splitTime === 'number') {
    const timeTarget: GuidedTargetRef = { kind: 'timelineTime', time: splitTime };
    actions.push(
      { type: 'setPlayheadVisual', time: splitTime, family, label: t('Move playhead to {time}', { time: formatSeconds(splitTime) }) },
      { type: 'scrollIntoView', target: timeTarget, block: 'center', family, label: t('Reveal {time}', { time: formatSeconds(splitTime) }) },
      { type: 'moveCursorTo', target: timeTarget, durationMs: 260, family, label: t('Point at {time}', { time: formatSeconds(splitTime) }) },
      { type: 'highlightTarget', target: timeTarget, tone: getTimelineTone(toolCall.tool), durationMs: 260, family },
    );
  }

  actions.push({
    type: 'callout',
    title: formatToolName(toolCall.tool),
    body: describeTimelineEdit(toolCall),
    target: primaryTarget,
    family,
  });
  actions.push(createExecutionAction(toolCall, family));

  if (context.includeValidation) {
    actions.push(createCustomConfirmation(toolCall, family));
  }

  return actions;
}

function getTimelineClipIds(toolCall: GuidedToolCall): string[] {
  const direct = readString(toolCall.args.clipId);
  if (direct) {
    return [direct];
  }
  return readStringArray(toolCall.args.clipIds);
}

function getTimelineTime(toolCall: GuidedToolCall): number | null {
  return readNumber(toolCall.args.splitTime)
    ?? readNumber(toolCall.args.newStartTime)
    ?? readNumber(toolCall.args.timelineStart)
    ?? null;
}

function getTimelineTone(tool: string): 'primary' | 'warning' | 'danger' {
  if (tool === 'deleteClip' || tool === 'deleteClips') {
    return 'danger';
  }
  if (tool === 'trimClip') {
    return 'warning';
  }
  return 'primary';
}

function describeTimelineEdit(toolCall: GuidedToolCall): string {
  switch (toolCall.tool) {
    case 'splitClip':
      return t('Split at {time}.', { time: formatMaybeNumber(readNumber(toolCall.args.splitTime)) });
    case 'splitClipEvenly':
      return t('Split into {parts} parts.', { parts: formatMaybeNumber(readNumber(toolCall.args.parts)) });
    case 'splitClipAtTimes':
      return t('Split at {count} timeline times.', { count: readNumberArray(toolCall.args.times).length });
    case 'moveClip':
      return t('Move to {time}.', { time: formatMaybeNumber(readNumber(toolCall.args.newStartTime)) });
    case 'trimClip':
      return t('Adjust clip in/out points.');
    case 'deleteClip':
    case 'deleteClips':
      return t('Remove selected timeline media.');
    default:
      return t('Apply timeline edit.');
  }
}
