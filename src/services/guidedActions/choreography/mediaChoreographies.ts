import type { GuidedAction, GuidedActionFamily, GuidedTargetRef, GuidedToolCall } from './choreographyTypeAliases';
import type { GuidedToolChoreographyContext } from './types';
import { plural, t } from '../../../i18n';
import {
  createCustomConfirmation,
  createExecutionAction,
  formatMaybeNumber,
  formatSeconds,
  mediaItemTarget,
  readNumber,
  readString,
  readStringArray,
  timelineTimeTarget,
} from './choreographyShared';

export function compileAddClipSegment(
  toolCall: GuidedToolCall,
  context: GuidedToolChoreographyContext,
): GuidedAction[] {
  const family: GuidedActionFamily = 'media';
  const mediaFileId = readString(toolCall.args.mediaFileId);
  const trackId = readString(toolCall.args.trackId);
  const startTime = readNumber(toolCall.args.startTime);
  const mediaTarget = mediaFileId ? mediaItemTarget(mediaFileId) : undefined;
  const timelineTarget = startTime !== null
    ? {
        kind: 'timelineTime' as const,
        ...(trackId ? { trackId } : {}),
        time: startTime,
      }
    : undefined;
  const actions: GuidedAction[] = [
    { type: 'focusPanel', panel: 'media', family, label: t('Open Media') },
  ];

  if (mediaTarget) {
    actions.push(
      { type: 'resolveTarget', target: mediaTarget, required: false, family },
      { type: 'moveCursorTo', target: mediaTarget, durationMs: 420, optional: true, family, label: t('Move to media item') },
      { type: 'highlightTarget', target: mediaTarget, tone: 'primary', durationMs: 260, family, label: t('Highlight media item') },
      { type: 'clickVisual', target: mediaTarget, optional: true, family, label: t('Pick up media item') },
    );
  }

  actions.push({ type: 'focusPanel', panel: 'timeline', family, label: t('Open timeline') });

  if (timelineTarget) {
    actions.push(
      { type: 'scrollIntoView', target: timelineTarget, block: 'center', family, label: t('Reveal {time}', { time: formatMaybeNumber(startTime) }) },
      mediaTarget
        ? { type: 'dragCursor', from: mediaTarget, to: timelineTarget, durationMs: 760, optional: true, family, label: t('Drag media to timeline') }
        : { type: 'moveCursorTo', target: timelineTarget, durationMs: 520, optional: true, family, label: t('Move to timeline position') },
    );
  }

  actions.push(createExecutionAction(toolCall, family));

  if (timelineTarget) {
    actions.push({
      type: 'highlightTarget',
      target: timelineTarget,
      tone: 'success',
      durationMs: 220,
      family,
      label: t('Highlight drop position'),
    });
  }

  actions.push({
    type: 'callout',
    title: t('Added clip segment'),
    body: timelineTarget ? t('Placed at {time}.', { time: formatMaybeNumber(startTime) }) : t('Media was added to the timeline.'),
    target: timelineTarget ?? mediaTarget,
    family,
  });

  if (context.includeValidation) {
    actions.push(createCustomConfirmation(toolCall, family));
  }

  return actions;
}

export function compileImportLocalFiles(
  toolCall: GuidedToolCall,
  context: GuidedToolChoreographyContext,
): GuidedAction[] {
  const family: GuidedActionFamily = 'media';
  const paths = readStringArray(toolCall.args.paths);
  const addToTimeline = toolCall.args.addToTimeline === true;
  const trackId = readString(toolCall.args.trackId);
  const startTime = readNumber(toolCall.args.startTime) ?? 0;
  const mediaPanelTarget: GuidedTargetRef = { kind: 'panel', panel: 'media' };
  const timelineTarget = addToTimeline
    ? timelineTimeTarget(startTime, trackId ?? undefined)
    : undefined;
  const actions: GuidedAction[] = [
    { type: 'focusPanel', panel: 'media', family, label: t('Open Media') },
    {
      type: 'callout',
      title: t('Import local files'),
      body: paths.length > 0
        ? plural(paths.length, 'Import {count} file.', 'Import {count} files.')
        : t('Import files into the media panel.'),
      target: mediaPanelTarget,
      family,
    },
  ];

  if (timelineTarget) {
    actions.push(
      { type: 'moveCursorTo', target: mediaPanelTarget, durationMs: 380, optional: true, family, label: t('Move to Media') },
      { type: 'focusPanel', panel: 'timeline', family, label: t('Open timeline') },
      { type: 'scrollIntoView', target: timelineTarget, block: 'center', family, label: t('Reveal {time}', { time: formatSeconds(startTime) }) },
      { type: 'dragCursor', from: mediaPanelTarget, to: timelineTarget, durationMs: 720, optional: true, family, label: t('Drag import to timeline') },
    );
  }

  actions.push(createExecutionAction(toolCall, family));

  if (timelineTarget) {
    actions.push(
      {
        type: 'highlightTarget',
        target: timelineTarget,
        tone: 'success',
        durationMs: 260,
        family,
        label: t('Highlight placement'),
      },
      {
        type: 'callout',
        title: t('Imported to timeline'),
        body: t('Placed at {time}.', { time: formatMaybeNumber(startTime) }),
        target: timelineTarget,
        family,
      },
    );
  }

  if (context.includeValidation) {
    actions.push({
      type: 'confirmState',
      check: { kind: 'mediaItemImported' },
      family,
      label: t('Confirm media import'),
    });
  }

  return actions;
}

export function compileDownloadAndImportVideo(
  toolCall: GuidedToolCall,
  context: GuidedToolChoreographyContext,
): GuidedAction[] {
  const family: GuidedActionFamily = 'media';
  const title = readString(toolCall.args.title);
  const startTime = readNumber(toolCall.args.startTime) ?? 0;
  const downloadPanelTarget: GuidedTargetRef = { kind: 'panel', panel: 'media' };
  const timelineTarget = timelineTimeTarget(startTime);
  const actions: GuidedAction[] = [
    { type: 'focusPanel', panel: 'media', family, label: t('Open Media') },
    {
      type: 'callout',
      title: t('Download video'),
      body: title ? t('Download "{title}" and place it on the timeline.', { title }) : t('Download and place the video on the timeline.'),
      target: downloadPanelTarget,
      family,
    },
    { type: 'moveCursorTo', target: downloadPanelTarget, durationMs: 380, optional: true, family, label: t('Move to Media downloads') },
    { type: 'focusPanel', panel: 'timeline', family, label: t('Open timeline') },
    { type: 'scrollIntoView', target: timelineTarget, block: 'center', family, label: t('Reveal {time}', { time: formatSeconds(startTime) }) },
    { type: 'dragCursor', from: downloadPanelTarget, to: timelineTarget, durationMs: 720, optional: true, family, label: t('Drag download to timeline') },
    createExecutionAction(toolCall, family),
    {
      type: 'highlightTarget',
      target: timelineTarget,
      tone: 'success',
      durationMs: 260,
      family,
      label: t('Highlight pending clip'),
    },
    {
      type: 'callout',
      title: t('Download started'),
      body: t('Pending clip placed at {time}.', { time: formatMaybeNumber(startTime) }),
      target: timelineTarget,
      family,
    },
  ];

  if (context.includeValidation) {
    actions.push(createCustomConfirmation(toolCall, family));
  }

  return actions;
}
