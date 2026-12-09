// Animation loop with idle detection and frame rate limiting

import { Logger } from '../../services/logger';
import { readEditorContentPublication } from '../../services/project/repository/transaction/editorPublication';
import { isPlaybackGapNearVisualDemand, PLAYBACK_GAP_FAR_FRAME_TIME_MS } from '../../services/render/playbackGapCadence';
import { getLastEditorInputActivity } from '../../services/render/editorInputActivity';
import type { PerformanceStats } from '../stats/PerformanceStats';

const log = Logger.create('RenderLoop');

export interface RenderLoopCallbacks {
  isRecovering: () => boolean;
  isExporting: () => boolean;
  onRender: (reason?: RenderLoopFrameReason) => boolean | void;
}

export interface RenderLoopFrameReason {
  newFrameReady: boolean;
  /** The scene camera moved (requestCameraRender): during playback this frame is not a duplicate. */
  cameraFrame?: boolean;
  /**
   * Someone asked for this frame (requestRender and friends). Unrequested continuous frames
   * may be skipped by the callback when nothing on screen advanced (free run).
   */
  requested?: boolean;
}

export class RenderLoop {
  private performanceStats: PerformanceStats;
  private callbacks: RenderLoopCallbacks;
  private animationId: number | null = null;
  private isRunning = false;

  // Idle mode
  private lastActivityTime = 0;
  private isIdle = false;
  private renderRequested = false;
  // Advances with every request or frame that may change what a composition shows. Scene-camera
  // moves (and replays of skipped frames) do not advance it, so nested composition frames rendered
  // at the current epoch stay valid for them.
  private contentEpoch = 0;
  // Advances only with explicit render requests (requestRender, requestNewFrameRender, a stall
  // wake): something outside the stores may have changed, such as a loaded model, texture or
  // font. Unrequested playback/continuous frames and scene-camera moves leave it alone.
  private requestEpoch = 0;
  private deferredRequestReason: string | null = null;
  private lastRenderedPlayhead = -1;

  // When true, idle detection is completely suppressed (engine always renders).
  // Used after page reload: video GPU surfaces need the render loop running
  // so syncClipVideo warmup (play()/RVFC) can complete. Without this, the
  // engine goes idle after 1s and scrubbing produces black frames.
  // Cleared when setIsPlaying(true) is called (first play warms up videos).
  private idleSuppressed = false;
  private idleSuppressedSince = 0;

  // Frame rate limiting
  private hasActiveVideo = false;
  private isPlaying = false;
  private isScrubbing = false;
  private timelineVisualDemand = true;
  // Wall-clock lead from a gap to the next visual clip, reported by the render callback.
  // NaN until reported: a gap starts at display rate.
  private playbackGapLeadMs = Number.NaN;
  private continuousRender = false;
  private newFrameReady = false; // Fresh program frames bypass the sampling deadline
  // Scene-camera moves bypass it too: navigating during playback would otherwise move the camera
  // only at the composition frame rate (25 steps a second for a 25 fps stage).
  private cameraFrameRequested = false;
  private lastRenderTime = 0;
  private playbackTargetFps = 60;
  // The browser clock samples at least twice per visual frame. A source-rate
  // limiter alone can phase-lock badly against a 60 Hz display (24 fps is the
  // common case): one source frame is sampled twice and the next is skipped.
  // The render callback cheaply rejects duplicate visual frames, so this is a
  // sampling cadence rather than extra GPU work.
  private playbackFrameInterval = 1000 / 60;
  private playbackNextRenderTime = 0;

  // Health monitoring - detect frozen render loop
  private lastSuccessfulRender = 0;
  private lastCadenceRender = 0;
  private watchdogTimer: ReturnType<typeof setInterval> | null = null;
  private renderCount = 0;
  // Hidden tabs pause requestAnimationFrame, so render gaps accumulated there
  // are expected browser behavior. Stall time is measured against this
  // baseline, which advances while the document is hidden.
  private watchdogStallBaseline = 0;
  private watchdogSawHiddenDocument = false;
  // Last animation frame delivered to the loop. A background or occluded window can stop
  // animation frames while the document still reports visible; that is not a render stall.
  private lastRafTick = 0;
  private rafProbePending = false;

  private readonly IDLE_TIMEOUT = 1000; // 1s before idle
  private readonly IDLE_SUPPRESSION_TIMEOUT = 3000; // bounded reload warmup
  // Requested renders (seek, decoded frame, preview capture) still run at display
  // cadence. Between them a paused view only needs an occasional re-present;
  // full-rate re-renders of heavy effects starved editor interaction after every wake.
  private readonly PAUSED_PREVIEW_HOLD_FRAME_TIME = 250;
  private readonly VIDEO_FRAME_TIME = 15; // ~60fps target with tolerance for 16.6ms display ticks
  private readonly SCRUB_FRAME_TIME = 15; // ~60fps during scrubbing with tolerance for 16.6ms display ticks
  private readonly FRAME_TIME_TOLERANCE = 1.5; // lets a 16.6ms RAF satisfy a nominal 60fps cadence
  private readonly MAX_VISUAL_TARGET_FPS = 60;
  private readonly WATCHDOG_INTERVAL = 2000; // Check every 2s
  private readonly WATCHDOG_STALL_THRESHOLD = 3000; // 3s without render = stalled

  private lastFpsReset = 0;

  // When a render last cost more than HEAVY_RENDER_DEFER_MS of main-thread time. Paused renders
  // wait for the paint for HEAVY_RENDER_HOLD_MS after it: a frame the preview backpressure skips
  // (fence still pending) costs nothing and must not switch the deferral off for the next one.
  private lastHeavyRenderAt = Number.NEGATIVE_INFINITY;
  private deferredRender: (() => void) | null = null;
  private deferChannel: MessageChannel | null = null;
  // True from the end of a loop callback until that frame's paint; inLoopCallback while it runs.
  private frameOpen = false;
  private inLoopCallback = false;
  private deferredReason: RenderLoopFrameReason | null = null;
  private deferredYielded = false;
  private lastFrameCallbacksEnd = Number.NEGATIVE_INFINITY;
  private static readonly HEAVY_RENDER_DEFER_MS = 25;
  private static readonly HEAVY_RENDER_HOLD_MS = 1000;

  constructor(
    performanceStats: PerformanceStats,
    callbacks: RenderLoopCallbacks
  ) {
    this.performanceStats = performanceStats;
    this.callbacks = callbacks;
  }

  setRenderCallback(onRender: () => void): void {
    this.callbacks.onRender = onRender;
  }

  getIsRunning(): boolean {
    return this.isRunning;
  }

  start(): void {
    if (this.isRunning) return;
    this.isRunning = true;
    this.lastActivityTime = performance.now();
    this.lastSuccessfulRender = performance.now();
    this.lastCadenceRender = 0;
    this.isIdle = false;
    this.renderCount = 0;
    this.playbackNextRenderTime = 0;
    this.lastRafTick = performance.now();
    log.info('Starting');

    const loop = (timestamp: number) => {
      this.inLoopCallback = true;
      try {
        frame(timestamp);
      } finally {
        this.inLoopCallback = false;
        this.openFrameUntilPaint();
      }
    };

    const frame = (timestamp: number) => {
      if (!this.isRunning) return;
      this.lastRafTick = Math.max(timestamp, this.lastRafTick);
      // A deferred render that has not run yet (no task between two frames, or it yielded to
      // input) becomes a request again: this frame decides and defers it past its own paint.
      if (this.deferredRender) this.returnDeferredRender();

      if (
        this.idleSuppressed
        && timestamp - this.idleSuppressedSince > this.IDLE_SUPPRESSION_TIMEOUT
      ) {
        this.idleSuppressed = false;
        log.info('Idle suppression lifted (warmup timeout)');
      }

      const playbackRenderActive = this.isPlaying && this.timelineVisualDemand;
      const scrubRenderActive = this.isScrubbing && this.timelineVisualDemand;
      // Playback crossing a gap (no visual clip at the playhead) keeps calling the render callback:
      // the composite is black, but the callback sees the playhead enter the next clip, and its
      // video sync warms and positions that clip meanwhile. An idle loop here waited for an unrelated
      // wake and kept the next clip black for up to seconds (owner report 2026-10-29). The cadence
      // follows the lead to that clip (see playbackGapCadence).
      const playbackGapActive = this.isPlaying && !this.timelineVisualDemand;
      const measureCadence = (playbackRenderActive || scrubRenderActive || this.continuousRender)
        && (typeof document === 'undefined' || !document.hidden);
      if (!measureCadence) this.lastCadenceRender = 0;
      const pausedPreviewHoldActive =
        !playbackRenderActive &&
        !scrubRenderActive &&
        !this.continuousRender &&
        this.timelineVisualDemand &&
        this.hasActiveVideo;
      const pausedPreviewHoldDue =
        pausedPreviewHoldActive &&
        (
          this.renderRequested ||
          timestamp - this.lastRenderTime >= this.PAUSED_PREVIEW_HOLD_FRAME_TIME
        );
      if (!playbackRenderActive) {
        this.playbackNextRenderTime = 0;
      }

      if (this.continuousRender || playbackRenderActive || scrubRenderActive || playbackGapActive) {
        this.isIdle = false;
        this.lastActivityTime = timestamp;
      } else if (!this.idleSuppressed) {
        // Idle detection (briefly suppressed after reload to allow video GPU warmup)
        const timeSinceActivity = timestamp - this.lastActivityTime;
        if (!this.isIdle && !this.renderRequested && timeSinceActivity > this.IDLE_TIMEOUT) {
          this.isIdle = true;
          log.debug('Entering idle mode');
        }

        if (this.isIdle && this.renderRequested) {
          this.isIdle = false;
          log.debug('Waking from idle');
        }
      }

      // Text, images and solids have no decoder to settle. A wake needs one
      // frame, not a full second of redundant composites. Periodic UI updates
      // used to keep this grace period alive indefinitely at display cadence.
      if (!playbackRenderActive && !scrubRenderActive && !playbackGapActive && !this.continuousRender
        && !this.idleSuppressed && !this.hasActiveVideo && this.renderCount > 0
        && !this.renderRequested) {
        this.isIdle = true;
        this.animationId = requestAnimationFrame(loop);
        return;
      }

      // A request is consumed only by a frame that reaches the render callback.
      // Frames skipped for recovery, export or a blocked editor publication keep
      // it pending, so the first frame after the gate reopens shows the change.
      const pendingRequest = this.renderRequested;
      this.renderRequested = false;

      // Skip during device recovery
      if (this.callbacks.isRecovering()) {
        this.keepDeferredRequest(pendingRequest, 'recovering');
        this.animationId = requestAnimationFrame(loop);
        return;
      }

      // Skip rendering when idle (but keep RAF loop alive)
      if (this.isIdle) {
        this.animationId = requestAnimationFrame(loop);
        return;
      }

      if (pausedPreviewHoldActive && !pausedPreviewHoldDue) {
        this.animationId = requestAnimationFrame(loop);
        return;
      }

      // Frame rate limiting: during playback always limit to ~60fps even when
      // the current frame comes from the scrubbing cache (isVideo=false).
      // Without this, a 30fps video on a 120Hz display causes hasActiveVideo
      // to oscillate (75% cache-hits → false), disabling the limiter and
      // rendering at 120fps — double the GPU work for zero visual benefit.
      if (this.hasActiveVideo || playbackRenderActive || scrubRenderActive || playbackGapActive || this.continuousRender) {
        const previousRenderTime = this.lastRenderTime;
        const timeSinceLastRender = timestamp - previousRenderTime;
        // A frame held back by the limiter keeps its request: the next allowed
        // tick must still show the change (seek, decoded frame) it asked for.
        const holdForLimiter = () => {
          this.renderRequested ||= pendingRequest;
          this.animationId = requestAnimationFrame(loop);
        };
        if (playbackRenderActive) {
          // Decoder notifications may beat the sampling clock, but must not turn
          // a high-refresh display into unbounded compositing work.
          if (previousRenderTime > 0 && timeSinceLastRender < this.VIDEO_FRAME_TIME) {
            holdForLimiter();
            return;
          }
          if (
            !this.newFrameReady
            && !this.cameraFrameRequested
            && this.playbackNextRenderTime > 0
            && timestamp + this.FRAME_TIME_TOLERANCE < this.playbackNextRenderTime
          ) {
            holdForLimiter();
            return;
          }
        } else if (this.continuousRender) {
          // Non-playback continuous layers stay responsive at the display cadence.
          if (timeSinceLastRender < this.VIDEO_FRAME_TIME) {
            holdForLimiter();
            return;
          }
        } else if (pausedPreviewHoldActive) {
          // Only the unrequested re-present of the held frame waits for the hold
          // interval. A requested one (paused seek, the decoded frame it asked
          // for) used to be consumed here and wait up to 250 ms for that tick.
          const pausedFrameTime = pendingRequest ? this.VIDEO_FRAME_TIME : this.PAUSED_PREVIEW_HOLD_FRAME_TIME;
          if (timeSinceLastRender < pausedFrameTime) {
            holdForLimiter();
            return;
          }
        } else if (playbackGapActive) {
          // The callback only re-checks the playhead and syncs upcoming videos: once per display
          // frame shortly before the next clip or for a requested frame (an edit), a few times per
          // second further ahead (audio-only playback, a long gap at the end).
          const gapFrameTime = pendingRequest || isPlaybackGapNearVisualDemand(this.playbackGapLeadMs)
            ? this.VIDEO_FRAME_TIME
            : PLAYBACK_GAP_FAR_FRAME_TIME_MS;
          if (timeSinceLastRender < gapFrameTime) {
            holdForLimiter();
            return;
          }
        } else if (scrubRenderActive) {
          // Scrubbing: ~30fps baseline to avoid wasted renders while video seeks.
          // BUT: if RVFC signaled a new decoded frame is ready, render immediately
          // to minimize latency between decode completion and display.
          if (!this.newFrameReady && timeSinceLastRender < this.SCRUB_FRAME_TIME) {
            holdForLimiter();
            return;
          }
          this.newFrameReady = false;
        }
        if (playbackRenderActive) {
          if (this.playbackNextRenderTime <= 0) {
            this.playbackNextRenderTime = timestamp + this.playbackFrameInterval;
          } else {
            // An asynchronous decoded frame may arrive before the next sampling
            // deadline. Present it now without pushing that future deadline out.
            while (this.playbackNextRenderTime <= timestamp + this.FRAME_TIME_TOLERANCE) {
              this.playbackNextRenderTime += this.playbackFrameInterval;
            }
          }
        }
        this.lastRenderTime = timestamp;
      }

      // Call render callback (unless exporting). Clear the fresh-frame signal
      // before entering the callback so a provider that publishes while this
      // frame is being assembled schedules one more presentation tick.
      const exporting = this.callbacks.isExporting();
      const publicationBlocked = !exporting && readEditorContentPublication().blocked;
      if (exporting || publicationBlocked) {
        this.keepDeferredRequest(pendingRequest, exporting ? 'exporting' : 'publication-blocked');
      } else {
        if (this.deferredRequestReason) {
          log.debug('Deferred render request delivered', { reason: this.deferredRequestReason });
          this.deferredRequestReason = null;
        }
        // Frames nobody requested (playback, scrubbing, continuous layers, held video re-presents)
        // can show new source frames.
        if (!pendingRequest || playbackRenderActive || scrubRenderActive || playbackGapActive
          || this.continuousRender || this.idleSuppressed) {
          this.contentEpoch++;
        }
        const frameReason: RenderLoopFrameReason = this.cameraFrameRequested
          ? { newFrameReady: this.newFrameReady, cameraFrame: true, requested: pendingRequest }
          : { newFrameReady: this.newFrameReady, requested: pendingRequest };
        this.newFrameReady = false;
        this.cameraFrameRequested = false;
        if (this.shouldDeferRender(playbackRenderActive || scrubRenderActive)) {
          // A heavy paused render would hold this frame's paint (panels, a moved control) for its
          // whole duration, and run before the other frame callbacks that change what it shows
          // (MIDI parameter values). It runs right after this frame's paint instead.
          this.deferRender(() => this.invokeRender(frameReason, timestamp, measureCadence), frameReason);
        } else {
          this.invokeRender(frameReason, timestamp, measureCadence);
        }
      }

      // Reset per-second counters
      if (timestamp - this.lastFpsReset >= 1000) {
        this.performanceStats.resetPerSecondCounters();
        this.lastFpsReset = timestamp;
      }

      this.animationId = requestAnimationFrame(loop);
    };

    this.animationId = requestAnimationFrame(loop);

    // Start watchdog timer to detect stalled render loops
    this.startWatchdog();
  }

  /** Calls the render callback; true when it rendered. Records cost and cadence. */
  private invokeRender(frameReason: RenderLoopFrameReason, timestamp: number, measureCadence: boolean): boolean {
    let rendered = false;
    const started = performance.now();
    try {
      rendered = this.callbacks.onRender(frameReason) !== false;
    } catch (e) {
      log.error('Error in render callback', e);
      // Continue loop despite error to prevent freeze
    }
    if (rendered) {
      const finished = performance.now();
      if (finished - started >= RenderLoop.HEAVY_RENDER_DEFER_MS) this.lastHeavyRenderAt = finished;
      this.lastSuccessfulRender = timestamp;
      this.renderCount++;
      // Record rendered-frame cadence for stats. The RAF loop itself may keep
      // ticking at display rate while playback is intentionally frame-limited.
      if (measureCadence) {
        if (this.lastCadenceRender > 0) {
          this.performanceStats.recordRafGap(timestamp - this.lastCadenceRender, this.isScrubbing);
        }
        this.lastCadenceRender = timestamp;
      }
    }
    return rendered;
  }

  /**
   * Paused renders run after the frame's paint while a render within the last
   * HEAVY_RENDER_HOLD_MS cost more than HEAVY_RENDER_DEFER_MS of main-thread time. Playback and
   * scrubbing keep rendering inside the frame (video sync and A/V timing count on it); cheap
   * renders gain nothing from the extra frame of display latency.
   */
  private shouldDeferRender(timelineMoving: boolean): boolean {
    return !timelineMoving
      && performance.now() - this.lastHeavyRenderAt < RenderLoop.HEAVY_RENDER_HOLD_MS
      && typeof MessageChannel !== 'undefined';
  }

  private getDeferChannel(): MessageChannel {
    if (!this.deferChannel) {
      this.deferChannel = new MessageChannel();
      // A message posted from a frame callback runs after that frame's paint.
      this.deferChannel.port1.onmessage = (event: MessageEvent) => {
        this.frameOpen = false;
        if (event.data === 'render') this.flushDeferredRender();
      };
    }
    return this.deferChannel;
  }

  private deferRender(render: () => void, reason: RenderLoopFrameReason): void {
    // At most one deferred render: a newer frame replaces one that has not run yet.
    this.deferredRender = render;
    this.deferredReason = reason;
    this.getDeferChannel().port2.postMessage('render');
  }

  /** Drops a deferred render that has not run and requests it again (with its reasons). */
  private returnDeferredRender(): void {
    const reason = this.deferredReason;
    this.deferredRender = null;
    this.deferredReason = null;
    this.renderRequested = true;
    if (reason?.newFrameReady) this.newFrameReady = true;
    if (reason?.cameraFrame) this.cameraFrameRequested = true;
  }

  private flushDeferredRender(): void {
    const render = this.deferredRender;
    if (!render || !this.isRunning) return;
    // Input handled after this frame's callbacks (MIDI that arrived during the previous render)
    // has not painted yet: starting the render now would hold that paint for the whole render.
    // Yield once to the next frame; a stream of input cannot postpone renders indefinitely.
    if (!this.deferredYielded && getLastEditorInputActivity() > this.lastFrameCallbacksEnd) {
      this.deferredYielded = true;
      return;
    }
    // The gates may have closed since the frame decided (export started, device lost, editing
    // handed to another tab): the request waits for the frame that reopens them.
    if (this.callbacks.isRecovering() || this.callbacks.isExporting() || readEditorContentPublication().blocked) {
      this.returnDeferredRender();
      return;
    }
    this.deferredYielded = false;
    this.deferredRender = null;
    this.deferredReason = null;
    // The deferred render shows everything requested in its frame, also after the loop callback
    // (MIDI parameter values applied by a later frame callback): those requests are served.
    this.renderRequested = false;
    render();
  }

  /** Marks the time between this loop callback and the frame's paint (other frame callbacks). */
  private openFrameUntilPaint(): void {
    if (typeof MessageChannel === 'undefined') return;
    // Frame callbacks of other modules (MIDI parameter frame, panel flush) run after this one in
    // the same frame; input handled before this point is in this frame's paint.
    this.lastFrameCallbacksEnd = performance.now();
    if (!this.frameOpen) {
      this.frameOpen = true;
      this.getDeferChannel().port2.postMessage('open');
    }
  }

  /**
   * A request from a frame callback that ran after the loop's (the MIDI parameter frame) would
   * wait a whole frame, and for a heavy render a whole render more. While renders are deferred,
   * it joins this frame's post-paint render instead.
   */
  private serveLateRequest(): void {
    if (!this.frameOpen || this.inLoopCallback || this.deferredRender) return;
    const timelineMoving = (this.isPlaying && this.timelineVisualDemand) || (this.isScrubbing && this.timelineVisualDemand);
    if (!this.shouldDeferRender(timelineMoving)) return;
    if (this.callbacks.isRecovering() || this.callbacks.isExporting() || readEditorContentPublication().blocked) return;
    const timestamp = this.lastRafTick;
    const reason: RenderLoopFrameReason = { newFrameReady: false, requested: true };
    this.deferRender(() => this.invokeRender(reason, timestamp, false), reason);
  }

  stop(): void {
    this.isRunning = false;
    if (this.animationId !== null) {
      cancelAnimationFrame(this.animationId);
      this.animationId = null;
    }
    this.stopWatchdog();
  }

  private startWatchdog(): void {
    this.stopWatchdog();
    this.watchdogTimer = setInterval(() => {
      this.checkHealth();
    }, this.WATCHDOG_INTERVAL);
    // Watchdog ticks can be throttled or frozen entirely while the tab is
    // hidden, so visibility transitions also refresh the stall baseline
    // directly — otherwise the first tick after a restore could measure a
    // render gap that is really just paused-RAF time.
    if (typeof document !== 'undefined') {
      document.addEventListener('visibilitychange', this.handleVisibilityChange);
    }
  }

  private stopWatchdog(): void {
    if (this.watchdogTimer !== null) {
      clearInterval(this.watchdogTimer);
      this.watchdogTimer = null;
    }
    if (typeof document !== 'undefined') {
      document.removeEventListener('visibilitychange', this.handleVisibilityChange);
    }
  }

  private readonly handleVisibilityChange = (): void => {
    this.lastCadenceRender = 0;
    this.watchdogStallBaseline = performance.now();
    this.watchdogSawHiddenDocument = document.hidden;
  };

  /**
   * Check render loop health - detect and recover from stalls.
   * When playing, the render loop should be rendering every frame.
   * If it hasn't rendered for WATCHDOG_STALL_THRESHOLD ms, force a wake-up.
   */
  private checkHealth(): void {
    if (!this.isRunning) return;

    const now = performance.now();

    // During recovery, export or a held publication (project switch, editing handed to another
    // tab) frames are skipped on purpose. That time is not a stall either: advance the baseline,
    // or the first check after the hold would report the whole hold as a render stall.
    if (this.callbacks.isRecovering() || this.callbacks.isExporting() || readEditorContentPublication().blocked) {
      this.watchdogStallBaseline = now;
      return;
    }

    // Hidden tab: RAF is paused by the browser, so a growing render gap is
    // not a stall. Warning here would also re-arm renderRequested on every
    // (throttled) tick and spam the log for as long as the tab stays hidden.
    if (typeof document !== 'undefined' && document.hidden) {
      this.watchdogStallBaseline = now;
      this.watchdogSawHiddenDocument = true;
      return;
    }
    if (this.watchdogSawHiddenDocument) {
      // First check after the tab became visible again: give the resumed RAF
      // loop one watchdog interval to produce a frame before stall detection.
      this.watchdogSawHiddenDocument = false;
      this.watchdogStallBaseline = now;
      return;
    }

    if (this.animationId !== null && now - this.lastRafTick > this.WATCHDOG_STALL_THRESHOLD) {
      this.handleSilentAnimationFrames(now);
      return;
    }

    // If nothing is asking the render loop to stay awake, a long gap is the
    // expected idle state. This can happen in background/unfocused tabs before
    // the RAF loop gets a chance to flip `isIdle` itself.
    const hasRenderDemand =
      // Playback needs frames even in a gap (see playbackGapActive in the loop).
      this.isPlaying ||
      (this.isScrubbing && this.timelineVisualDemand) ||
      this.continuousRender ||
      this.renderRequested ||
      this.idleSuppressed ||
      (this.hasActiveVideo && now - this.lastActivityTime <= this.IDLE_TIMEOUT);
    const timeSinceRender = now - Math.max(this.lastSuccessfulRender, this.watchdogStallBaseline);
    if (!hasRenderDemand) {
      // Idle time is not stall time: a request arriving after a long idle period
      // must not be measured against the last render before that period.
      this.watchdogStallBaseline = now;
      if (timeSinceRender > this.WATCHDOG_STALL_THRESHOLD) this.isIdle = true;
      return;
    }

    // Check if we're stalled (no render for too long while we should be rendering)
    if (timeSinceRender > this.WATCHDOG_STALL_THRESHOLD) {
      log.warn(`Render stall detected: ${timeSinceRender.toFixed(0)}ms since last render (idle=${this.isIdle}, playing=${this.isPlaying})`);

      // Force wake from idle
      this.isIdle = false;
      this.renderRequested = true;
      this.contentEpoch++;
      this.requestEpoch++;
      this.lastActivityTime = now;

      // If the RAF loop itself has died (animationId is null but isRunning is true),
      // restart it
      if (this.animationId === null && this.isRunning) {
        log.warn('RAF loop died - restarting');
        this.stop();
        this.start();
      }
    }
  }

  /**
   * No animation frame reached the loop although one is scheduled. Either the browser holds
   * frames for this page (background tab or occluded window that still reports visible: a
   * render gap there is not a stall) or the loop lost its callback. A one-shot probe frame
   * tells them apart: if the probe runs while the loop does not, the loop is restarted.
   */
  private handleSilentAnimationFrames(now: number): void {
    this.watchdogStallBaseline = now;
    if (this.rafProbePending) return;
    this.rafProbePending = true;
    log.debug('No animation frames from the browser; render stall check paused', { sinceLastFrameMs: Math.round(now - this.lastRafTick) });
    requestAnimationFrame(() => {
      this.rafProbePending = false;
      if (!this.isRunning || this.lastRafTick >= now) return;
      log.warn('Render loop stopped receiving animation frames - restarting');
      this.stop();
      this.start();
    });
  }

  private keepDeferredRequest(pendingRequest: boolean, reason: string): void {
    if (!pendingRequest) return;
    if (this.deferredRequestReason !== reason) {
      log.debug('Render request deferred until the frame gate reopens', { reason });
      this.deferredRequestReason = reason;
    }
    this.renderRequested = true;
  }

  requestRender(): void {
    this.contentEpoch++;
    this.requestEpoch++;
    this.wakeForRequest();
  }

  /**
   * A frame that shows nothing new but the scene camera (scene navigation), or replays a frame
   * skipped earlier whose own request already advanced the content epoch. Composition frames
   * rendered at the current epoch may be reused.
   */
  requestCameraRender(): void {
    this.cameraFrameRequested = true;
    this.wakeForRequest();
  }

  /** Changes whenever a frame may show new composition content; see requestCameraRender. */
  getContentEpoch(): number {
    return this.contentEpoch;
  }

  /** Changes with every explicit render request; see requestEpoch. */
  getRequestEpoch(): number {
    return this.requestEpoch;
  }

  private wakeForRequest(): void {
    this.lastActivityTime = performance.now();
    this.renderRequested = true;
    if (this.isIdle) {
      this.isIdle = false;
    }
    this.serveLateRequest();
  }

  /**
   * Renders one frame right away, outside requestAnimationFrame. Captures use it in a hidden tab,
   * where the browser pauses animation frames. False when the loop is stopped or nothing was drawn.
   */
  renderNow(): boolean {
    if (!this.isRunning) return false;
    this.contentEpoch++;
    this.requestEpoch++;
    return this.invokeRender({ newFrameReady: true, requested: true }, performance.now(), false);
  }

  // Called by RVFC when a new decoded video frame is ready.
  // Bypasses the scrub rate limiter so the fresh frame is displayed immediately.
  requestNewFrameRender(): void {
    this.newFrameReady = true;
    this.requestRender();
  }

  getIsIdle(): boolean {
    return this.isIdle;
  }

  getLastSuccessfulRenderTime(): number {
    return this.lastSuccessfulRender;
  }

  getRenderCount(): number {
    return this.renderCount;
  }

  updatePlayheadTracking(playhead: number): boolean {
    const changed = Math.abs(playhead - this.lastRenderedPlayhead) > 0.0001;
    if (changed) {
      this.lastRenderedPlayhead = playhead;
      this.requestRender();
    }
    return changed;
  }

  setHasActiveVideo(hasVideo: boolean): void {
    this.hasActiveVideo = hasVideo;
  }

  setTimelineVisualDemand(hasDemand: boolean): void {
    if (this.timelineVisualDemand === hasDemand) return;

    this.timelineVisualDemand = hasDemand;
    // A new gap runs at display rate until the callback reports its lead.
    if (!hasDemand) this.playbackGapLeadMs = Number.NaN;
    if (hasDemand && (this.isPlaying || this.isScrubbing)) {
      this.lastRenderTime = 0;
      this.requestRender();
    }
  }

  /**
   * Suppress idle detection — engine renders every frame until unsuppressed.
   * Used after page reload before the first play to keep video GPU surfaces warm.
   */
  suppressIdle(): void {
    this.idleSuppressed = true;
    this.idleSuppressedSince = performance.now();
    this.isIdle = false;
    log.info('Idle suppressed (waiting for first play)');
  }

  getIsPlaying(): boolean {
    return this.isPlaying;
  }

  /**
   * Wall-clock milliseconds until playback through a gap reaches the next visual clip (Infinity
   * when none lies ahead). Only the render callback knows the timeline; it reports this per gap frame.
   */
  setPlaybackGapLeadMs(leadMs: number): void {
    this.playbackGapLeadMs = leadMs;
  }

  setIsPlaying(playing: boolean): void {
    if (this.isPlaying !== playing) {
      this.lastCadenceRender = 0;
      this.playbackGapLeadMs = Number.NaN;
    }
    this.isPlaying = playing;
    this.playbackNextRenderTime = 0;
    if (playing && this.idleSuppressed) {
      // First play — video GPU surfaces are now warm, enable idle detection
      this.idleSuppressed = false;
      log.info('Idle suppression lifted (first play)');
    }
    if (playing && this.timelineVisualDemand) {
      // Resume should wake idle immediately and bypass the previous frame limiter window.
      this.lastRenderTime = 0;
      this.requestRender();
    }
  }

  setContinuousRender(enabled: boolean): void {
    if (this.continuousRender === enabled) return;

    this.continuousRender = enabled;
    if (enabled) {
      this.lastRenderTime = 0;
      this.requestRender();
    }
  }

  getContinuousRender(): boolean {
    return this.continuousRender;
  }

  getTimelineVisualDemand(): boolean {
    return this.timelineVisualDemand;
  }

  setVisualTargetFps(targetFps: number): void {
    const nextTargetFps = Number.isFinite(targetFps) && targetFps > 0
      ? Math.max(1, Math.min(this.MAX_VISUAL_TARGET_FPS, Math.round(targetFps)))
      : this.MAX_VISUAL_TARGET_FPS;
    if (nextTargetFps === this.playbackTargetFps) {
      return;
    }

    this.playbackTargetFps = nextTargetFps;
    this.performanceStats.setTargetFps(nextTargetFps);
    const samplingFps = Math.min(this.MAX_VISUAL_TARGET_FPS, nextTargetFps * 2);
    this.playbackFrameInterval = 1000 / samplingFps;
    this.playbackNextRenderTime = 0;
    if (this.isPlaying && this.timelineVisualDemand) {
      this.lastRenderTime = 0;
      this.requestRender();
    }
  }

  getIsScrubbing(): boolean {
    return this.isScrubbing;
  }

  setIsScrubbing(scrubbing: boolean): void {
    const wasScrubbing = this.isScrubbing;
    this.isScrubbing = scrubbing;
    if (scrubbing) {
      // Reset render time so first scrub frame renders immediately
      this.lastRenderTime = 0;
      if (this.timelineVisualDemand) {
        this.requestRender();
      }
    }
    // Scrub stopped: ensure at least one more render cycle runs
    // so the settle-seek in VideoSyncManager can fire and the
    // correct frame is displayed after the seek completes.
    if (wasScrubbing && !scrubbing) {
      this.requestRender();
    }
  }
}
