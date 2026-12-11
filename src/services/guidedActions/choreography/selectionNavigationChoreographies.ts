import type { GuidedAction, GuidedActionFamily, GuidedTargetRef, GuidedToolCall } from './choreographyTypeAliases';
import type { GuidedToolChoreographyContext } from './types';
import { plural, t } from '../../../i18n';
import {
  clipTarget,
  createCustomConfirmation,
  createExecutionAction,
  formatSeconds,
  readNumber,
  readStringArray,
} from './choreographyShared';

export function compileSelectClips(
  toolCall: GuidedToolCall,
  context: GuidedToolChoreographyContext,
): GuidedAction[] {
  const family: GuidedActionFamily = 'selection-navigation';
  const clipIds = readStringArray(toolCall.args.clipIds);
  const primaryClipId = clipIds[0];
  const primaryTarget = primaryClipId ? clipTarget(primaryClipId) : undefined;
  const actions: GuidedAction[] = [
    { type: 'focusPanel', panel: 'timeline', family, label: t('Open timeline') },
  ];

  if (primaryTarget) {
    actions.push(
      { type: 'resolveTarget', target: primaryTarget, required: false, family },
      { type: 'moveCursorTo', target: primaryTarget, durationMs: 420, optional: true, family, label: t('Move to clip') },
      { type: 'clickVisual', target: primaryTarget, optional: true, family, label: t('Click clip') },
      { type: 'highlightTarget', target: primaryTarget, tone: 'primary', durationMs: 350, family },
      { type: 'callout', title: t('Select clips'), body: plural(clipIds.length, '{count} clip', '{count} clips'), target: primaryTarget, family },
    );
  } else {
    actions.push({ type: 'callout', title: t('Select clips'), body: t('Updating the current selection.'), family });
  }

  actions.push(createExecutionAction(toolCall, family));

  if (context.includeValidation) {
    actions.push(...clipIds.map((clipId): GuidedAction => ({
      type: 'confirmState',
      check: { kind: 'clipSelected', clipId },
      family,
      label: t('Confirm {clipId} selected', { clipId }),
    })));
  }

  return actions;
}

export function compileSetPlayhead(
  toolCall: GuidedToolCall,
  context: GuidedToolChoreographyContext,
): GuidedAction[] {
  const family: GuidedActionFamily = 'selection-navigation';
  const time = readNumber(toolCall.args.time);
  const actions: GuidedAction[] = [
    { type: 'focusPanel', panel: 'timeline', family, label: t('Open timeline') },
  ];

  if (time !== null) {
    const timeTarget: GuidedTargetRef = { kind: 'timelineTime', time };
    actions.push(
      { type: 'setPlayheadVisual', time, family, label: t('Move playhead to {time}', { time: formatSeconds(time) }) },
      { type: 'scrollIntoView', target: timeTarget, block: 'center', family, label: t('Reveal {time}', { time: formatSeconds(time) }) },
      { type: 'moveCursorTo', target: timeTarget, durationMs: 500, family, label: t('Point at {time}', { time: formatSeconds(time) }) },
      { type: 'highlightTarget', target: timeTarget, tone: 'primary', durationMs: 350, family },
      { type: 'callout', title: t('Move playhead'), body: t('Set timeline position to {time}.', { time: formatSeconds(time) }), target: timeTarget, family },
    );
  } else {
    actions.push({ type: 'callout', title: t('Move playhead'), body: t('Updating the timeline position.'), family });
  }

  actions.push(createExecutionAction(toolCall, family));

  if (context.includeValidation) {
    actions.push(time !== null
      ? {
        type: 'confirmState',
        check: { kind: 'playheadAtTime', time, toleranceSeconds: 0.001 },
        family,
        label: t('Confirm playhead position'),
      }
      : createCustomConfirmation(toolCall, family));
  }

  return actions;
}
