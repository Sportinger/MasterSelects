import { Logger } from '../../services/logger';
import { getVideoSourceFrameRate, nominalPresentedFrameTime } from '../../services/videoSourceFrameRate';

const log = Logger.create('PresentedVideoFrames');

/**
 * Which frame a paused preview video element has really presented, from requestVideoFrameCallback.
 *
 * After a paused seek, `currentTime` already names the target and `seeking` can turn false before
 * the decoder has delivered that frame (4K H.264: seconds). A copy taken then holds the previous
 * picture, or black on Windows, and was cached as the target frame; frame tools then reported it
 * as ready. A copy of a paused element is only labelled with a time once a presented frame proves it.
 *
 * Only preview elements are tracked (registered by the preview collectors and media loaders).
 * Export elements, playing elements and browsers without requestVideoFrameCallback keep the
 * previous behaviour: `unknown`.
 */
export type PresentedFrameProof = 'proven' | 'contradicted' | 'unknown';

interface Tracked {
  /** PTS of the last presented frame, or null before the first report. */
  mediaTime: number | null;
  /** performance.now() of the last 'seeked' event. */
  seekedAt: number;
  /** Set once presentation reports stayed away after a seek: the element is treated as unknown. */
  unreliable: boolean;
}

/** After 'seeked', how long a missing presentation report is waited for before the proof is dropped. */
export const PRESENTED_FRAME_REPORT_TIMEOUT_MS = 3000;
/** Without a known frame rate, a presented frame stands for times this close to its PTS. */
const UNKNOWN_RATE_TOLERANCE_SECONDS = 0.1;

const tracked = new WeakMap<HTMLVideoElement, Tracked>();
let suspended = false;

/** Export seeks the same elements frame by frame and keeps its own capture rules: no proof while it runs. */
export function suspendPresentedFrameProof(exporting: boolean): void {
  suspended = exporting;
}

type FrameCallbackVideo = HTMLVideoElement & {
  requestVideoFrameCallback: (callback: (now: number, metadata: { mediaTime: number }) => void) => number;
};

function supportsFrameCallbacks(video: HTMLVideoElement): video is FrameCallbackVideo {
  return typeof (video as Partial<FrameCallbackVideo>).requestVideoFrameCallback === 'function';
}

/** Start following a preview element's presented frames. Idempotent and cheap. */
export function trackPresentedFrames(video: HTMLVideoElement | null | undefined): void {
  if (!video || tracked.has(video) || !supportsFrameCallbacks(video)) return;
  // An element already standing when the preview first sees it shows its currentTime frame (its last
  // report came before tracking started); without this, the first jump after loading had no proof.
  const standing = video.paused && !video.seeking && video.readyState >= 2 && Number.isFinite(video.currentTime);
  const state: Tracked = { mediaTime: standing ? video.currentTime : null, seekedAt: 0, unreliable: false };
  tracked.set(video, state);
  const onFrame = (_now: number, metadata: { mediaTime: number }) => {
    if (Number.isFinite(metadata?.mediaTime)) state.mediaTime = metadata.mediaTime;
    video.requestVideoFrameCallback(onFrame);
  };
  video.requestVideoFrameCallback(onFrame);
  video.addEventListener('seeked', () => { state.seekedAt = performance.now(); });
}

/** Whether a presented frame of the given PTS shows the picture for `time` on the source's frame grid. */
export function presentedFrameCovers(video: object, mediaTime: number, time: number): boolean {
  const fps = getVideoSourceFrameRate(video);
  if (!fps) return Math.abs(time - mediaTime) <= UNKNOWN_RATE_TOLERANCE_SECONDS;
  const frame = Math.floor(nominalPresentedFrameTime(video, mediaTime) * fps + 1e-6);
  return Math.floor(time * fps + 1e-6) === frame;
}

/**
 * `proven`: the element's last presented frame is the frame for `time`.
 * `contradicted`: a paused tracked element presented another frame (it has not delivered `time` yet).
 * `unknown`: not tracked, playing, no report yet, or reports stayed away after a seek.
 */
export function presentedFrameProof(video: HTMLVideoElement, time: number): PresentedFrameProof {
  const state = tracked.get(video);
  if (suspended || !state || state.unreliable || state.mediaTime === null || !video.paused || !Number.isFinite(time)) return 'unknown';
  if (presentedFrameCovers(video, state.mediaTime, time)) return 'proven';
  if (!video.seeking && video.readyState >= 2 && state.seekedAt > 0
    && performance.now() - state.seekedAt > PRESENTED_FRAME_REPORT_TIMEOUT_MS
    && presentedFrameCovers(video, state.mediaTime, video.currentTime) === false) {
    state.unreliable = true;
    log.warn('A paused video reported no presented frame after its seek; its frames are no longer proven', {
      currentTime: video.currentTime, lastPresented: state.mediaTime, src: (video.currentSrc || video.src).slice(-40),
    });
    return 'unknown';
  }
  return 'contradicted';
}

/** A copy of a paused preview element may be labelled `time` unless its presented frame says otherwise. */
export function mayLabelPausedCopy(video: HTMLVideoElement, time: number): boolean {
  if (presentedFrameProof(video, time) === 'contradicted') {
    log.debug('Not caching a copy the decoder has not presented yet', { time, currentTime: video.currentTime });
    return false;
  }
  // The copy shows the element's current picture: it must also be the frame for currentTime.
  return Math.abs(time - video.currentTime) < 1e-6 || presentedFrameProof(video, video.currentTime) !== 'contradicted';
}

/** Whether frame readiness for this element rests on a presented frame or only on its currentTime. */
export function presentedFrameBasis(video: HTMLVideoElement | null | undefined): 'presented-frame' | 'element-time' {
  const state = video ? tracked.get(video) : undefined;
  return state && !state.unreliable && state.mediaTime !== null ? 'presented-frame' : 'element-time';
}
