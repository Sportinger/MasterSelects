import type { TimelineClip } from '../../../types';
import {
  getRuntimeTransition,
  normalizeTransitionParamsForDefinition,
  type TransitionDefinition,
  type TransitionParamValue,
  type TransitionType,
} from '../../../transitions';
import { msg } from '../../../i18n';

export type TransitionPlacement = 'center' | 'end-at-cut' | 'start-at-cut';
export type TransitionEdgePolicy = 'hold' | 'require-handles';
export type TransitionParticipantRole = 'outgoing' | 'incoming';
export type TransitionCoverageKind = 'visible' | 'real-handle' | 'hold';
export type TransitionHoldFrame = 'first-frame' | 'last-frame';

export const DEFAULT_TRANSITION_PLACEMENT: TransitionPlacement = 'center';

export interface TransitionTimelineRange {
  startTime: number;
  endTime: number;
}

export interface TransitionCoverageRange extends TransitionTimelineRange {
  kind: TransitionCoverageKind;
  duration: number;
  sourceStart: number;
  sourceEnd: number;
  holdFrame?: TransitionHoldFrame;
}

export interface TransitionParticipantPlan extends TransitionTimelineRange {
  clipId: string;
  trackId: string;
  role: TransitionParticipantRole;
  handleNeeded: number;
  handleAvailable: number;
  realHandleDuration: number;
  holdDuration: number;
  coverage: TransitionCoverageRange[];
}

export interface TransitionPlanBlockedReason {
  code: 'unsupported' | 'invalid-duration' | 'invalid-placement' | 'require-handles';
  message: string;
}

export interface TransitionPlan {
  transitionType: TransitionType;
  definition: TransitionDefinition;
  placement: TransitionPlacement;
  edgePolicy: TransitionEdgePolicy;
  requestedDuration: number;
  resolvedDuration: number;
  params?: Record<string, TransitionParamValue>;
  bodyOffset: number;
  junctionTime: number;
  bodyStart: number;
  bodyEnd: number;
  timingChanges: readonly [];
  outgoing: TransitionParticipantPlan;
  incoming: TransitionParticipantPlan;
  blockedReason?: TransitionPlanBlockedReason;
}

export interface ActiveTransitionPlan {
  plan: TransitionPlan;
  outgoingClip: TimelineClip;
  incomingClip: TimelineClip;
}

export interface PlanTransitionInput {
  outgoingClip: TimelineClip;
  incomingClip: TimelineClip;
  transitionType: string;
  requestedDuration: number;
  params?: Record<string, TransitionParamValue>;
  placement?: TransitionPlacement;
  edgePolicy?: TransitionEdgePolicy;
  junctionTime?: number;
  bodyOffset?: number;
  getMediaDuration?: TransitionSourceDurationResolver;
  /**
   * True when the plan sets a new length (add, edge drag, length field, kind
   * change): the length is clamped to the kind's maximum. Playback, export and
   * display leave it false, so a transition saved longer than its maximum keeps
   * playing at its stored length until the next such edit.
   */
  limitToMaxDuration?: boolean;
}

export interface FindActiveTransitionPlanInput {
  clips: readonly TimelineClip[];
  trackId: string;
  time: number;
  placement?: TransitionPlacement;
  edgePolicy?: TransitionEdgePolicy;
  getMediaDuration?: TransitionSourceDurationResolver;
}

interface TransitionCandidateIndex {
  clipsById: ReadonlyMap<string, TimelineClip>;
  candidatesByTrack: ReadonlyMap<string, readonly TimelineClip[]>;
}

const EPSILON = 1e-6;
const HOLD_FRAME_SAMPLE_EPSILON_SECONDS = 1 / 120;
const transitionCandidateIndexes = new WeakMap<readonly TimelineClip[], TransitionCandidateIndex>();

export type TransitionSourceDurationResolver = (mediaFileId: string) => number | undefined;

function getClipEnd(clip: TimelineClip): number {
  return clip.startTime + clip.duration;
}

function getTransitionCandidateIndex(clips: readonly TimelineClip[]): TransitionCandidateIndex {
  const cached = transitionCandidateIndexes.get(clips);
  if (cached) return cached;

  const clipsById = new Map<string, TimelineClip>();
  const unsortedCandidatesByTrack = new Map<string, TimelineClip[]>();

  for (const clip of clips) {
    // Preserve Array.find semantics if malformed input contains duplicate ids.
    if (!clipsById.has(clip.id)) clipsById.set(clip.id, clip);
    if (!clip.transitionOut) continue;

    const candidates = unsortedCandidatesByTrack.get(clip.trackId);
    if (candidates) {
      candidates.push(clip);
    } else {
      unsortedCandidatesByTrack.set(clip.trackId, [clip]);
    }
  }

  const candidatesByTrack = new Map<string, readonly TimelineClip[]>();
  for (const [trackId, candidates] of unsortedCandidatesByTrack) {
    candidatesByTrack.set(
      trackId,
      candidates.toSorted((a, b) => a.startTime - b.startTime),
    );
  }

  const index = { clipsById, candidatesByTrack };
  transitionCandidateIndexes.set(clips, index);
  return index;
}

function getLastHoldSourceTime(clip: TimelineClip, sourceEnd = clip.outPoint): number {
  return Math.max(clip.inPoint, sourceEnd - HOLD_FRAME_SAMPLE_EPSILON_SECONDS);
}

function getClipMediaFileId(clip: TimelineClip): string | undefined {
  return clip.source?.mediaFileId ?? clip.mediaFileId;
}

function getSourceDuration(
  clip: TimelineClip,
  getMediaDuration?: TransitionSourceDurationResolver,
): number {
  const mediaFileId = getClipMediaFileId(clip);
  const mediaDuration = mediaFileId ? getMediaDuration?.(mediaFileId) : undefined;
  if (Number.isFinite(mediaDuration) && mediaDuration && mediaDuration > 0) {
    return mediaDuration;
  }

  return Math.max(
    0,
    clip.source?.naturalDuration
      ?? Math.max(clip.outPoint, clip.inPoint + clip.duration)
  );
}

function getBodyRange(
  placement: TransitionPlacement,
  junctionTime: number,
  duration: number,
): TransitionTimelineRange {
  if (placement === 'end-at-cut') {
    return { startTime: junctionTime - duration, endTime: junctionTime };
  }
  if (placement === 'start-at-cut') {
    return { startTime: junctionTime, endTime: junctionTime + duration };
  }
  const halfDuration = duration * 0.5;
  return { startTime: junctionTime - halfDuration, endTime: junctionTime + halfDuration };
}

function addCoverage(
  coverage: TransitionCoverageRange[],
  kind: TransitionCoverageKind,
  startTime: number,
  endTime: number,
  sourceStart: number,
  sourceEnd: number,
  holdFrame?: TransitionHoldFrame,
): void {
  const duration = Math.max(0, endTime - startTime);
  if (duration <= EPSILON) return;
  coverage.push({
    kind,
    startTime,
    endTime,
    duration,
    sourceStart,
    sourceEnd,
    ...(holdFrame ? { holdFrame } : {}),
  });
}

function createBaseParticipant(
  clip: TimelineClip,
  role: TransitionParticipantRole,
  body: TransitionTimelineRange,
): TransitionParticipantPlan {
  return {
    clipId: clip.id,
    trackId: clip.trackId,
    role,
    startTime: body.startTime,
    endTime: body.endTime,
    handleNeeded: 0,
    handleAvailable: 0,
    realHandleDuration: 0,
    holdDuration: 0,
    coverage: [],
  };
}

function addIncomingLeftHandleCoverage(
  participant: TransitionParticipantPlan,
  clip: TimelineClip,
  handleStart: number,
  handleEnd: number,
  needed: number,
): void {
  const available = Math.max(0, clip.inPoint);
  const realDuration = Math.min(needed, available);
  const holdDuration = Math.max(0, needed - realDuration);
  const firstAvailableSourceTime = Math.max(0, clip.inPoint - realDuration);

  participant.handleNeeded += needed;
  participant.handleAvailable = Math.max(participant.handleAvailable, available);
  participant.realHandleDuration += realDuration;
  participant.holdDuration += holdDuration;

  if (holdDuration > EPSILON) {
    addCoverage(
      participant.coverage,
      'hold',
      handleStart,
      handleStart + holdDuration,
      firstAvailableSourceTime,
      firstAvailableSourceTime,
      'first-frame'
    );
  }

  if (realDuration > EPSILON) {
    addCoverage(
      participant.coverage,
      'real-handle',
      handleEnd - realDuration,
      handleEnd,
      clip.inPoint - realDuration,
      clip.inPoint
    );
  }
}

function addOutgoingRightHandleCoverage(
  participant: TransitionParticipantPlan,
  clip: TimelineClip,
  handleStart: number,
  handleEnd: number,
  needed: number,
  getMediaDuration?: TransitionSourceDurationResolver,
): void {
  const available = Math.max(0, getSourceDuration(clip, getMediaDuration) - clip.outPoint);
  const realDuration = Math.min(needed, available);
  const holdDuration = Math.max(0, needed - realDuration);

  participant.handleNeeded += needed;
  participant.handleAvailable = Math.max(participant.handleAvailable, available);
  participant.realHandleDuration += realDuration;
  participant.holdDuration += holdDuration;

  if (realDuration > EPSILON) {
    addCoverage(
      participant.coverage,
      'real-handle',
      handleStart,
      handleStart + realDuration,
      clip.outPoint,
      clip.outPoint + realDuration
    );
  }

  if (holdDuration > EPSILON) {
    const holdSourceTime = getLastHoldSourceTime(clip, clip.outPoint + realDuration);
    addCoverage(
      participant.coverage,
      'hold',
      handleEnd - holdDuration,
      handleEnd,
      holdSourceTime,
      holdSourceTime,
      'last-frame'
    );
  }
}

function addVisibleCoverageForGaps(
  participant: TransitionParticipantPlan,
  clip: TimelineClip,
  body: TransitionTimelineRange,
): void {
  const covered = participant.coverage.toSorted((a, b) => a.startTime - b.startTime);
  let cursor = body.startTime;

  for (const range of covered) {
    if (range.startTime > cursor + EPSILON) {
      addTimelineClipBodyCoverage(participant.coverage, clip, cursor, range.startTime);
    }
    cursor = Math.max(cursor, range.endTime);
  }

  if (cursor < body.endTime - EPSILON) {
    addTimelineClipBodyCoverage(participant.coverage, clip, cursor, body.endTime);
  }

  participant.coverage = participant.coverage.toSorted((a, b) => a.startTime - b.startTime);
}

function addTimelineClipBodyCoverage(
  coverage: TransitionCoverageRange[],
  clip: TimelineClip,
  startTime: number,
  endTime: number,
): void {
  const clipStart = clip.startTime;
  const clipEnd = getClipEnd(clip);
  const visibleStart = Math.max(startTime, clipStart);
  const visibleEnd = Math.min(endTime, clipEnd);

  if (startTime < visibleStart - EPSILON) {
    addCoverage(
      coverage,
      'hold',
      startTime,
      visibleStart,
      clip.inPoint,
      clip.inPoint,
      'first-frame',
    );
  }

  if (visibleStart < visibleEnd - EPSILON) {
    const sourceStart = clip.inPoint + Math.max(0, visibleStart - clipStart);
    const sourceEnd = sourceStart + (visibleEnd - visibleStart);
    addCoverage(coverage, 'visible', visibleStart, visibleEnd, sourceStart, sourceEnd);
  }

  if (visibleEnd < endTime - EPSILON) {
    const holdSourceTime = getLastHoldSourceTime(clip);
    addCoverage(
      coverage,
      'hold',
      visibleEnd,
      endTime,
      holdSourceTime,
      holdSourceTime,
      'last-frame',
    );
  }
}

function applyPlacementCoverage(
  placement: TransitionPlacement,
  outgoingClip: TimelineClip,
  incomingClip: TimelineClip,
  outgoing: TransitionParticipantPlan,
  incoming: TransitionParticipantPlan,
  body: TransitionTimelineRange,
  junctionTime: number,
  getMediaDuration?: TransitionSourceDurationResolver,
): void {
  incoming.handleAvailable = Math.max(incoming.handleAvailable, Math.max(0, incomingClip.inPoint));
  outgoing.handleAvailable = Math.max(
    outgoing.handleAvailable,
    Math.max(0, getSourceDuration(outgoingClip, getMediaDuration) - outgoingClip.outPoint),
  );

  if (placement === 'end-at-cut') {
    addIncomingLeftHandleCoverage(incoming, incomingClip, body.startTime, body.endTime, body.endTime - body.startTime);
  } else if (placement === 'start-at-cut') {
    addOutgoingRightHandleCoverage(outgoing, outgoingClip, body.startTime, body.endTime, body.endTime - body.startTime, getMediaDuration);
  } else {
    const incomingHandleEnd = Math.min(body.endTime, junctionTime);
    if (body.startTime < incomingHandleEnd - EPSILON) {
      addIncomingLeftHandleCoverage(
        incoming,
        incomingClip,
        body.startTime,
        incomingHandleEnd,
        incomingHandleEnd - body.startTime,
      );
    }

    const outgoingHandleStart = Math.max(body.startTime, junctionTime);
    if (outgoingHandleStart < body.endTime - EPSILON) {
      addOutgoingRightHandleCoverage(
        outgoing,
        outgoingClip,
        outgoingHandleStart,
        body.endTime,
        body.endTime - outgoingHandleStart,
        getMediaDuration,
      );
    }
  }

  addVisibleCoverageForGaps(outgoing, outgoingClip, body);
  addVisibleCoverageForGaps(incoming, incomingClip, body);
}

function findCoverageAtTime(
  participant: TransitionParticipantPlan,
  playheadPosition: number,
): TransitionCoverageRange | undefined {
  return participant.coverage.find((range) =>
    playheadPosition >= range.startTime &&
    playheadPosition <= range.endTime + EPSILON
  );
}

export function getTransitionSourceTimeForParticipant(
  participant: TransitionParticipantPlan,
  playheadPosition: number,
  fallback: number,
): number {
  const coverage = findCoverageAtTime(participant, playheadPosition);
  if (!coverage) return fallback;
  if (coverage.kind === 'hold') return coverage.sourceStart;
  return coverage.sourceStart + Math.max(0, playheadPosition - coverage.startTime);
}

function isClipNormallyVisible(clip: TimelineClip, playheadPosition: number): boolean {
  return playheadPosition >= clip.startTime && playheadPosition < clip.startTime + clip.duration;
}

export function createTransitionSourceClip(
  clip: TimelineClip,
  participant: TransitionParticipantPlan,
  playheadPosition: number,
): TimelineClip {
  const coverage = findCoverageAtTime(participant, playheadPosition);
  if (coverage?.kind === 'visible' && isClipNormallyVisible(clip, playheadPosition)) {
    return clip;
  }
  if (coverage) {
    const sourceTime = getTransitionSourceTimeForParticipant(
      participant,
      playheadPosition,
      coverage.sourceStart,
    );
    return {
      ...clip,
      startTime: coverage.startTime,
      inPoint: coverage.sourceStart,
      outPoint: Math.max(coverage.sourceStart, coverage.sourceEnd),
      transitionSourceTimeOverride: sourceTime,
      transitionSourceHold: coverage.kind === 'hold',
    };
  }

  return {
    ...clip,
    startTime: playheadPosition,
    inPoint: clip.inPoint,
    outPoint: clip.outPoint,
    transitionSourceTimeOverride: clip.inPoint,
    transitionSourceHold: true,
  };
}

function getBlockedReason(
  outgoing: TransitionParticipantPlan,
  incoming: TransitionParticipantPlan,
  edgePolicy: TransitionEdgePolicy,
): TransitionPlanBlockedReason | undefined {
  if (edgePolicy !== 'require-handles') return undefined;

  if (outgoing.holdDuration > EPSILON || incoming.holdDuration > EPSILON) {
    return {
      code: 'require-handles',
      message: msg('Transition requires more source handle than the selected clips provide.'),
    };
  }

  return undefined;
}

/** A sentence for the user when the plan had to shorten or lengthen the requested duration, else null. */
export function getTransitionDurationClampMessage(plan: TransitionPlan): string | null {
  if (Math.abs(plan.resolvedDuration - plan.requestedDuration) <= EPSILON) return null;
  const seconds = (value: number) => `${Number(value.toFixed(2))} s`;
  const limit = plan.resolvedDuration < plan.requestedDuration ? 'at most' : 'at least';
  return `${plan.definition.name} lasts ${limit} ${seconds(plan.resolvedDuration)}; `
    + `the requested ${seconds(plan.requestedDuration)} was set to ${seconds(plan.resolvedDuration)}.`;
}

/** The kind's maximum when a stored transition is longer than it (saved before lengths were clamped), else null. */
export function getStoredTransitionOverMaxDuration(transition: { type: string; duration: number }): number | null {
  const maxDuration = getRuntimeTransition(transition.type)?.maxDuration;
  if (maxDuration === undefined || !(transition.duration > maxDuration + EPSILON)) return null;
  return maxDuration;
}

export function planTransition(input: PlanTransitionInput): TransitionPlan | null {
  const definition = getRuntimeTransition(input.transitionType);
  if (!definition) return null;
  if (!Number.isFinite(input.requestedDuration) || input.requestedDuration <= 0) return null;

  const placement = definition.defaultPlacement ?? input.placement ?? DEFAULT_TRANSITION_PLACEMENT;
  const edgePolicy = input.edgePolicy ?? 'hold';
  // Edits clamp to [min, max] and report it through getTransitionDurationClampMessage;
  // stored lengths above the maximum stay as saved (see limitToMaxDuration).
  const atLeastMin = Math.max(definition.minDuration, input.requestedDuration);
  const resolvedDuration = input.limitToMaxDuration
    ? Math.min(Math.max(definition.minDuration, definition.maxDuration ?? Number.POSITIVE_INFINITY), atLeastMin)
    : atLeastMin;
  const params = normalizeTransitionParamsForDefinition(definition, input.params);
  const junctionTime = input.junctionTime ?? getClipEnd(input.outgoingClip);
  const bodyOffset = Number.isFinite(input.bodyOffset) ? input.bodyOffset ?? 0 : 0;
  const body = getBodyRange(placement, junctionTime + bodyOffset, resolvedDuration);
  const outgoing = createBaseParticipant(input.outgoingClip, 'outgoing', body);
  const incoming = createBaseParticipant(input.incomingClip, 'incoming', body);

  applyPlacementCoverage(
    placement,
    input.outgoingClip,
    input.incomingClip,
    outgoing,
    incoming,
    body,
    junctionTime,
    input.getMediaDuration,
  );

  return {
    transitionType: definition.id,
    definition,
    placement,
    edgePolicy,
    requestedDuration: input.requestedDuration,
    resolvedDuration,
    ...(params ? { params } : {}),
    bodyOffset,
    junctionTime,
    bodyStart: body.startTime,
    bodyEnd: body.endTime,
    timingChanges: [],
    outgoing,
    incoming,
    blockedReason: getBlockedReason(outgoing, incoming, edgePolicy),
  };
}

export function findActiveTransitionPlanForTrack(
  input: FindActiveTransitionPlanInput,
): ActiveTransitionPlan | null {
  const { clipsById, candidatesByTrack } = getTransitionCandidateIndex(input.clips);
  const trackClips = candidatesByTrack.get(input.trackId);
  if (!trackClips) return null;

  for (const outgoingClip of trackClips) {
    const active = planOutgoingTransition(outgoingClip, clipsById, input);
    if (active && input.time >= active.plan.bodyStart && input.time < active.plan.bodyEnd) {
      return active;
    }
  }

  return null;
}

export interface FindTransitionPlansInRangeInput extends Omit<FindActiveTransitionPlanInput, 'trackId' | 'time'> {
  /** Half-open range [startTime, endTime) on the clips' timeline. */
  startTime: number;
  endTime: number;
  /** Only transitions whose outgoing clip lies on one of these tracks. */
  trackIds?: ReadonlySet<string>;
}

/**
 * Every transition whose body overlaps [startTime, endTime). Inside a transition both
 * participants are visible, also where the range does not touch a participant's own span
 * (a range that starts after the outgoing clip ended, or ends before the incoming one starts).
 */
export function findTransitionPlansOverlappingRange(
  input: FindTransitionPlansInRangeInput,
): ActiveTransitionPlan[] {
  const { clipsById, candidatesByTrack } = getTransitionCandidateIndex(input.clips);
  const plans: ActiveTransitionPlan[] = [];
  for (const [trackId, trackClips] of candidatesByTrack) {
    if (input.trackIds && !input.trackIds.has(trackId)) continue;
    for (const outgoingClip of trackClips) {
      const active = planOutgoingTransition(outgoingClip, clipsById, input);
      if (active && active.plan.bodyStart < input.endTime && active.plan.bodyEnd > input.startTime) {
        plans.push(active);
      }
    }
  }
  return plans;
}

function planOutgoingTransition(
  outgoingClip: TimelineClip,
  clipsById: ReadonlyMap<string, TimelineClip>,
  input: Pick<FindActiveTransitionPlanInput, 'placement' | 'edgePolicy' | 'getMediaDuration'>,
): ActiveTransitionPlan | null {
  const transition = outgoingClip.transitionOut;
  if (!transition) return null;

  const incomingClip = clipsById.get(transition.linkedClipId);
  if (!incomingClip) return null;

  const plan = planTransition({
    outgoingClip,
    incomingClip,
    transitionType: transition.type,
    requestedDuration: transition.duration,
    params: transition.params,
    placement: input.placement ?? DEFAULT_TRANSITION_PLACEMENT,
    edgePolicy: input.edgePolicy ?? 'hold',
    junctionTime: getClipEnd(outgoingClip),
    bodyOffset: transition.offset ?? 0,
    getMediaDuration: input.getMediaDuration,
  });
  return plan ? { plan, outgoingClip, incomingClip } : null;
}
