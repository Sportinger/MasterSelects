import type { GuidedAction, GuidedActionFamily, GuidedTargetRef, GuidedToolCall } from './choreographyTypeAliases';
import type { GuidedToolChoreographyContext } from './types';
import { t } from '../../../i18n';
import { createExecutionAction, formatToolName, readNumber, readString } from './choreographyShared';
import { resolveEffectTypeId } from '../../../effects';

export function compileEffectEdit(
  toolCall: GuidedToolCall,
  context: GuidedToolChoreographyContext,
): GuidedAction[] {
  const family: GuidedActionFamily = 'property-edit';
  const clipId = readString(toolCall.args.clipId);
  const effectId = readString(toolCall.args.effectId);
  const requestedEffectType = readString(toolCall.args.effectType);
  const effectType = requestedEffectType ? resolveEffectTypeId(requestedEffectType) : undefined;
  const actions = compilePropertiesStackEdit(toolCall, family, 'effects', t('Edit effect'));

  if (context.includeValidation && clipId) {
    actions.push({
      type: 'confirmState',
      check: {
        kind: 'effectExists',
        clipId,
        ...(effectId ? { effectId } : {}),
        ...(effectType ? { effectType } : {}),
      },
      family,
      label: t('Confirm effect change'),
    });
  }

  return actions;
}

export function compileKeyframeEdit(
  toolCall: GuidedToolCall,
  context: GuidedToolChoreographyContext,
): GuidedAction[] {
  const family: GuidedActionFamily = 'keyframes';
  const clipId = readString(toolCall.args.clipId);
  const property = readString(toolCall.args.property);
  const time = readNumber(toolCall.args.time);
  const actions = compilePropertiesStackEdit(toolCall, family, 'transform', t('Add keyframe'));

  if (property && clipId) {
    const target: GuidedTargetRef = { kind: 'propertyControl', property, clipId };
    actions.splice(actions.length - 1, 0,
      { type: 'resolveTarget', target, required: false, family },
      { type: 'moveCursorTo', target, durationMs: 520, optional: true, family, label: t('Move to {target}', { target: property }) },
      { type: 'highlightTarget', target, tone: 'primary', durationMs: 350, family },
      { type: 'clickVisual', target, optional: true, family, label: t('Click {target}', { target: property }) },
    );
  }

  if (context.includeValidation && clipId) {
    actions.push({
      type: 'confirmState',
      check: {
        kind: 'keyframeExists',
        clipId,
        ...(property ? { property } : {}),
        ...(time !== null ? { time } : {}),
      },
      family,
      label: t('Confirm keyframe'),
    });
  }

  return actions;
}

function compilePropertiesStackEdit(
  toolCall: GuidedToolCall,
  family: GuidedActionFamily,
  tab: string,
  title: string,
): GuidedAction[] {
  const clipId = readString(toolCall.args.clipId);
  const tabTarget: GuidedTargetRef = { kind: 'propertiesTab', tab };
  const actions: GuidedAction[] = [];

  if (clipId) {
    actions.push({ type: 'selectClip', clipId, family, label: t('Select clip') });
  }

  actions.push(
    { type: 'focusPanel', panel: 'clip-properties', family, label: t('Open Properties') },
    { type: 'openPropertiesTab', tab, family, label: t('Open {target}', { target: tab }) },
    { type: 'resolveTarget', target: tabTarget, required: false, family },
    { type: 'moveCursorTo', target: tabTarget, durationMs: 420, optional: true, family, label: t('Move to {target}', { target: tab }) },
    { type: 'highlightTarget', target: tabTarget, tone: 'primary', durationMs: 350, family },
    { type: 'clickVisual', target: tabTarget, optional: true, family, label: t('Click {target}', { target: tab }) },
    { type: 'callout', title, body: formatToolName(toolCall.tool), target: tabTarget, family },
    createExecutionAction(toolCall, family),
  );

  return actions;
}
