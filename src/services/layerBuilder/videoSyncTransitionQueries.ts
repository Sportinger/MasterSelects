import type { TimelineClip } from '../../types';
import {
  createTransitionSourceClip,
  DEFAULT_TRANSITION_PLACEMENT,
  planTransition,
  type ActiveTransitionPlan,
} from '../../stores/timeline/editOperations/transitionPlanner';
import type { FrameContext } from './types';
import {
  getVisibleVideoTrackClipsAtTime,
  isVisibleVideoTrackClip,
} from './videoSyncTimelineQueries';

// The planner supplies a single exact sample for rendering. For playback a
// real handle advances at 1x, so give the decoder a continuous clock instead
// of pausing it and seeking to a different "still" on every frame.
function playbackSource(clip: TimelineClip): TimelineClip {
  if (clip.transitionSourceHold !== false || !Number.isFinite(clip.transitionSourceTimeOverride)
    || clip.transitionSourceMap || clip.outPoint <= clip.inPoint) return clip;

  return {
    ...clip,
    transitionSourceTimeOverride: undefined,
    transitionSourceMap: {
      version: 1,
      segments: [{
        kind: 'linear',
        compStart: 0,
        compEnd: clip.outPoint - clip.inPoint,
        sourceStart: clip.inPoint,
        sourceEnd: clip.outPoint,
      }],
    },
  };
}

export function getVisibleVideoTrackPlaybackClipsAtTime(ctx: FrameContext): TimelineClip[] {
  const clipsById = new Map<string, TimelineClip>();
  for (const clip of getVisibleVideoTrackClipsAtTime(ctx)) {
    clipsById.set(clip.id, clip);
  }
  for (const clip of getVisibleVideoTrackTransitionClipsInWindow(
    ctx,
    ctx.playheadPosition,
    ctx.playheadPosition,
  )) {
    clipsById.set(clip.id, clip);
  }
  return [...clipsById.values()];
}

export function getVisibleVideoTrackTransitionClipsInWindow(
  ctx: FrameContext,
  windowStart: number,
  windowEnd: number,
): TimelineClip[] {
  const clipsById = new Map<string, TimelineClip>();

  for (const { outgoingClip, incomingClip, plan } of getVisibleVideoTrackTransitionPlansInWindow(
    ctx,
    windowStart,
    windowEnd,
  )) {
    const sampleTime = Math.max(
      plan.bodyStart,
      Math.min(
        ctx.playheadPosition < plan.bodyStart ? plan.bodyStart : ctx.playheadPosition,
        plan.bodyEnd - 1 / 120,
      ),
    );

    for (const [clip, participant] of [
      [outgoingClip, plan.outgoing],
      [incomingClip, plan.incoming],
    ] as const) {
      const source = createTransitionSourceClip(clip, participant, sampleTime);
      // A short clip may also be outgoing in the next transition.
      const previous = clipsById.get(clip.id);
      if (!previous || source.startTime < previous.startTime) {
        clipsById.set(clip.id, source === clip ? clip : playbackSource(source));
      }
    }
  }

  return [...clipsById.values()];
}

export function getVisibleVideoTrackTransitionPlansInWindow(
  ctx: FrameContext,
  windowStart: number,
  windowEnd: number,
): ActiveTransitionPlan[] {
  const transitions: ActiveTransitionPlan[] = [];
  const sampleWindowStart = Math.min(windowStart, windowEnd);
  const sampleWindowEnd = Math.max(windowStart, windowEnd);
  const getMediaDuration = (mediaFileId: string) => ctx.mediaFileById.get(mediaFileId)?.duration;

  for (const outgoingClip of ctx.clips) {
    const transition = outgoingClip.transitionOut;
    if (!transition || !isVisibleVideoTrackClip(ctx, outgoingClip)) continue;

    const incomingClip = ctx.clips.find((clip) => clip.id === transition.linkedClipId);
    if (!incomingClip || !isVisibleVideoTrackClip(ctx, incomingClip)) continue;

    const junctionTime = outgoingClip.startTime + outgoingClip.duration;
    const plan = planTransition({
      outgoingClip,
      incomingClip,
      transitionType: transition.type,
      requestedDuration: transition.duration,
      params: transition.params,
      placement: DEFAULT_TRANSITION_PLACEMENT,
      edgePolicy: 'hold',
      junctionTime,
      bodyOffset: transition.offset ?? 0,
      getMediaDuration,
    });
    if (!plan) continue;
    if (plan.bodyEnd <= sampleWindowStart || plan.bodyStart > sampleWindowEnd) continue;

    transitions.push({ outgoingClip, incomingClip, plan });
  }

  return transitions;
}
