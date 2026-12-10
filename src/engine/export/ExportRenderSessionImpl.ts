import { getGpuStartupProbe } from '../../services/diagnostics/gpuStartupProbe';
import { describeMissingWebGpu } from '../../utils/missingWebGpu';
import { stackExportAlpha } from './stackExportAlpha';
import { opaqueExportPixels } from './opaqueExportPixels';
import type {
  ExportFrameCapture,
  ExportRenderFrameInput,
  ExportRenderSession,
} from '../render/contracts/exportRenderSession';
import { syncExportMaskTextures } from './ExportMaskTextures';
import type { Layer } from '../core/types';
import {
  exportRenderHostPort,
  type ExportRenderHostPort,
} from './exportRenderHostPort';
import { recordExportSeekOutcome, seekVideo } from './VideoSeeker';
import type { RenderSurfaceFrameContext } from '../../services/render/renderHostTypes';
import { waitForLiveInputExportTime } from './liveInputExport';
import { collectTemporalPreparations, awaitTemporalPreparations } from '../../effects/time/temporalResourcePreparation';
import { setNativeSceneExportFrame } from '../native3d/sceneRenderer/sceneRenderOptionsResolver';
import { getNativeSceneExportProgress } from '../native3d/sceneRenderer/sceneExportProgress';

/** Pause between the sample batches of a path traced export frame (system responsiveness). */
const EXPORT_SAMPLE_GAP_MS = 4;

const MAX_EXPORT_VIDEO_SOURCE_NESTING_DEPTH = 8;
// Two real-media nesting levels can need several compositor turns after every
// precise seek. Three animation frames (~48 ms) made readiness timing depend on
// GPU/decoder load; allow up to roughly one second before failing the frame.
const EXPORT_NESTED_DEFER_RETRY_LIMIT = 60;
const EXPORT_NESTED_DEFER_RETRY_DELAY_MS = 16;
let nextExportFrameHistoryOwnerRevision = 1;

export interface ExportRenderSessionOptions {
  readonly runId: string;
  /** Frozen when the export run is created; never read again from live UI state. */
  readonly compositionId: string;
  readonly width: number;
  readonly height: number;
  readonly stackedAlpha: boolean;
  /** Opaque video output must match the canvas output shader, including on readback fallback. */
  readonly readbackAlpha?: 'preserve' | 'opaque';
  readonly preferZeroCopy: boolean;
  readonly host?: ExportRenderHostPort;
  readonly frameDecorator?: ExportRenderFrameDecorator;
}

export interface ExportRenderSessionFrameMetrics {
  readonly maskSyncMs: number;
  readonly ensureLayersMs: number;
  readonly renderMs: number;
  readonly captureMs: number;
}

export type ExportRenderSessionFrameCapture = ExportFrameCapture & {
  readonly metrics: ExportRenderSessionFrameMetrics;
};

export type ExportRenderFrameDecorator = (
  capture: ExportRenderSessionFrameCapture,
  input: ExportRenderFrameInput,
) => ExportRenderSessionFrameCapture | Promise<ExportRenderSessionFrameCapture>;

export class ExportFrameCaptureUnavailableError extends Error {
  readonly captureKind: ExportFrameCapture['kind'];

  constructor(captureKind: ExportFrameCapture['kind']) {
    super(`Export ${captureKind} capture was unavailable`);
    this.name = 'ExportFrameCaptureUnavailableError';
    this.captureKind = captureKind;
  }
}

function createInvalidExportHostError(
  telemetry: ReturnType<ExportRenderHostPort['getTelemetry']>,
  phase: string,
): Error {
  const hostDescription = `${telemetry.mode}/${telemetry.presentationStrategy}`;
  return new Error(
    `Export render host is unavailable during ${phase} (${hostDescription}). Try keeping the browser tab in focus.`,
  );
}

function finiteTime(value: unknown): number | null {
  return typeof value === 'number' && Number.isFinite(value) ? value : null;
}

function collectExportLayerVideoSources(
  layers: Layer[],
  result: Map<HTMLVideoElement, number | null>,
  depth = 0,
): void {
  if (depth >= MAX_EXPORT_VIDEO_SOURCE_NESTING_DEPTH) return;

  for (const layer of layers) {
    if (!layer || layer.visible === false || layer.opacity === 0) continue;

    const source = layer.source;
    if (!source) continue;

    if (source.videoElement && !source.videoFrame) {
      result.set(
        source.videoElement,
        finiteTime(source.mediaTime) ?? finiteTime(source.targetMediaTime),
      );
    }

    const nestedLayers = source.nestedComposition?.layers;
    if (nestedLayers?.length) {
      collectExportLayerVideoSources(nestedLayers, result, depth + 1);
    }
  }
}

function hasLiveInputExportLayer(layers: Layer[], depth = 0): boolean {
  if (depth >= MAX_EXPORT_VIDEO_SOURCE_NESTING_DEPTH) return false;
  return layers.some((layer) => {
    if (!layer || layer.visible === false || layer.opacity === 0) return false;
    if (layer.source?.isLiveInput) return true;
    const nestedLayers = layer.source?.nestedComposition?.layers;
    return nestedLayers?.length
      ? hasLiveInputExportLayer(nestedLayers, depth + 1)
      : false;
  });
}

function waitForVideoReady(video: HTMLVideoElement): Promise<void> {
  if (video.readyState >= 2 && !video.seeking) return Promise.resolve();

  return new Promise((resolve) => {
    const timeoutId = setTimeout(finish, 800);

    function cleanup(): void {
      clearTimeout(timeoutId);
      video.removeEventListener('loadeddata', onReady);
      video.removeEventListener('canplay', onReady);
      video.removeEventListener('canplaythrough', onReady);
      video.removeEventListener('seeked', onReady);
      video.removeEventListener('error', finish);
    }

    function finish(): void {
      cleanup();
      resolve();
    }

    function onReady(): void {
      if (video.readyState >= 2 && !video.seeking) finish();
    }

    video.addEventListener('loadeddata', onReady);
    video.addEventListener('canplay', onReady);
    video.addEventListener('canplaythrough', onReady);
    video.addEventListener('seeked', onReady);
    video.addEventListener('error', finish);
  });
}

function isNestedCompositionDeferredError(error: unknown): boolean {
  return error instanceof Error && error.message.includes('nested composition was not ready');
}

function waitForNestedCompositionRetry(signal: AbortSignal): Promise<void> {
  if (signal.aborted) return Promise.reject(signal.reason);
  return new Promise((resolve, reject) => {
    const timeoutId = setTimeout(finish, EXPORT_NESTED_DEFER_RETRY_DELAY_MS);

    function cleanup(): void {
      clearTimeout(timeoutId);
      signal.removeEventListener('abort', onAbort);
    }

    function finish(): void {
      cleanup();
      resolve();
    }

    function onAbort(): void {
      cleanup();
      reject(signal.reason);
    }

    signal.addEventListener('abort', onAbort, { once: true });
  });
}

async function waitForExportLayerVideoSources(
  layers: Layer[],
  signal: AbortSignal,
  exportTime: number,
): Promise<void> {
  const sources = new Map<HTMLVideoElement, number | null>();
  collectExportLayerVideoSources(layers, sources);
  if (sources.size === 0) return;

  await Promise.all([...sources.entries()].map(async ([video, targetTime]) => {
    if (signal.aborted) throw new Error('Export cancelled');
    if (targetTime !== null) {
      recordExportSeekOutcome(await seekVideo(video, targetTime), null, exportTime);
      return;
    }
    await waitForVideoReady(video);
  }));
}

export class ExportRenderSessionImpl implements ExportRenderSession {
  readonly runId: string;
  readonly signal: AbortSignal;

  private readonly abortController = new AbortController();
  private readonly width: number;
  private readonly height: number;
  private readonly compositionId: string;
  private readonly stackedAlpha: boolean;
  private readonly readbackAlpha: 'preserve' | 'opaque';
  private readonly preferZeroCopy: boolean;
  private readonly host: ExportRenderHostPort;
  private readonly frameDecorator?: ExportRenderFrameDecorator;
  private originalDimensions: { width: number; height: number } | null = null;
  private disposed = false;
  private useZeroCopy = false;
  private liveInputTimelineAnchor: number | null = null;
  private liveInputWallClockAnchor: number | null = null;
  private readonly frameHistoryOwnerRevision = nextExportFrameHistoryOwnerRevision++;
  private frameHistoryEventRevision = 0;
  private exportStartPending = true;

  constructor(options: ExportRenderSessionOptions) {
    this.runId = options.runId;
    this.compositionId = options.compositionId;
    this.width = options.width;
    this.height = options.height;
    this.stackedAlpha = options.stackedAlpha;
    this.readbackAlpha = options.readbackAlpha ?? 'preserve';
    this.preferZeroCopy = options.preferZeroCopy;
    this.host = options.host ?? exportRenderHostPort;
    this.frameDecorator = options.frameDecorator;
    this.signal = this.abortController.signal;
  }

  get usesZeroCopy(): boolean {
    return this.useZeroCopy;
  }

  async begin(): Promise<void> {
    const ready = await this.host.ensureReady();
    if (!ready) {
      const reason = getGpuStartupProbe()?.failure;
      if (!reason) throw new Error('The export renderer could not start. Reload the editor and export again.');
      // No WebGPU interface at all: drivers and settings do not help, only another browser or a newer system.
      if (reason === 'unsupported') throw new Error(describeMissingWebGpu());
      throw new Error(`The export needs WebGPU, but this browser gave the editor no working GPU (${reason}). Turn on hardware acceleration in the browser settings, update the graphics driver, or use another browser or device.`);
    }

    this.originalDimensions = this.host.getOutputDimensions();
    this.host.setResolution(this.width, this.height);
    this.host.setExporting(true);

    // Initialize export canvas for zero-copy VideoFrame creation
    this.useZeroCopy = this.preferZeroCopy
      ? this.host.initExportCanvas(this.width, this.height, this.stackedAlpha)
      : false;
  }

  async renderFrame(input: ExportRenderFrameInput): Promise<ExportRenderSessionFrameCapture> {
    const layers = input.layers as Layer[];

    if (hasLiveInputExportLayer(layers)) {
      this.liveInputTimelineAnchor ??= input.time;
      this.liveInputWallClockAnchor ??= performance.now();
      await waitForLiveInputExportTime({
        startedAtMs: this.liveInputWallClockAnchor,
        elapsedSeconds: input.time - this.liveInputTimelineAnchor,
        isCancelled: () => this.signal.aborted,
      });
    } else {
      this.liveInputTimelineAnchor = null;
      this.liveInputWallClockAnchor = null;
    }

    await this.ensureHostAvailable('frame render');

    const outputDimensions = this.host.getOutputDimensions();
    if (outputDimensions.width !== this.width || outputDimensions.height !== this.height) {
      this.host.setResolution(this.width, this.height);
    }

    this.host.setRenderTimeOverride(input.time);
    const ensureLayersStart = performance.now();
    await this.host.ensureExportLayersReady(layers);
    await waitForExportLayerVideoSources(layers, this.signal, input.time);
    const ensureLayersMs = performance.now() - ensureLayersStart;

    const maskSyncStart = performance.now();
    syncExportMaskTextures(layers, this.width, this.height, input.time, this.host);
    const maskSyncMs = performance.now() - maskSyncStart;

    // Path traced scenes of this frame accumulate under its export context (see accumulateSceneSamples).
    if (input.renderQuality) {
      setNativeSceneExportFrame({ frameIndex: input.frameIndex ?? 0, quality: input.renderQuality, frameDuration: input.frameStepSeconds ?? 1 / 30 });
    }
    let renderMs = 0;
    const frameHistoryEventRevision = ++this.frameHistoryEventRevision;
    let lastFrameContext: RenderSurfaceFrameContext | null = null;
    const isExportStart = this.exportStartPending;
    let temporalPreparationAttempts = 0;
    for (let attempt = 0; ; attempt += 1) {
      const renderStart = performance.now();
      try {
        const frameContext: RenderSurfaceFrameContext = {
          compositionId: this.compositionId,
          timelineTimeSeconds: input.time,
          frameHistory: {
            eventRevision: frameHistoryEventRevision,
            ownerRevision: this.frameHistoryOwnerRevision,
            ...(isExportStart ? { discontinuity: 'export-start' as const } : {}),
          },
        };
        lastFrameContext = frameContext;
        const finishPreparations = collectTemporalPreparations(input.frameStepSeconds, input.framesRemaining);
        let pending: Promise<unknown>[];
        try { this.host.render(layers, frameContext); }
        finally { pending = finishPreparations(); }
        if (pending.length) {
          if (++temporalPreparationAttempts > 8) throw new Error('Temporal effect resources did not settle for the export frame.');
          await awaitTemporalPreparations(pending, this.signal);
          renderMs += performance.now() - renderStart;
          continue;
        }
        this.exportStartPending = false;
        renderMs += performance.now() - renderStart;
        break;
      } catch (error) {
        renderMs += performance.now() - renderStart;
        if (!isNestedCompositionDeferredError(error) || attempt >= EXPORT_NESTED_DEFER_RETRY_LIMIT) {
          throw error;
        }
        await waitForNestedCompositionRetry(this.signal);
        await this.host.ensureExportLayersReady(layers);
        await waitForExportLayerVideoSources(layers, this.signal, input.time);
      }
    }

    if (input.renderQuality && lastFrameContext) renderMs += await this.accumulateSceneSamples(input, layers, lastFrameContext);

    if (this.useZeroCopy) {
      // Zero-copy path: create VideoFrame directly from OffscreenCanvas
      // The canvas snapshot is taken before yielding; WebCodecs owns GPU synchronization.
      const captureStart = performance.now();
      const videoFrame = await this.host.createVideoFrameFromExport(
        input.timestampMicros ?? 0,
        input.durationMicros ?? 0,
      );
      const captureMs = performance.now() - captureStart;
      if (!videoFrame) {
        if (!this.host.isDeviceValid()) {
          throw createInvalidExportHostError(this.host.getTelemetry(), 'zero-copy capture');
        }
        const readbackCapture = await this.capturePixels(input, {
          maskSyncMs,
          ensureLayersMs,
          renderMs,
        });
        if (readbackCapture) {
          return readbackCapture;
        }
        throw new ExportFrameCaptureUnavailableError('video-frame');
      }

      const capture: ExportRenderSessionFrameCapture = {
        kind: 'video-frame',
        frame: videoFrame,
        width: videoFrame.displayWidth || videoFrame.codedWidth,
        height: videoFrame.displayHeight || videoFrame.codedHeight,
        timestampMicros: input.timestampMicros,
        durationMicros: input.durationMicros,
        metrics: { maskSyncMs, ensureLayersMs, renderMs, captureMs },
      };
      return this.decorateFrame(capture, input);
    }

    const readbackCapture = await this.capturePixels(input, {
      maskSyncMs,
      ensureLayersMs,
      renderMs,
    });
    if (!readbackCapture) {
      throw new ExportFrameCaptureUnavailableError('rgba-pixels');
    }
    return this.decorateFrame(readbackCapture, input);
  }

  private decorateFrame(
    capture: ExportRenderSessionFrameCapture,
    input: ExportRenderFrameInput,
  ): ExportRenderSessionFrameCapture | Promise<ExportRenderSessionFrameCapture> {
    return this.frameDecorator ? this.frameDecorator(capture, input) : capture;
  }

  private async capturePixels(
    input: ExportRenderFrameInput,
    metrics: Omit<ExportRenderSessionFrameMetrics, 'captureMs'>
  ): Promise<ExportRenderSessionFrameCapture | null> {
    // Fallback: read pixels from GPU (slower)
    const captureStart = performance.now();
    let pixels = await this.host.readPixels();
    const captureMs = performance.now() - captureStart;
    if (!pixels) {
      if (!this.host.isDeviceValid()) {
        throw createInvalidExportHostError(this.host.getTelemetry(), 'readback capture');
      }
      return null;
    }
    const captureHeight = this.stackedAlpha ? this.height * 2 : this.height;
    // Main-host readback returns the compositor's ordinary RGBA texture. A
    // worker may already return the doubled output; only pack the former.
    if (this.stackedAlpha && pixels.byteLength === this.width * this.height * 4) {
      pixels = stackExportAlpha(pixels);
    }
    const expectedByteLength = this.width * captureHeight * 4;
    if (pixels.byteLength !== expectedByteLength) {
      throw new Error(
        `Export readback returned ${pixels.byteLength} RGBA bytes; expected ` +
        `${expectedByteLength} for ${this.width}x${captureHeight}.`
      );
    }

    // WebCodecs' ordinary video output is opaque, just like output.wgsl.
    // Do this before both preview publication and encoding,
    // while retaining the original alpha plane for stacked/native-alpha output.
    if (!this.stackedAlpha && this.readbackAlpha === 'opaque') {
      pixels = opaqueExportPixels(pixels);
    }

    return {
      kind: 'rgba-pixels',
      pixels,
      width: this.width,
      height: captureHeight,
      timestampMicros: input.timestampMicros,
      durationMicros: input.durationMicros,
      metrics: { ...metrics, captureMs },
    };
  }

  private async ensureHostAvailable(phase: string): Promise<void> {
    if (this.host.isDeviceValid()) return;

    const recovered = await this.host.ensureReady();
    if (recovered && this.host.isDeviceValid()) return;

    throw createInvalidExportHostError(this.host.getTelemetry(), phase);
  }

  /**
   * Renders the frame again until its path traced scenes report it complete (samples, time limit or
   * convergence, and denoise). Each render waits for the GPU to finish the previous one; OIDN runs
   * asynchronously in between. Returns the time spent.
   */
  private async accumulateSceneSamples(input: ExportRenderFrameInput, layers: Layer[], frameContext: RenderSurfaceFrameContext): Promise<number> {
    const started = performance.now();
    const frameIndex = input.frameIndex ?? 0;
    let offset = 0;
    let current = layers;
    for (let progress = getNativeSceneExportProgress(frameIndex); progress && !progress.complete; progress = getNativeSceneExportProgress(frameIndex)) {
      if (this.signal.aborted) throw new DOMException('Export cancelled', 'AbortError');
      input.onSampling?.({ stage: progress.denoising ? 'denoising' : 'sampling', samples: progress.samples, targetSamples: progress.targetSamples, denoiseEnabled: progress.denoiseEnabled ?? progress.denoising });
      await progress.gpuDone;
      // Motion blur: the next shutter slice shows the scene a little later in the frame.
      if (progress.timeOffset !== offset && input.layersAtTime) {
        offset = progress.timeOffset;
        current = (await input.layersAtTime(input.time + offset)) as Layer[];
        this.host.setRenderTimeOverride(input.time + offset);
        await this.host.ensureExportLayersReady(current);
        await waitForExportLayerVideoSources(current, this.signal, input.time + offset);
      }
      // Let OIDN tiles and other queued tasks run, and leave the GPU a short gap so the rest of the
      // system (desktop compositor, other apps) stays responsive during a long path traced export.
      await new Promise(resolve => setTimeout(resolve, EXPORT_SAMPLE_GAP_MS));
      // Shutter slices can request fresh geometry just like the first sample.
      for (let attempt = 0; ; attempt++) {
        const finish = collectTemporalPreparations(input.frameStepSeconds, input.framesRemaining);
        let pending: Promise<unknown>[];
        try { this.host.render(current, { ...frameContext, timelineTimeSeconds: input.time + offset }); }
        finally { pending = finish(); }
        if (!pending.length) break;
        if (attempt >= 8) throw new Error('Temporal effect resources did not settle for the export sample.');
        await awaitTemporalPreparations(pending, this.signal);
      }
    }
    if (offset !== 0) this.host.setRenderTimeOverride(input.time);
    const completed = getNativeSceneExportProgress(frameIndex);
    // Ordinary raster frames have no accumulation report. Do not invent a 0/0
    // sampling phase that appears during capture and disappears after each frame.
    if (completed && (completed.targetSamples > 1 || completed.denoiseEnabled)) {
      input.onSampling?.({ stage: 'encoding', samples: completed.samples, targetSamples: completed.targetSamples,
        denoiseEnabled: completed.denoiseEnabled ?? false });
    }
    return performance.now() - started;
  }

  cancel(reason?: string): void {
    if (!this.signal.aborted) {
      this.abortController.abort(reason);
    }
    this.dispose();
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    setNativeSceneExportFrame(null);

    if (!this.originalDimensions) return;

    this.host.setRenderTimeOverride(null);
    this.host.cleanupExportCanvas();
    this.host.setExporting(false);
    this.host.setResolution(this.originalDimensions.width, this.originalDimensions.height);
    this.host.requestPreviewRender();
  }
}
