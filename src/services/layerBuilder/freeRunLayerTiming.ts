// Free-run timing for preview layer building and video sync (see services/freeRun).
// A free-run composition clip replaces the composition time derived from the
// playhead by its own looping clock; a free-run track group replaces the playhead
// itself for the clips on its tracks.

import type { Layer } from '../../types/layers';
import type { TimelineClip } from '../../types/timeline';
import { freeRunClock, type FreeRunLoop, type FreeRunSample } from '../freeRun/freeRunClock';
import {
  containsFreeRunComposition,
  freeRunCompositionClockKey,
  freeRunGroupClockKey,
  indexFreeRunGroupWindows,
  resolveFreeRunTrackGroups,
} from '../freeRun/freeRunTargets';
import { ProjectorTrackCollector } from '../projectorTrack/projectorTrackLayers';
import { createFrameContextAtTime, createFreeRunPlaybackContext, isVideoTrackRenderVisible } from './FrameContext';
import type { FrameContext } from './types';
import { getVisibleVideoTrackPlaybackClipsAtTime } from './videoSyncTransitionQueries';

/** Loop of a free-run composition clip: its In/Out range in composition time. */
export function getFreeRunCompositionLoop(
  clip: TimelineClip,
  ctx: Pick<FrameContext, 'compositionById' | 'frameRate'>,
): FreeRunLoop {
  const start = Number.isFinite(clip.inPoint) ? Math.max(0, clip.inPoint) : 0;
  const end = Number.isFinite(clip.outPoint) && clip.outPoint > start
    ? clip.outPoint
    : start + Math.max(0, Number.isFinite(clip.duration) ? clip.duration : 0);
  const composition = clip.compositionId ? ctx.compositionById.get(clip.compositionId) : undefined;
  return { start, end, frameRate: composition?.frameRate ?? ctx.frameRate ?? 30 };
}

/** Current composition time of a free-run composition clip. */
export function sampleFreeRunComposition(clip: TimelineClip, ctx: FrameContext): FreeRunSample {
  return freeRunClock.sample(freeRunCompositionClockKey(clip.id), getFreeRunCompositionLoop(clip, ctx), ctx.now);
}

export interface CompositionContentTiming {
  /** Time inside the composition. */
  time: number;
  /** Frame context its content is built in. */
  ctx: FrameContext;
  /** The content changes every frame even while the timeline is paused. */
  realtimePreview: boolean;
}

/**
 * Time and frame context for the content of a composition clip. A free-run clip's
 * content (keyframes, effect time, videos) plays its own looping clock with its videos
 * running; its own transform, keyframes and effects stay on the parent timeline.
 */
export function getCompositionContentTiming(
  clip: TimelineClip,
  ctx: FrameContext,
  timelineTime: number,
): CompositionContentTiming {
  const realtimePreview = ctx.freeRunning === true || containsFreeRunComposition(clip);
  return clip.freeRun
    ? { time: sampleFreeRunComposition(clip, ctx).time, ctx: createFreeRunPlaybackContext(ctx), realtimePreview }
    : { time: timelineTime, ctx, realtimePreview };
}

/**
 * Puts the content timing on a built composition layer: the nested renderer and its
 * effects run at the composition time, and running content previews at playback scale.
 */
export function applyCompositionContentTiming(layer: Layer, content: CompositionContentTiming): Layer {
  const nested = layer.source?.nestedComposition;
  if (!layer.source || !nested) return layer;
  layer.source.mediaTime = content.time;
  nested.currentTime = content.time;
  if (content.realtimePreview) nested.realtimePreview = true;
  return layer;
}

export interface FreeRunTrackFrame {
  groupId: string;
  /** Group clock in timeline seconds; the clips on the group's tracks are evaluated here. */
  time: number;
  /** Frame context at `time`, with the group's videos playing. */
  ctx: FrameContext;
}

/**
 * Track id -> the group clock its clips play on, or `null` for a track whose free-run
 * group is out of range (it shows nothing). Tracks outside free-run groups are absent.
 */
export type FreeRunTrackFrames = ReadonlyMap<string, FreeRunTrackFrame | null>;

const NO_TRACK_FRAMES: FreeRunTrackFrames = new Map();
type GroupClockSample = { key: string; loop: FreeRunLoop };
const trackFramesByContext = new WeakMap<FrameContext, { frames: FreeRunTrackFrames; clocks: GroupClockSample[] }>();

/**
 * Tracks of free-run groups in this frame, keyed by track id. Memoized per frame
 * context, so video sync and layer building see one sample.
 */
export function resolveFreeRunTrackFrames(ctx: FrameContext): FreeRunTrackFrames {
  if (!ctx.trackGroups?.some(group => group.freeRun === true)) return NO_TRACK_FRAMES;
  const cached = trackFramesByContext.get(ctx);
  if (cached) {
    // Video sync resolves the frame before the layer build: sample again (same instant,
    // same times) so the build counts the group clocks as present and keeps them running.
    for (const clock of cached.clocks) freeRunClock.sample(clock.key, clock.loop, ctx.now);
    return cached.frames;
  }

  const windows = resolveFreeRunTrackGroups(ctx.tracks, ctx.trackGroups, ctx.clips);
  const windowsById = indexFreeRunGroupWindows(windows);
  const groupTimes = new Map<string, number>();
  const frames = new Map<string, FreeRunTrackFrame | null>();
  const clocks: GroupClockSample[] = [];
  const epsilon = 1e-6;
  // Outer groups come first: an inner group is in range when its parent's clock is.
  for (const window of windows) {
    const parentTime = window.parentGroupId
      ? (windowsById.has(window.parentGroupId) ? groupTimes.get(window.parentGroupId) : ctx.playheadPosition)
      : ctx.playheadPosition;
    // Out of range, or nothing of the group visible (hidden, muted by solo): no clock runs,
    // so a hidden group costs no continuous rendering.
    const visible = [...window.allTrackIds].some(trackId => ctx.visibleVideoTrackIds.has(trackId));
    if (!visible || parentTime === undefined || parentTime + epsilon < window.start || parentTime >= window.end) {
      for (const trackId of window.trackIds) frames.set(trackId, null);
      continue;
    }
    const clock: GroupClockSample = {
      key: freeRunGroupClockKey(window.groupId),
      loop: { start: window.start, end: window.end, frameRate: ctx.frameRate ?? 30 },
    };
    clocks.push(clock);
    const { time } = freeRunClock.sample(clock.key, clock.loop, ctx.now);
    groupTimes.set(window.groupId, time);
    const frame: FreeRunTrackFrame = {
      groupId: window.groupId,
      time,
      ctx: createFrameContextAtTime(ctx, time, { playing: true }),
    };
    for (const trackId of window.trackIds) frames.set(trackId, frame);
  }
  const result = frames.size > 0 ? frames : NO_TRACK_FRAMES;
  trackFramesByContext.set(ctx, { frames: result, clocks });
  return result;
}

/**
 * Video clips to sync in this frame with the context each plays in: clips at the
 * playhead, and on tracks of free-run groups the clips at the group clock (playing).
 */
export function getVideoSyncPlaybackClips(ctx: FrameContext): Array<{ clip: TimelineClip; ctx: FrameContext }> {
  const trackFrames = resolveFreeRunTrackFrames(ctx);
  const entries = getVisibleVideoTrackPlaybackClipsAtTime(ctx)
    .filter(clip => !trackFrames.has(clip.trackId))
    .map(clip => ({ clip, ctx }));
  for (const frame of new Set(trackFrames.values())) {
    if (!frame) continue;
    for (const clip of getVisibleVideoTrackPlaybackClipsAtTime(frame.ctx)) {
      if (trackFrames.get(clip.trackId) === frame) entries.push({ clip, ctx: frame.ctx });
    }
  }
  return entries;
}

/**
 * One preview layer build over the video tracks. Clocks the build does not sample stop
 * at its end (their element left the picture). Tracks of free-run groups build at their
 * group clock, and their layers' effects read it as timeline time; tracks of a group out
 * of range show nothing. The layers of a projector track become its one projector layer.
 */
export function buildFreeRunAwareTrackLayers(
  ctx: FrameContext,
  buildTrack: (trackId: string, layerIndex: number, trackCtx: FrameContext, layers: Layer[]) => void,
): Layer[] {
  freeRunClock.beginBuild();
  try {
    const layers: Layer[] = [];
    const trackFrames = resolveFreeRunTrackFrames(ctx);
    ctx.videoTracks.forEach((track, layerIndex) => {
      const frame = trackFrames.get(track.id);
      if (frame === null) return;
      const firstTrackLayer = layers.length;
      const trackCtx = frame?.ctx ?? ctx;
      const projector = track.projector && isVideoTrackRenderVisible(ctx, track.id) ? new ProjectorTrackCollector() : null;
      projector?.begin(track, layers);
      buildTrack(track.id, layerIndex, trackCtx, layers);
      projector?.finish(layers, { compositionId: ctx.activeCompId, time: trackCtx.playheadPosition, frameRate: ctx.frameRate, clips: ctx.clips });
      for (let index = firstTrackLayer; frame && index < layers.length; index++) {
        layers[index].effectTimeSeconds = frame.time;
      }
    });
    return layers;
  } finally {
    freeRunClock.endBuild();
  }
}
