import type { TimelineToolId } from '../../../stores/timeline/types';
import type { TimelineEditOperation } from '../../../stores/timeline/editOperations/types';
import type { GuidedAction, GuidedTargetRef, GuidedTone } from '../types';
import { formatNumber, plural, t } from '../../../i18n';

export interface TimelineReplayTarget {
  target: GuidedTargetRef;
  label?: string;
  tone?: GuidedTone;
}

export interface TimelineReplayPoint {
  target: GuidedTargetRef;
  durationMs?: number;
  label?: string;
}

export interface TimelineReplayLabel {
  title: string;
  body?: string;
  target?: GuidedTargetRef;
}

export interface TimelineEditReplayDescriptor {
  operationId: string;
  operationType: TimelineEditOperation['type'];
  toolId: TimelineToolId;
  targets: TimelineReplayTarget[];
  pointerPath?: TimelineReplayPoint[];
  overlayLabels?: TimelineReplayLabel[];
  durationMs?: number;
}

export function createTimelineEditReplayDescriptor(
  operation: TimelineEditOperation,
): TimelineEditReplayDescriptor {
  const toolId = getTimelineReplayToolId(operation);
  const targets = getTimelineReplayTargets(operation);
  const pointerPath = getTimelineReplayPointerPath(operation, targets);
  const overlayLabels = [{
    title: formatOperationTitle(operation),
    body: formatOperationBody(operation),
    target: targets[0]?.target,
  }];

  return {
    operationId: operation.id,
    operationType: operation.type,
    toolId,
    targets,
    ...(pointerPath.length > 0 ? { pointerPath } : {}),
    overlayLabels,
    durationMs: getTimelineReplayDurationMs(operation),
  };
}

export function compileTimelineEditReplayDescriptor(
  descriptor: TimelineEditReplayDescriptor,
): GuidedAction[] {
  const family = 'timeline-edit' as const;
  const actions: GuidedAction[] = [
    { type: 'focusPanel', panel: 'timeline', family, label: t('Open timeline') },
  ];

  for (const target of descriptor.targets) {
    actions.push(
      { type: 'resolveTarget', target: target.target, required: false, optional: true, family, label: target.label },
      { type: 'highlightTarget', target: target.target, tone: target.tone ?? 'primary', durationMs: 280, optional: true, family, label: target.label },
    );
  }

  for (const point of descriptor.pointerPath ?? []) {
    actions.push({
      type: 'moveCursorTo',
      target: point.target,
      durationMs: point.durationMs ?? 320,
      optional: true,
      family,
      label: point.label,
    });
  }

  for (const label of descriptor.overlayLabels ?? []) {
    actions.push({
      type: 'callout',
      title: label.title,
      body: label.body,
      target: label.target,
      family,
      label: label.title,
    });
  }

  actions.push({
    type: 'confirmState',
    check: {
      kind: 'custom',
      id: `timeline-replay:${descriptor.operationType}`,
      label: descriptor.overlayLabels?.[0]?.title ?? descriptor.operationType,
      data: {
        operationId: descriptor.operationId,
        operationType: descriptor.operationType,
        toolId: descriptor.toolId,
      },
    },
    family,
    label: t('Confirm timeline replay'),
  });

  return actions;
}

export function getTimelineReplayToolId(operation: TimelineEditOperation): TimelineToolId {
  switch (operation.type) {
    case 'split-at-time':
    case 'split-at-times':
      return 'blade';
    case 'split-all-at-time':
      return 'blade-all-tracks';
    case 'merge-midi-clips':
      return 'glue';
    case 'select-clips-from-time':
      if (operation.trackIds === undefined && operation.direction === 'forward') return 'track-select-forward-all';
      return operation.direction === 'backward' ? 'track-select-backward' : 'track-select-forward';
    case 'ripple-delete-selection':
      return 'ripple-delete';
    case 'delete-gap-at-time':
    case 'delete-all-gaps':
      return 'delete-gap';
    case 'trim-clip':
    case 'trim-edge-to-time':
      return 'edge-trim';
    case 'ripple-trim-edge-to-time':
      return 'ripple-trim';
    case 'rolling-edit':
      return 'rolling-edit';
    case 'slip-clip':
      return 'slip';
    case 'slide-clip':
      return 'slide';
    case 'rate-stretch-clip':
      return 'rate-stretch';
    case 'place-timeline-range':
      return operation.mode;
    case 'lift-range':
      return 'lift-range';
    case 'extract-range':
      return 'extract-range';
    case 'move-clips':
    case 'move-clips-resolved':
      return 'position-overwrite';
    case 'keyframe-transaction-begin':
    case 'keyframe-transaction-update':
    case 'keyframe-transaction-commit':
    case 'keyframe-transaction-cancel':
      return 'pen-keyframe';
    case 'delete-clips':
    case 'fade-transaction-begin':
    case 'fade-transaction-update':
    case 'fade-transaction-commit':
    case 'fade-transaction-cancel':
    case 'keyboard-delete-command':
    case 'keyboard-cycle-blend-mode-command':
    case 'transition-apply':
    case 'transition-remove':
    case 'transition-update-duration':
    case 'transition-update-offset':
    case 'transition-update-type':
    case 'transition-update-params':
    case 'transition-preview-drop':
    case 'transition-clear-preview':
      return 'select';
  }
}

function getTimelineReplayTargets(operation: TimelineEditOperation): TimelineReplayTarget[] {
  const targets: TimelineReplayTarget[] = [];
  const clipId = getPrimaryClipId(operation);
  const trackId = getPrimaryTrackId(operation);
  const time = getPrimaryTimelineTime(operation);

  if (clipId) {
    targets.push({
      target: clipTarget(clipId),
      label: t('Clip {clipId}', { clipId }),
      tone: getToneForOperation(operation),
    });
  }

  if (operation.type === 'split-at-times') {
    for (const splitTime of operation.times) {
      targets.push({
        target: timelineTimeTarget(splitTime, trackId),
        label: t('Time {time}', { time: formatTime(splitTime) }),
        tone: getToneForOperation(operation),
      });
    }
    return targets;
  }

  if (typeof time === 'number') {
    targets.push({
      target: timelineTimeTarget(time, trackId),
      label: t('Time {time}', { time: formatTime(time) }),
      tone: getToneForOperation(operation),
    });
  }

  if (operation.type === 'lift-range' || operation.type === 'extract-range') {
    const range = operation.range;
    if (range) {
      targets.push(
        {
          target: timelineTimeTarget(range.startTime, range.trackIds[0]),
          label: t('Range start {time}', { time: formatTime(range.startTime) }),
          tone: getToneForOperation(operation),
        },
        {
          target: timelineTimeTarget(range.endTime, range.trackIds[0]),
          label: t('Range end {time}', { time: formatTime(range.endTime) }),
          tone: getToneForOperation(operation),
        },
      );
    }
  }

  return targets;
}

function getTimelineReplayPointerPath(
  operation: TimelineEditOperation,
  targets: TimelineReplayTarget[],
): TimelineReplayPoint[] {
  if (operation.type === 'split-at-times') {
    const clipId = getPrimaryClipId(operation);
    const trackId = getPrimaryTrackId(operation);
    return [
      ...(clipId ? [{ target: clipTarget(clipId), label: t('Clip {clipId}', { clipId }), durationMs: 260 }] : []),
      ...operation.times.map((time): TimelineReplayPoint => ({
        target: timelineTimeTarget(time, trackId),
        label: t('Cut at {time}', { time: formatTime(time) }),
        durationMs: 280,
      })),
    ];
  }

  if (
    operation.type === 'trim-edge-to-time' ||
    operation.type === 'ripple-trim-edge-to-time' ||
    operation.type === 'rolling-edit' ||
    operation.type === 'rate-stretch-clip'
  ) {
    const clipId = getPrimaryClipId(operation);
    const time = getPrimaryTimelineTime(operation);
    if (clipId && typeof time === 'number') {
      return [
        { target: trimHandleTarget(clipId, operation.edge), label: operation.edge === 'start' ? t('start edge') : t('end edge'), durationMs: 280 },
        { target: timelineTimeTarget(time), label: t('Drag to {time}', { time: formatTime(time) }), durationMs: 420 },
      ];
    }
  }

  if (operation.type === 'move-clips' || operation.type === 'move-clips-resolved') {
    const firstMove = operation.type === 'move-clips'
      ? operation.moves[0]
      : operation.resolvedMoves[0]
        ? {
          clipId: operation.resolvedMoves[0].clipId,
          startTime: operation.resolvedMoves[0].resolvedStartTime,
          trackId: operation.resolvedMoves[0].resolvedTrackId,
        }
        : undefined;
    if (firstMove) {
      return [
        { target: clipTarget(firstMove.clipId), label: t('Move clip'), durationMs: 260 },
        { target: timelineTimeTarget(firstMove.startTime, firstMove.trackId), label: t('Drop at {time}', { time: formatTime(firstMove.startTime) }), durationMs: 520 },
      ];
    }
  }

  return targets.map((target) => ({
    target: target.target,
    label: target.label,
    durationMs: 300,
  }));
}

function getPrimaryClipId(operation: TimelineEditOperation): string | undefined {
  switch (operation.type) {
    case 'split-at-time':
      return operation.clipIds[0];
    case 'split-at-times':
    case 'trim-clip':
    case 'rolling-edit':
    case 'slip-clip':
    case 'slide-clip':
    case 'rate-stretch-clip':
      return operation.clipId;
    case 'trim-edge-to-time':
    case 'ripple-trim-edge-to-time':
      return operation.clipIds?.[0];
    case 'ripple-delete-selection':
    case 'delete-clips':
    case 'keyboard-delete-command':
      return operation.clipIds?.[0];
    case 'keyboard-cycle-blend-mode-command':
      return operation.anchorClipId;
    case 'transition-apply':
      return operation.clipAId;
    case 'transition-remove':
    case 'transition-update-duration':
      return operation.clipId;
    case 'transition-preview-drop':
      return operation.junction?.clipAId;
    case 'fade-transaction-begin':
    case 'fade-transaction-update':
    case 'fade-transaction-commit':
    case 'fade-transaction-cancel':
    case 'keyframe-transaction-begin':
    case 'keyframe-transaction-update':
    case 'keyframe-transaction-commit':
    case 'keyframe-transaction-cancel':
      return operation.clipId;
    case 'move-clips':
      return operation.moves[0]?.clipId;
    case 'move-clips-resolved':
      return operation.resolvedMoves[0]?.clipId;
    case 'split-all-at-time':
    case 'select-clips-from-time':
    case 'delete-gap-at-time':
    case 'delete-all-gaps':
    case 'place-timeline-range':
    case 'lift-range':
    case 'extract-range':
      return undefined;
  }
}

function getPrimaryTrackId(operation: TimelineEditOperation): string | undefined {
  switch (operation.type) {
    case 'split-at-time':
    case 'split-at-times':
      return operation.scope?.trackIds?.[0];
    case 'split-all-at-time':
    case 'select-clips-from-time':
    case 'delete-gap-at-time':
    case 'delete-all-gaps':
      return operation.trackIds?.[0];
    case 'place-timeline-range':
      return operation.trackIds?.[0];
    case 'lift-range':
    case 'extract-range':
      return operation.range?.trackIds[0];
    case 'move-clips':
      return operation.moves[0]?.trackId;
    case 'move-clips-resolved':
      return operation.resolvedMoves[0]?.resolvedTrackId;
    case 'transition-apply':
      return operation.junction.trackId;
    case 'transition-update-duration':
      return operation.junction?.trackId;
    case 'transition-preview-drop':
      return operation.junction?.trackId;
    default:
      return undefined;
  }
}

function getPrimaryTimelineTime(operation: TimelineEditOperation): number | undefined {
  switch (operation.type) {
    case 'split-at-time':
    case 'split-all-at-time':
    case 'select-clips-from-time':
    case 'delete-gap-at-time':
    case 'trim-edge-to-time':
    case 'ripple-trim-edge-to-time':
    case 'rolling-edit':
    case 'rate-stretch-clip':
      return operation.time;
    case 'split-at-times':
      return operation.times[0];
    case 'trim-clip':
      return operation.startTime;
    case 'place-timeline-range':
      return operation.startTime;
    case 'move-clips':
      return operation.moves[0]?.startTime;
    case 'move-clips-resolved':
      return operation.resolvedMoves[0]?.resolvedStartTime;
    case 'lift-range':
    case 'extract-range':
      return operation.range?.startTime;
    case 'ripple-delete-selection':
    case 'delete-clips':
    case 'keyboard-delete-command':
    case 'delete-all-gaps':
    case 'fade-transaction-begin':
    case 'fade-transaction-update':
    case 'fade-transaction-commit':
    case 'fade-transaction-cancel':
    case 'keyframe-transaction-begin':
    case 'keyframe-transaction-update':
    case 'keyframe-transaction-commit':
    case 'keyframe-transaction-cancel':
    case 'slip-clip':
    case 'slide-clip':
    case 'keyboard-cycle-blend-mode-command':
    case 'transition-remove':
    case 'transition-clear-preview':
      return undefined;
    case 'transition-apply':
      return operation.junction.junctionTime;
    case 'transition-update-duration':
      return operation.junction?.junctionTime;
    case 'transition-preview-drop':
      return operation.junction?.junctionTime;
  }
}

function getTimelineReplayDurationMs(operation: TimelineEditOperation): number {
  if (operation.type === 'move-clips' || operation.type === 'move-clips-resolved' || operation.type === 'place-timeline-range') return 1100;
  if (operation.type === 'split-at-times' && operation.times.length > 1) return 1200;
  return 900;
}

function getToneForOperation(operation: TimelineEditOperation): GuidedTone {
  switch (operation.type) {
    case 'delete-clips':
    case 'ripple-delete-selection':
    case 'delete-gap-at-time':
    case 'delete-all-gaps':
    case 'keyboard-delete-command':
    case 'lift-range':
    case 'extract-range':
      return 'danger';
    case 'place-timeline-range':
    case 'move-clips':
    case 'move-clips-resolved':
    case 'transition-apply':
    case 'transition-update-duration':
      return 'success';
    default:
      return 'primary';
  }
}

function formatOperationTitle(operation: TimelineEditOperation): string {
  if (operation.type === 'transition-apply') return t('Apply Transition');
  if (operation.type === 'transition-remove') return t('Remove Transition');
  if (operation.type === 'transition-update-duration') return t('Update Transition');
  if (operation.type === 'transition-preview-drop') return t('Preview Transition Drop');
  if (operation.type === 'transition-clear-preview') return t('Clear Transition Preview');
  if (operation.type === 'fade-transaction-begin') return t('Begin Fade');
  if (operation.type === 'fade-transaction-update') return t('Update Fade');
  if (operation.type === 'fade-transaction-commit') return t('Commit Fade');
  if (operation.type === 'fade-transaction-cancel') return t('Cancel Fade');
  if (operation.type === 'keyframe-transaction-begin') return t('Begin Keyframe Edit');
  if (operation.type === 'keyframe-transaction-update') return t('Update Keyframes');
  if (operation.type === 'keyframe-transaction-commit') return t('Commit Keyframes');
  if (operation.type === 'keyframe-transaction-cancel') return t('Cancel Keyframe Edit');
  return getTimelineReplayToolId(operation)
    .split('-')
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(' ');
}

function formatOperationBody(operation: TimelineEditOperation): string {
  switch (operation.type) {
    case 'split-at-time':
    case 'split-all-at-time':
      return t('Cut at {time}.', { time: formatTime(operation.time) });
    case 'split-at-times':
      return plural(operation.times.length, 'Cut {count} time.', 'Cut {count} times.');
    case 'select-clips-from-time':
      return operation.direction === 'backward'
        ? t('Select backward from {time}.', { time: formatTime(operation.time) })
        : t('Select forward from {time}.', { time: formatTime(operation.time) });
    case 'delete-all-gaps':
      if (operation.startTime !== undefined) {
        return operation.trackIds?.length
          ? plural(operation.trackIds.length, 'Close gaps from {time} on {count} track.', 'Close gaps from {time} on {count} tracks.', { time: formatTime(operation.startTime) })
          : t('Close timeline gaps from {time}.', { time: formatTime(operation.startTime) });
      }
      return operation.trackIds?.length
        ? plural(operation.trackIds.length, 'Close all gaps on {count} track.', 'Close all gaps on {count} tracks.')
        : t('Close all timeline gaps.');
    case 'place-timeline-range':
      return operation.startTime !== undefined
        ? t('Place source at {time}.', { time: formatTime(operation.startTime) })
        : t('Place source in the timeline.');
    case 'move-clips':
      return plural(operation.moves.length, '{count} clip move.', '{count} clip moves.');
    case 'move-clips-resolved':
      return plural(operation.resolvedMoves.length, '{count} resolved clip move.', '{count} resolved clip moves.');
    case 'slip-clip':
      return t('Slip source by {time}.', { time: formatSignedSeconds(operation.sourceDelta) });
    case 'slide-clip':
      return t('Slide by {time}.', { time: formatSignedSeconds(operation.timelineDelta) });
    case 'keyboard-delete-command':
      return operation.keyframeIds.length > 0
        ? plural(operation.keyframeIds.length, 'Delete {count} keyframe.', 'Delete {count} keyframes.')
        : plural(operation.clipIds.length, 'Delete {count} clip.', 'Delete {count} clips.');
    case 'keyboard-cycle-blend-mode-command':
      return plural(operation.clipIds.length, 'Set {count} clip to {blendMode}.', 'Set {count} clips to {blendMode}.', { blendMode: operation.nextBlendMode });
    case 'transition-apply':
      return t('Apply {transition} for {time}.', { transition: operation.transitionType, time: formatTime(operation.requestedDuration) });
    case 'transition-remove':
      return operation.edge === 'in' ? t('Remove in transition.') : t('Remove out transition.');
    case 'transition-update-duration': {
      const time = formatTime(operation.requestedDuration);
      return operation.edge === 'in'
        ? t('Set in transition to {time}.', { time })
        : t('Set out transition to {time}.', { time });
    }
    case 'transition-preview-drop':
      return operation.junction
        ? t('Preview {transition} for {time}.', { transition: operation.transitionType, time: formatTime(operation.requestedDuration) })
        : t('Preview blocked {transition} drop.', { transition: operation.transitionType });
    case 'transition-clear-preview':
      return t('Clear transition preview after {reason}.', { reason: operation.reason });
    case 'fade-transaction-begin': {
      const time = formatTime(operation.originalFadeDuration);
      return operation.edge === 'left'
        ? t('Begin left fade from {time}.', { time })
        : t('Begin right fade from {time}.', { time });
    }
    case 'fade-transaction-update': {
      const time = formatTime(operation.resolvedFadeDuration);
      return operation.edge === 'left'
        ? t('Preview left fade at {time}.', { time })
        : t('Preview right fade at {time}.', { time });
    }
    case 'fade-transaction-commit': {
      const time = formatTime(operation.finalFadeDuration);
      return operation.edge === 'left'
        ? t('Set left fade to {time}.', { time })
        : t('Set right fade to {time}.', { time });
    }
    case 'fade-transaction-cancel':
      return operation.edge === 'left' ? t('Cancel left fade edit.') : t('Cancel right fade edit.');
    case 'keyframe-transaction-begin':
      return plural(operation.keyframeIds.length, 'Begin keyframe edit for {count} keyframe.', 'Begin keyframe edit for {count} keyframes.');
    case 'keyframe-transaction-update':
      return plural(operation.operations.length, 'Preview {count} keyframe operation.', 'Preview {count} keyframe operations.');
    case 'keyframe-transaction-commit':
      return plural(operation.operations.length, 'Commit {count} keyframe operation.', 'Commit {count} keyframe operations.');
    case 'keyframe-transaction-cancel':
      return plural(operation.discardKeyframeIds.length, 'Cancel keyframe edit and discard {count} keyframe.', 'Cancel keyframe edit and discard {count} keyframes.');
    default:
      return t('Replay {operation}.', { operation: operation.type });
  }
}

function clipTarget(clipId: string): GuidedTargetRef {
  return { kind: 'timelineClip', clipId };
}

function trimHandleTarget(clipId: string, edge: 'start' | 'end'): GuidedTargetRef {
  return { kind: 'timelineTrimHandle', clipId, edge };
}

function timelineTimeTarget(time: number, trackId?: string): GuidedTargetRef {
  return {
    kind: 'timelineTime',
    time,
    ...(trackId ? { trackId } : {}),
  };
}

function formatTime(time: number): string {
  const digits = Math.abs(time) < 10 ? 2 : 1;
  // Rounded like toFixed; `|| 0` keeps -0 from showing a minus sign.
  const seconds = formatNumber(Number(time.toFixed(digits)) || 0, {
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
    useGrouping: false,
  });
  return t('{seconds}s', { seconds });
}

function formatSignedSeconds(seconds: number): string {
  const prefix = seconds >= 0 ? '+' : '';
  return `${prefix}${formatTime(seconds)}`;
}
