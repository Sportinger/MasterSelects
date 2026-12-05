// Free-run clocks for the preview. A free-running composition clip or track group
// keeps its own wall clock: it loops over a range of its own time, independent of
// the playhead, and keeps running while the timeline is paused. Each clock starts
// when its element enters the preview and is dropped as soon as a frame is built
// without it, so it restarts from the loop start the next time it appears.
//
// Export never reads these clocks; it evaluates timeline time (deterministic).

export interface FreeRunLoop {
  /** Loop start in the element's own time (composition seconds or timeline seconds). */
  start: number;
  /** Loop end, exclusive. */
  end: number;
  /** Frame grid the clock steps on (composition frame rate). */
  frameRate: number;
}

export interface FreeRunSample {
  /** Time on the element's frame grid, inside [start, end). */
  time: number;
  /** Frames since the clock started. Changes exactly when the element may show a new picture. */
  frame: number;
}

interface FreeRunClockEntry {
  anchorMs: number;
  loop: FreeRunLoop;
  seenInBuild: number;
}

const DEFAULT_FREE_RUN_FPS = 30;
/** The preview never presents more than 60 frames per second (RenderLoop). */
const MAX_FREE_RUN_FPS = 60;

export function normalizeFreeRunFrameRate(frameRate: number | undefined): number {
  return typeof frameRate === 'number' && Number.isFinite(frameRate) && frameRate > 0
    ? Math.min(MAX_FREE_RUN_FPS, frameRate)
    : DEFAULT_FREE_RUN_FPS;
}

/** Position of a looping clock `elapsedMs` after it started. Pure; frame-quantized. */
export function sampleFreeRunLoop(loop: FreeRunLoop, elapsedMs: number): FreeRunSample {
  const fps = normalizeFreeRunFrameRate(loop.frameRate);
  const frame = Math.max(0, Math.floor((Math.max(0, elapsedMs) * fps) / 1000 + 1e-6));
  const length = loop.end - loop.start;
  if (!Number.isFinite(loop.start)) return { time: 0, frame };
  if (!Number.isFinite(length) || length <= 0) return { time: loop.start, frame };
  // Every frame whose start lies before `end` belongs to the loop.
  const loopFrames = Math.max(1, Math.ceil(length * fps - 1e-6));
  return { time: loop.start + (frame % loopFrames) / fps, frame };
}

export class FreeRunClock {
  private readonly entries = new Map<string, FreeRunClockEntry>();
  private build = 0;

  /**
   * Current time of the clock `key`. Starts the clock at `nowMs` if it is not running.
   * Repeated calls with the same `nowMs` return the same sample, so video sync and
   * layer building of one frame agree.
   */
  sample(key: string, loop: FreeRunLoop, nowMs: number): FreeRunSample {
    let entry = this.entries.get(key);
    if (!entry) {
      entry = { anchorMs: nowMs, loop, seenInBuild: this.build };
      this.entries.set(key, entry);
    }
    entry.loop = loop;
    entry.seenInBuild = this.build;
    return sampleFreeRunLoop(loop, nowMs - entry.anchorMs);
  }

  /** A full preview layer build starts: clocks it does not sample are dropped at its end. */
  beginBuild(): void {
    this.build++;
  }

  endBuild(): void {
    for (const [key, entry] of this.entries) {
      if (entry.seenInBuild !== this.build) this.entries.delete(key);
    }
  }

  /** True while the last built frame contains a free-running element. */
  hasActive(): boolean {
    return this.entries.size > 0;
  }

  /**
   * Frame positions of all running clocks at `nowMs`. Two calls return the same string
   * exactly when no free-running element would show a new frame in between.
   */
  frameSignature(nowMs: number): string {
    if (this.entries.size === 0) return '';
    let signature = '';
    for (const [key, entry] of this.entries) {
      signature += `${key}:${sampleFreeRunLoop(entry.loop, nowMs - entry.anchorMs).frame}|`;
    }
    return signature;
  }

  reset(): void {
    this.entries.clear();
  }
}

export const freeRunClock = new FreeRunClock();
