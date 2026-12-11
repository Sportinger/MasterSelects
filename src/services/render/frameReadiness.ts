import type { RenderDispatcherDebugSnapshot } from '../../engine/render/dispatcher/dispatcherDebugSnapshot';
import { isPausedHtmlTargetMediaTimeUsable } from '../../engine/render/layerCollector/htmlVideoPausedFrameGuard';
import { useTimelineStore } from '../../stores/timeline';
import { renderHostPort } from './renderHostPort';
import { presentedFrameBasis } from '../../engine/texture/presentedVideoFrames';

/**
 * "Are all layers of this moment really in the picture?" After a jump a video layer can show
 * nothing (no frame decoded yet) or an older held frame until its decoder reaches the target.
 * Frame tools (captureFrame, getFramesAtTimes) wait for this before they read pixels.
 */
export interface FrameReadinessClip {
  id: string;
  startTime: number;
  duration: number;
  inPoint: number;
  speed?: number;
  reversed?: boolean;
  outPoint?: number;
}

export type MissingLayerReason = 'not-drawn' | 'held-frame' | 'other-time' | 'no-time';

export interface MissingFrameLayer {
  clipId: string;
  reason: MissingLayerReason;
  previewPath?: string;
  displayedMediaTime?: number;
  targetMediaTime?: number;
}

export interface FrameReadinessResult {
  ready: boolean;
  missingLayers: MissingFrameLayer[];
  waitedMs: number;
  /** Why the wait ended early or without a check. 'no layer details': a host that draws in a worker reports none. */
  reason?: 'tab hidden' | 'timeout' | 'decoder timeout' | 'no layer details';
  /**
   * What a ready answer rests on. 'presented-frame': every video layer's frame was reported presented
   * by its decoder (requestVideoFrameCallback). 'element-time': at least one rests only on the video
   * element's currentTime (no frame callbacks in this browser, or none reported yet).
   */
  basis?: 'presented-frame' | 'element-time';
  error?: string;
}

export interface FrameReadinessDeps {
  getSnapshot(): RenderDispatcherDebugSnapshot | null;
  requestRender(): void;
  isTabHidden(): boolean;
  now(): number;
  sleep(ms: number): Promise<void>;
  /** What readiness of these clips rests on; omitted: not reported. */
  frameBasis?(clips: readonly FrameReadinessClip[]): 'presented-frame' | 'element-time';
}

/** Collector paths that stand in for a frame that has not arrived yet. */
const HOLD_PATHS = new Set(['emergency-hold', 'same-clip-hold', 'playback-stall-hold', 'proxy-image-frame-hold']);
/** How far the drawn frame's timeline time may differ from the asked time (half a 30 fps frame). */
const DEFAULT_TOLERANCE_SECONDS = 1 / 60;

function expectedMediaTime(clip: FrameReadinessClip, time: number): number {
  const speed = Math.abs(clip.speed ?? 1) || 1;
  const offset = (time - clip.startTime) * speed;
  if (clip.reversed && clip.outPoint !== undefined) return clip.outPoint - offset;
  return clip.inPoint + offset;
}

/**
 * Video clips at `time` that the last rendered frame does not show at `time` yet. `clips` are the
 * visible video clips the caller expects at that moment; a frame drawn for another moment counts
 * as not ready, so a snapshot from before the jump never passes.
 */
export function findMissingFrameLayers(
  snapshot: RenderDispatcherDebugSnapshot,
  clips: readonly FrameReadinessClip[],
  time: number,
  toleranceSeconds = DEFAULT_TOLERANCE_SECONDS,
): MissingFrameLayer[] {
  const inputs = (snapshot.inputLayerDetails ?? []).filter(layer => layer.sourceType === 'video' && layer.opacity > 0);
  const collected = new Map((snapshot.collectedLayerDetails ?? []).map(layer => [layer.id, layer]));
  const held = new Set(snapshot.pausedSeekHold?.clipIds ?? []);
  const missing: MissingFrameLayer[] = [];
  const expectedIds = new Set(clips.map(clip => clip.id));
  for (const input of inputs) {
    const clipId = input.sourceClipId ?? input.id;
    // A layer of a clip that is not at `time`: the frame was drawn for another moment.
    if (!expectedIds.has(clipId)) missing.push({ clipId, reason: 'other-time' });
  }
  // A frame drawn for another moment (the render before the jump) shows nothing of `time` yet.
  const stale = snapshot.timelineTimeSeconds !== undefined && Math.abs(snapshot.timelineTimeSeconds - time) > toleranceSeconds;
  for (const clip of clips) {
    if (time < clip.startTime || time >= clip.startTime + clip.duration) continue;
    const input = inputs.find(layer => (layer.sourceClipId ?? layer.id) === clip.id);
    const drawn = input ? collected.get(input.id) : undefined;
    const expected = !stale && drawn?.targetMediaTime !== undefined ? drawn.targetMediaTime : expectedMediaTime(clip, time);
    if (stale) {
      missing.push({ clipId: clip.id, reason: 'other-time', previewPath: drawn?.previewPath,
        displayedMediaTime: drawn?.displayedMediaTime, targetMediaTime: expected });
      continue;
    }
    if (!drawn) {
      missing.push({ clipId: clip.id, reason: held.has(clip.id) ? 'held-frame' : 'not-drawn', targetMediaTime: expected });
      continue;
    }
    const detail = { clipId: clip.id, previewPath: drawn.previewPath, displayedMediaTime: drawn.displayedMediaTime, targetMediaTime: expected };
    if (drawn.previewPath && HOLD_PATHS.has(drawn.previewPath)) missing.push({ ...detail, reason: 'held-frame' });
    else if (drawn.displayedMediaTime === undefined) missing.push({ ...detail, reason: 'no-time' });
    // Judged on the paused preview's own frame grid: the displayed frame must be the target's frame.
    else if (!isPausedHtmlTargetMediaTimeUsable(drawn.displayedMediaTime, expected)) missing.push({ ...detail, reason: 'other-time' });
  }
  return missing;
}

/**
 * Waits until every visible video layer shows `time`, at most `timeoutMs`. Never throws and never
 * waits on requestAnimationFrame: a hidden tab answers at once with reason 'tab hidden'.
 */
export async function waitForFrameReady(
  time: number,
  clips: readonly FrameReadinessClip[],
  deps: FrameReadinessDeps,
  options: { timeoutMs?: number; pollMs?: number } = {},
): Promise<FrameReadinessResult> {
  const timeoutMs = Math.max(0, options.timeoutMs ?? 3000);
  const pollMs = Math.max(10, options.pollMs ?? 40);
  const start = deps.now();
  let missing: MissingFrameLayer[] = [];
  for (;;) {
    const waitedMs = Math.round(deps.now() - start);
    if (deps.isTabHidden()) {
      return { ready: false, missingLayers: missing, waitedMs, reason: 'tab hidden' };
    }
    const snapshot = deps.getSnapshot();
    if (!snapshot || !snapshot.inputLayerDetails) {
      return { ready: true, missingLayers: [], waitedMs, reason: 'no layer details' };
    }
    missing = findMissingFrameLayers(snapshot, clips, time);
    if (missing.length === 0) {
      const basis = deps.frameBasis?.(clips);
      return { ready: true, missingLayers: [], waitedMs, ...(basis ? { basis } : {}) };
    }
    if (snapshot.pausedSeekHold?.timedOut) return { ready: false, missingLayers: missing, waitedMs, reason: 'decoder timeout' };
    if (waitedMs >= timeoutMs) return { ready: false, missingLayers: missing, waitedMs, reason: 'timeout' };
    deps.requestRender();
    await deps.sleep(Math.min(pollMs, timeoutMs - waitedMs));
  }
}

/** Video clips the preview draws at `time`: on visible video tracks, solo tracks only when one is soloed. */
export function expectedVideoClipsAt(time: number): FrameReadinessClip[] {
  const { clips, tracks } = useTimelineStore.getState();
  const videoTracks = tracks.filter(track => track.type === 'video');
  const soloed = videoTracks.some(track => track.solo);
  const shown = new Set(videoTracks.filter(track => track.visible && (!soloed || track.solo)).map(track => track.id));
  return clips.filter(clip => clip.source?.type === 'video' && shown.has(clip.trackId)
    && time >= clip.startTime && time < clip.startTime + clip.duration);
}

/** waitForFrameReady against the running editor: its render host and its timeline. */
export function waitForPreviewFrameReady(
  time: number,
  options: { timeoutMs?: number; pollMs?: number } = {},
): Promise<FrameReadinessResult> {
  return waitForFrameReady(time, expectedVideoClipsAt(time), {
    getSnapshot: () => renderHostPort.getRenderDispatcherDebugSnapshot(),
    requestRender: () => renderHostPort.requestRender(),
    isTabHidden: () => typeof document !== 'undefined' && document.visibilityState === 'hidden',
    now: () => performance.now(),
    sleep: ms => new Promise(resolve => setTimeout(resolve, ms)),
    frameBasis: clips => {
      const videos = clips.map(clip => (useTimelineStore.getState().clips.find(c => c.id === clip.id)?.source?.videoElement) ?? null);
      return videos.every(video => presentedFrameBasis(video) === 'presented-frame') ? 'presented-frame' : 'element-time';
    },
  }, options).catch(error => ({
    ready: false, missingLayers: [], waitedMs: 0, reason: 'no layer details' as const,
    error: error instanceof Error ? error.message : String(error),
  }));
}
