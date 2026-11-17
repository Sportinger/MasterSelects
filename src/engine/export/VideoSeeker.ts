import { getNestedClipSourceTime } from './layerBuilder/nestedLayers';
import { resolveClipSourceTime, videoFrameSourceTime } from '../../services/timeline/retime/clipRetime';
// Video seeking and ready-state management for export

import { Logger } from '../../services/logger';
import type { ExportClipState, FrameContext } from './types';
import type { TimelineClip } from '../../stores/timeline/types';
import {
  createTransitionSourceClip,
  DEFAULT_TRANSITION_PLACEMENT,
  findActiveTransitionPlanForTrack,
} from '../../stores/timeline/editOperations/transitionPlanner';
import { MAX_NESTING_DEPTH } from '../../stores/timeline/constants';
import { updateRuntimePlaybackTime } from '../../services/mediaRuntime/runtimePlayback';
import { getClipSourceWindowTime, getMappedClipSourceTime } from './layerBuilder/timing';
import { isLiveInputClip } from './liveInputExport';
import { exportDiagnostics } from '../../services/export/exportDiagnostics';

const log = Logger.create('VideoSeeker');
import { ParallelDecodeManager } from '../ParallelDecodeManager';
import { htmlVideoFrameSeekTime } from '../../services/layerBuilder/videoSyncFrameSelection';

type VideoFrameCallbackVideo = HTMLVideoElement & {
  requestVideoFrameCallback: (callback: () => void) => number;
};

interface VideoSeekTarget {
  clip: TimelineClip;
  sourceTime: number;
}

function hasVideoFrameCallback(video: HTMLVideoElement): video is VideoFrameCallbackVideo {
  return 'requestVideoFrameCallback' in video;
}

/**
 * Seek all clips to the specified time for frame export.
 * Uses FrameContext for O(1) lookups instead of repeated getState() calls.
 */
export async function seekAllClipsToTime(
  ctx: FrameContext,
  clipStates: Map<string, ExportClipState>,
  parallelDecoder: ParallelDecodeManager | null,
  useParallelDecode: boolean
): Promise<void> {
  const { time } = ctx;

  // PARALLEL DECODE MODE - no HTMLVideoElement seeking needed!
  // ParallelDecoder provides VideoFrames directly, much faster than seeking videos
  if (useParallelDecode && parallelDecoder) {
    const transitionTargets = (ctx.transitionParticipantsByTrack?.size ?? 0) > 0
      ? getRenderableClips(ctx)
        .filter((clip) => {
          const track = ctx.trackMap.get(clip.trackId);
          return track?.visible && clip.source?.type === 'video';
        })
        .map((clip) => {
          const clipLocalTime = time - clip.startTime;
          return { clip, sourceTime: getClipSourceWindowTime(clip, clipLocalTime, ctx) };
        })
      : [];
    const mappedTargets = getMappedVideoSeekTargets(ctx);
    const targetsByClipId = new Map<string, VideoSeekTarget>();
    for (const target of [...transitionTargets, ...mappedTargets]) {
      targetsByClipId.set(target.clip.id, target);
    }
    const sourceTimeOverrides = new Map(
      [...targetsByClipId].map(([clipId, target]) => [clipId, target.sourceTime] as const),
    );
    await parallelDecoder.prefetchFramesForTime(time, sourceTimeOverrides);
    parallelDecoder.advanceToTime(time, sourceTimeOverrides);
    await Promise.all([...targetsByClipId.values()].map(({ clip, sourceTime }) =>
      parallelDecoder.prefetchFrameForClipSourceTime(clip.id, sourceTime)
    ));
    return;
  }

  // SEQUENTIAL MODE (single clip only)
  await seekSequentialMode(ctx, clipStates);
}

function getExportVideoElement(
  clipId: string,
  clipStates: Map<string, ExportClipState>,
  fallbackVideo: HTMLVideoElement | undefined
): HTMLVideoElement | null {
  return clipStates.get(clipId)?.preciseVideoElement ?? fallbackVideo ?? null;
}

function getRenderableClips(ctx: FrameContext): TimelineClip[] {
  return ctx.renderClipsAtTime ?? ctx.clipsAtTime;
}

function getNestedVideoClipTime(clip: TimelineClip, nestedTime: number): number {
  return getNestedClipSourceTime(clip, nestedTime - clip.startTime);
}

function getRenderableNestedClips(clip: TimelineClip, nestedTime: number): TimelineClip[] {
  if (!clip.nestedClips || !clip.nestedTracks) return [];

  const renderable: TimelineClip[] = [];
  for (const track of clip.nestedTracks) {
    if (track.type !== 'video' || track.visible === false) continue;
    const transition = findActiveTransitionPlanForTrack({
      clips: clip.nestedClips,
      trackId: track.id,
      time: nestedTime,
      placement: DEFAULT_TRANSITION_PLACEMENT,
      edgePolicy: 'hold',
    });
    if (transition) {
      renderable.push(
        createTransitionSourceClip(transition.outgoingClip, transition.plan.outgoing, nestedTime),
        createTransitionSourceClip(transition.incomingClip, transition.plan.incoming, nestedTime),
      );
      continue;
    }

    const nestedClip = clip.nestedClips.find(candidate =>
      candidate.trackId === track.id &&
      nestedTime >= candidate.startTime &&
      nestedTime < candidate.startTime + candidate.duration
    );
    if (nestedClip) renderable.push(nestedClip);
  }
  return renderable;
}

function getNestedCompositionTime(clip: TimelineClip, parentTime: number): {
  time: number;
  isMapped: boolean;
} {
  const clipLocalTime = parentTime - clip.startTime;
  const mappedSourceTime = getMappedClipSourceTime(clip, clipLocalTime);
  return {
    time: getNestedClipSourceTime(clip, clipLocalTime),
    isMapped: mappedSourceTime !== undefined,
  };
}

function collectNestedVideoSeekTargets(
  compositionClip: TimelineClip,
  parentTime: number,
  targets: VideoSeekTarget[],
  mappedAncestor = false,
  mappedOnly = false,
  depth = 0,
): void {
  if (depth >= MAX_NESTING_DEPTH) return;

  const { time: nestedTime, isMapped } = getNestedCompositionTime(compositionClip, parentTime);
  const requiresMappedSourceTime = mappedAncestor || isMapped;

  for (const nestedClip of getRenderableNestedClips(compositionClip, nestedTime)) {
    if (nestedClip.isComposition && nestedClip.nestedClips && nestedClip.nestedTracks) {
      collectNestedVideoSeekTargets(
        nestedClip,
        nestedTime,
        targets,
        requiresMappedSourceTime,
        mappedOnly,
        depth + 1,
      );
      continue;
    }
    if (nestedClip.source?.type !== 'video') continue;

    const nestedLocalTime = nestedTime - nestedClip.startTime;
    const mappedSourceTime = getMappedClipSourceTime(nestedClip, nestedLocalTime);
    if (!mappedOnly || requiresMappedSourceTime || mappedSourceTime !== undefined) {
      targets.push({
        clip: nestedClip,
        sourceTime: mappedSourceTime ?? getNestedVideoClipTime(nestedClip, nestedTime),
      });
    }
  }
}

function getMappedVideoSeekTargets(ctx: FrameContext): VideoSeekTarget[] {
  const targets: VideoSeekTarget[] = [];

  for (const clip of getRenderableClips(ctx)) {
    const track = ctx.trackMap.get(clip.trackId);
    if (!track?.visible) continue;

    if (clip.isComposition && clip.nestedClips && clip.nestedTracks) {
      collectNestedVideoSeekTargets(clip, ctx.time, targets);
      continue;
    }
    if (clip.source?.type !== 'video') continue;

    const clipLocalTime = ctx.time - clip.startTime;
    targets.push({ clip, sourceTime: getClipSourceWindowTime(clip, clipLocalTime, ctx) });
  }

  return targets;
}

/** Counts slow and fallen-back precise seeks in the export run's diagnostics (debugExport `exportStats`). */
export function recordExportSeekOutcome(
  outcome: VideoSeekOutcome,
  clip: Pick<TimelineClip, 'id' | 'name'> | null,
  exportTime: number,
): void {
  if (!outcome.timedOut) return;
  exportDiagnostics.recordSeekTimeout({
    exportTime,
    sourceTime: outcome.targetTime,
    clipId: clip?.id,
    clipName: clip?.name,
    usedPreviousFrame: outcome.usedPreviousFrame,
  });
}

async function seekSequentialMode(
  ctx: FrameContext,
  clipStates: Map<string, ExportClipState>
): Promise<void> {
  const { time, trackMap } = ctx;
  const seekPromises: Promise<void>[] = [];
  const usedLazy = new Set<ExportClipState>();
  const startLazy = async (state: ExportClipState | undefined): Promise<void> => {
    const lazy = state?.lazyFrameProvider;
    if (!state || !lazy) return;
    usedLazy.add(state);
    if (state.frameProvider) return;
    lazy.pending ??= lazy.start().finally(() => { lazy.pending = null; });
    await lazy.pending;
  };

  for (const clip of getRenderableClips(ctx)) {
    const track = trackMap.get(clip.trackId);
    if (!track?.visible) continue;

    // Handle nested composition clips
    if (clip.isComposition && clip.nestedClips && clip.nestedTracks) {
      const nestedTargets: VideoSeekTarget[] = [];
      collectNestedVideoSeekTargets(clip, time, nestedTargets);

      for (const { clip: nestedClip, sourceTime: nestedClipTime } of nestedTargets) {
        if (nestedClip.source?.type === 'video') {
          if (isLiveInputClip(nestedClip)) continue;
          const nestedState = clipStates.get(nestedClip.id);
          await startLazy(nestedState);

          if (nestedState?.frameProvider?.seekExact) {
            seekPromises.push(nestedState.frameProvider.seekExact(nestedClipTime).then(() => {
              updateRuntimePlaybackTime(nestedState.runtimeSource, nestedClipTime, 'export');
            }));
            continue;
          }

          if (nestedState?.isSequential && nestedState.webCodecsPlayer) {
            seekPromises.push(nestedState.webCodecsPlayer.seekDuringExport(nestedClipTime).then(() => {
              updateRuntimePlaybackTime(nestedState?.runtimeSource, nestedClipTime, 'export');
            }));
            continue;
          }

          const nestedVideo = getExportVideoElement(
            nestedClip.id,
            clipStates,
            nestedClip.source?.videoElement
          );
          if (nestedVideo) {
            seekPromises.push(seekVideo(nestedVideo, nestedClipTime).then(outcome => {
              recordExportSeekOutcome(outcome, nestedClip, time);
              updateRuntimePlaybackTime(nestedState?.runtimeSource, nestedClipTime, 'export');
            }));
          }
        }
      }
      continue;
    }

    // Handle regular video clips
    if (clip.source?.type === 'video') {
      if (isLiveInputClip(clip)) continue;
      const clipLocalTime = time - clip.startTime;

      // Calculate clip time (handles speed keyframes and reversed clips)
      let clipTime: number;
      try {
        clipTime = getClipSourceWindowTime(clip, clipLocalTime, ctx);
      } catch {
        clipTime = videoFrameSourceTime(resolveClipSourceTime(clip, clipLocalTime));
      }

      const clipState = clipStates.get(clip.id);
      await startLazy(clipState);

      if (clipState?.frameProvider?.seekExact) {
        seekPromises.push(clipState.frameProvider.seekExact(clipTime).then(() => {
          updateRuntimePlaybackTime(clipState.runtimeSource, clipTime, 'export');
        }));
        continue;
      }

      if (clipState?.isSequential && clipState.webCodecsPlayer) {
        // FAST MODE: WebCodecs sequential decoding
        seekPromises.push(clipState.webCodecsPlayer.seekDuringExport(clipTime).then(() => {
          updateRuntimePlaybackTime(clipState.runtimeSource, clipTime, 'export');
        }));
        continue;
      }

      const exportVideo = getExportVideoElement(clip.id, clipStates, clip.source.videoElement);
      if (exportVideo) {
        // PRECISE MODE: HTMLVideoElement seeking
        seekPromises.push(seekVideo(exportVideo, clipTime).then(outcome => {
          recordExportSeekOutcome(outcome, clip, time);
          updateRuntimePlaybackTime(clipState?.runtimeSource, clipTime, 'export');
        }));
      }
    }
  }

  if (seekPromises.length > 0) {
    await Promise.all(seekPromises);
  }

  // Export time only moves forward: a lazily started decoder not rendered in this frame is done.
  for (const state of clipStates.values()) {
    if (state.lazyFrameProvider && state.frameProvider && !usedLazy.has(state)) {
      state.lazyFrameProvider.release();
    }
  }
}

/**
 * Seek a video element to a specific time with frame-accurate waiting.
 */
function waitForVideoCondition(
  video: HTMLVideoElement,
  events: Array<'loadedmetadata' | 'loadeddata' | 'canplay' | 'canplaythrough' | 'seeked' | 'error'>,
  timeoutMs: number,
  ready: () => boolean
): Promise<boolean> {
  return new Promise((resolve) => {
    if (ready()) {
      resolve(true);
      return;
    }

    const timeoutId = setTimeout(() => {
      cleanup();
      resolve(ready());
    }, timeoutMs);

    const cleanup = () => {
      clearTimeout(timeoutId);
      for (const eventName of events) {
        video.removeEventListener(eventName, onEvent);
      }
    };

    const onEvent = () => {
      if (!ready()) {
        return;
      }
      cleanup();
      resolve(true);
    };

    for (const eventName of events) {
      video.addEventListener(eventName, onEvent);
    }
  });
}

async function waitForVideoFrame(video: HTMLVideoElement): Promise<void> {
  if (hasVideoFrameCallback(video)) {
    await new Promise<void>((resolve) => {
      let resolved = false;
      const timeoutId = setTimeout(() => {
        if (resolved) return;
        resolved = true;
        resolve();
      }, 120);

      video.requestVideoFrameCallback(() => {
        if (resolved) return;
        resolved = true;
        clearTimeout(timeoutId);
        resolve();
      });
    });
    return;
  }

  await new Promise<void>((resolve) => {
    setTimeout(() => {
      setTimeout(resolve, 16);
    }, 16);
  });
}

async function ensureVideoReadyForExport(video: HTMLVideoElement, targetTime: number): Promise<void> {
  if (!video.src && !video.currentSrc) {
    return;
  }

  if (video.readyState < 1) {
    try {
      video.load();
    } catch {
      // Ignore load() failures on detached elements.
    }
    await waitForVideoCondition(
      video,
      ['loadedmetadata', 'error'],
      4000,
      () => video.readyState >= 1
    );
  }

  // A slow seek can outlast the initial seek event budget. It still needs
  // a decoded frame before the exporter can consume this video.
  if (video.readyState < 2 || video.seeking) {
    await waitForVideoCondition(
      video,
      ['loadeddata', 'canplay', 'canplaythrough', 'seeked', 'error'],
      1200,
      () => !video.seeking && video.readyState >= 2
    );
  }

  if (video.readyState < 2 && !video.seeking && video.muted) {
    try {
      await Promise.race([
        video.play().catch(() => undefined),
        new Promise((resolve) => setTimeout(resolve, 120)),
      ]);
      video.pause();
    } catch {
      // Ignore autoplay / play-pause warmup failures.
    }

    if (Math.abs(video.currentTime - targetTime) > 0.000001) {
      try {
        video.currentTime = targetTime;
      } catch {
        // Ignore re-seek failures after warmup attempt.
      }
    }
  }

  if (!video.seeking && video.readyState >= 2) {
    await waitForVideoFrame(video);
  }
}

/** How a precise-mode (HTMLVideoElement) seek ended. */
export interface VideoSeekOutcome {
  targetTime: number;
  /** The seek exceeded its event budget. */
  timedOut: boolean;
  /**
   * Still no decoded frame for targetTime when the frame was due: the element shows its previous
   * frame, so the exported frame repeats it. Only possible after a timeout.
   */
  usedPreviousFrame: boolean;
}

export const VIDEO_SEEK_TIMEOUT_MS = 2000;

export async function seekVideo(video: HTMLVideoElement, time: number): Promise<VideoSeekOutcome> {
  const duration = Number.isFinite(video.duration) ? video.duration : 0;
  const maxSeekTime = duration > 0 ? Math.max(0, duration - 0.001) : 0;
  const clamp = (value: number) => duration > 0 ? Math.max(0, Math.min(value, maxSeekTime)) : Math.max(0, value);
  const targetTime = clamp(time);
  // A seek to exactly k/fps can present frame k-1: Chromium compares whole microseconds and the stored
  // time of frame k is rounded up, so at 30 fps every third exported frame repeated the one before it.
  const position = clamp(htmlVideoFrameSeekTime(video, time));

  // A nearby time may be on the other side of a backward frame boundary.
  if (Math.abs(video.currentTime - position) < 0.000001 && !video.seeking) {
    await ensureVideoReadyForExport(video, position);
    return { targetTime, timedOut: false, usedPreviousFrame: false };
  }

  let timedOut = false;
  await new Promise<void>((resolve) => {
    let resolved = false;

    const finish = () => {
      if (resolved) return;
      resolved = true;
      cleanup();
      resolve();
    };

    const timeoutId = setTimeout(() => {
      timedOut = true;
      log.debug(`Seek timeout at ${targetTime} (readyState=${video.readyState}, seeking=${video.seeking}); waiting briefly for the frame`);
      finish();
    }, VIDEO_SEEK_TIMEOUT_MS);

    const cleanup = () => {
      clearTimeout(timeoutId);
      video.removeEventListener('seeked', onSeeked);
      video.removeEventListener('loadeddata', onReady);
      video.removeEventListener('canplay', onReady);
      video.removeEventListener('error', onReady);
    };

    const onReady = () => {
      if (!video.seeking && video.readyState >= 2) {
        finish();
      }
    };

    const onSeeked = () => {
      finish();
    };

    video.addEventListener('seeked', onSeeked);
    video.addEventListener('loadeddata', onReady);
    video.addEventListener('canplay', onReady);
    video.addEventListener('error', onReady);

    try {
      video.currentTime = position;
    } catch {
      finish();
    }
  });

  await ensureVideoReadyForExport(video, position);
  if (!timedOut) return { targetTime, timedOut, usedPreviousFrame: false };
  const usedPreviousFrame = video.seeking || video.readyState < 2;
  if (usedPreviousFrame) {
    log.warn(`Seek timeout at ${targetTime}: no decoded frame yet, the export frame repeats the previous frame`, {
      readyState: video.readyState, seeking: video.seeking,
    });
  } else {
    log.info(`Seek at ${targetTime} exceeded ${VIDEO_SEEK_TIMEOUT_MS} ms; the frame was decoded before rendering`);
  }
  return { targetTime, timedOut, usedPreviousFrame };
}

/**
 * Wait for all video clips at a given time to have their frames ready.
 * Uses FrameContext for O(1) lookups.
 */
export async function waitForAllVideosReady(
  ctx: FrameContext,
  clipStates: Map<string, ExportClipState>,
  _parallelDecoder: ParallelDecodeManager | null,
  useParallelDecode: boolean
): Promise<void> {
  // PARALLEL DECODE MODE - frames are already ready from prefetchFramesForTime
  // No need to wait for HTMLVideoElement
  if (useParallelDecode) {
    return;
  }

  // SEQUENTIAL MODE - wait for WebCodecs player (not HTMLVideoElement)
  const { trackMap } = ctx;

  const videoClips = getRenderableClips(ctx).filter(clip => {
    const track = trackMap.get(clip.trackId);
    return track?.visible && clip.source?.type === 'video';
  });

  if (videoClips.length === 0) return;

  // Only wait for sequential WebCodecs clips
  for (const clip of videoClips) {
    const clipState = clipStates.get(clip.id);
    if (clipState?.isSequential && clipState.webCodecsPlayer) {
      // WebCodecs player handles its own frame readiness
      continue;
    }
  }
}
