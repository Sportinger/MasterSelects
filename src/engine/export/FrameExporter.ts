import { Logger } from '../../services/logger';
import { exportDiagnostics } from '../../services/export/exportDiagnostics';

const log = Logger.create('FrameExporter');
import { AudioExportPipeline, DEFAULT_AUDIO_BITRATE, type EncodedAudioResult } from '../audio';
import { computeExportAudioFingerprint, loadCachedExportAudio, storeExportAudio } from '../audio/exportAudioCache';
import { ParallelDecodeManager } from '../ParallelDecodeManager';
import { useTimelineStore } from '../../stores/timeline';
import { resolveEffectiveTracks } from '../../stores/timeline/trackGroups/trackGroupEffectiveState';
import { useMediaStore } from '../../stores/mediaStore';
import type { FullExportSettings, ExportProgress, ExportMode, ExportClipState, ExportFrameSampling } from './types';
import { getFrameTolerance, getKeyframeInterval } from './types';
import { VideoEncoderWrapper } from './VideoEncoderWrapper';
import { prepareClipsForExport, cleanupExportMode } from './ClipPreparation';
import { seekAllClipsToTime, waitForAllVideosReady } from './VideoSeeker';
import { buildLayersAtTime, initializeLayerBuilder, cleanupLayerBuilder } from './ExportLayerBuilder';
import {
  ExportFrameCaptureUnavailableError,
  ExportRenderSessionImpl,
  type ExportRenderSessionFrameCapture,
} from './ExportRenderSessionImpl';
import {
  collectRenderableExportClipsInRange,
  preloadGaussianSplatsForExport,
  preload3DAssetsForExport,
} from './preloadGaussianSplats';
import {
  RESOLUTION_PRESETS,
  FRAME_RATE_PRESETS,
  CONTAINER_FORMATS,
  getVideoCodecsForContainer,
  getRecommendedBitrate,
  BITRATE_RANGE,
  formatBitrate,
  checkCodecSupport,
} from './codecHelpers';
import {
  canRetainExportOutputSurface,
  canRetainExportRunJob,
  createExportRunId,
  describeHeldExportRunJobs,
  releaseExportRunResources,
  reportExportClipStates,
  reportExportOutputSurface,
  reportExportParallelDecodeResources,
  reportExportRunJob,
} from '../../services/timeline/exportRuntimeReporting';
import type { TimelineRuntimeAdmissionDecision } from '../../services/timeline/runtimeCoordinatorTypes';
import { ExportPreviewPublisher } from './frameExporter/ExportPreviewPublisher';
import { prepareTransitionCompositionsForExport } from './prepareTransitionCompositionsForExport';
import { resolveRequestedExportMode } from './exportModeSelection';
import { isFastSourceUnreadable } from './clipPreparation/fastSourceContainer';
import { ExportStoppedEarlyError } from './exportStoppedEarly';
import { ExportSlotBusyError, isExportSlotBusyError } from './exportSlotBusy';
import { estimateExportBytes, EXPORT_MEMORY_MAX_BYTES, ExportDiskFullError } from './exportDiskSpill';
import { captureExportParameterState } from './frameExporter/parameterSourceSnapshot';
import { createExportFrameContext } from './frameExporter/createExportFrameContext';

export class FrameExporter {
  // The export preview is informational; four updates per second are smooth
  // enough and avoid allocating a full-resolution ImageBitmap for every frame.
  private static readonly PREVIEW_FRAME_INTERVAL_MS = 250;
  private static readonly RUNTIME_REPORT_INTERVAL_MS = 1000;

  private settings: FullExportSettings;
  private encoder: VideoEncoderWrapper | null = null;
  private audioPipeline: AudioExportPipeline | null = null;
  private isCancelled = false;
  private finishEarlyRequested = false;
  private frameTimes: number[] = [];
  private clipStates: Map<string, ExportClipState> = new Map();
  private readonly requestedExportMode: ExportMode;
  private exportMode: ExportMode;
  /** The disk target failed in this export: a private window allows far less than it reports. */
  private memoryOnly = false;
  private parallelDecoder: ParallelDecodeManager | null = null;
  private useParallelDecode = false;
  private lastExportRuntimeReportMs = Number.NEGATIVE_INFINITY;
  private activeExportRunId: string | null = null;
  private renderSession: ExportRenderSessionImpl | null = null;
  private previewPublisher: ExportPreviewPublisher;
  private parameterSnapshot?: Awaited<ReturnType<typeof captureExportParameterState>>;

  constructor(settings: FullExportSettings) {
    this.settings = settings;
    this.requestedExportMode = resolveRequestedExportMode(settings.exportMode);
    this.exportMode = this.requestedExportMode;
    this.previewPublisher = new ExportPreviewPublisher(
      FrameExporter.PREVIEW_FRAME_INTERVAL_MS,
      () => this.activeExportRunId,
      (stage, decision) => this.logSoftAdmissionDenial(stage, decision),
    );
  }

  private createAdmissionError(
    stage: string,
    decision: TimelineRuntimeAdmissionDecision
  ): Error {
    const rejectedUnits = decision.rejectedUnits
      .map((entry) => `${entry.unit}:${entry.used}/${entry.limit ?? 'unbounded'}`)
      .join(', ');
    const error = new Error(
      `Export ${stage} denied by runtime admission: ${decision.reason ?? 'unknown'}${
        rejectedUnits ? ` (${rejectedUnits})` : ''
      }`
    );
    Object.assign(error, { admissionDecision: decision });
    return error;
  }

  private logSoftAdmissionDenial(stage: string, decision: TimelineRuntimeAdmissionDecision): void {
    log.debug(`Export ${stage} skipped by runtime admission`, {
      resourceId: decision.resourceId,
      reason: decision.reason,
      rejectedUnits: decision.rejectedUnits.map((entry) => entry.unit),
    });
  }

  private abortExportSetup(
    runId: string,
    error: unknown,
    renderSession?: ExportRenderSessionImpl
  ): void {
    this.encoder?.cancel();
    this.audioPipeline?.cancel();
    renderSession?.dispose();
    if (this.renderSession === renderSession) {
      this.renderSession = null;
    }
    exportDiagnostics.finish('failed', error);
    releaseExportRunResources(runId);
    if (this.activeExportRunId === runId) {
      this.activeExportRunId = null;
    }
    this.encoder = null;
    this.audioPipeline = null;
  }

  private resetAttemptState(): void {
    this.parameterSnapshot = undefined;
    this.encoder = null;
    this.audioPipeline = null;
    this.frameTimes = [];
    this.clipStates.clear();
    this.parallelDecoder = null;
    this.useParallelDecode = false;
    this.lastExportRuntimeReportMs = Number.NEGATIVE_INFINITY;
    this.activeExportRunId = null;
    this.renderSession = null;
  }

  async export(onProgress: (progress: ExportProgress) => void): Promise<Blob | null> {
    const state = useTimelineStore.getState();
    this.exportMode = this.requestedExportMode;
    this.resetAttemptState();

    this.memoryOnly = false;

    try {
      return await this.runAttempts(onProgress, state);
    } catch (error) {
      if (this.isCancelled) {
        // A frame still decoding when the export was cancelled fails once teardown removed its decoder
        // ("FAST export decoder missing during waitForBufferedTarget"); that is the cancel, not a failure.
        log.info('Export cancelled while a frame was still in progress', { reason: error instanceof Error ? error.message : String(error) });
        return null;
      }
      // A refused second export was already logged as a warning where it was refused.
      if (!isExportSlotBusyError(error)) log.error('Export error:', error);
      throw error;
    } finally {
      // Every path out of an attempt frees its run job; one left behind blocks all later exports
      // in this tab (job budget 1) until reload.
      const leftoverRunId = this.activeExportRunId;
      if (leftoverRunId) {
        log.warn('Export attempt ended without releasing its run job; releasing it now', { runId: leftoverRunId });
        releaseExportRunResources(leftoverRunId);
        this.activeExportRunId = null;
      }
    }
  }

  /** One attempt, and one more for each failure another way of exporting can get past. */
  private async runAttempts(
    onProgress: (progress: ExportProgress) => void,
    state: ReturnType<typeof useTimelineStore.getState>,
  ): Promise<Blob | null> {
    for (;;) {
      try {
        return await this.exportAttempt(onProgress, state);
      } catch (error) {
        if (this.isCancelled) throw error;
        if (isFastSourceUnreadable(error) && this.exportMode !== 'precise') {
          // The browser can usually decode what FAST's demuxer cannot read (AVI, MPEG, damaged or unusual
          // MP4), so the person gets the file instead of a request to start over in another mode.
          log.warn(`${error.message} Continuing this export in PRECISE mode.`);
          this.exportMode = 'precise';
        } else if (error instanceof ExportDiskFullError && !this.memoryOnly && estimateExportBytes(this.settings) < EXPORT_MEMORY_MAX_BYTES) {
          log.warn(`${error.message} This export fits into memory, so it starts over there.`);
          this.memoryOnly = true;
        } else {
          throw error;
        }
        this.resetAttemptState();
      }
    }
  }

  private async exportAttempt(
    onProgress: (progress: ExportProgress) => void,
    state: ReturnType<typeof useTimelineStore.getState>,
  ): Promise<Blob | null> {
    const { fps, startTime, endTime, width, height, includeAudio } = this.settings;
    const frameDuration = 1 / fps;
    const totalFrames = Math.ceil((endTime - startTime) * fps);
    // Group switches (eye, mute, solo) fold into the tracks that export.
    const tracks = Array.isArray(state.tracks) ? resolveEffectiveTracks(state.tracks, state.trackGroups) : [];
    const clips = Array.isArray(state.clips) ? state.clips : [];
    const requestedAudio = !!includeAudio;
    const audioClipsInRange = requestedAudio
      ? AudioExportPipeline.getClipsWithAudio(clips, tracks, startTime, endTime, state.masterAudioState)
      : [];
    const shouldExportAudio = requestedAudio && audioClipsInRange.length > 0;
    const clipsInRange = collectRenderableExportClipsInRange(startTime, endTime, tracks, clips);
    const hasGaussianSplatsInRange = clipsInRange.some((clip) =>
      clip.source?.type === 'gaussian-splat',
    );
    const has3DAssetsInRange = clipsInRange.some((clip) =>
      clip.is3D === true &&
      clip.source?.type !== 'video' &&
      clip.source?.type !== 'gaussian-splat' &&
      clip.source?.type !== 'camera' &&
      clip.source?.type !== 'splat-effector'
    );
    const exportRunId = createExportRunId();
    const startedAtMs = Date.now();
    const runJobReport = {
      runId: exportRunId,
      settings: this.settings,
      totalFrames,
      startedAtMs,
      exportMode: this.exportMode,
      requestedAudio,
      effectiveAudio: shouldExportAudio,
    };
    const runJobAdmission = canRetainExportRunJob(runJobReport);
    if (!runJobAdmission.admitted) {
      const held = describeHeldExportRunJobs(startedAtMs);
      if (held) {
        // The export slot is taken (one render job per tab): say by what instead of a budget code.
        log.warn('Export refused: another export still holds the export slot', { held });
        const error = new ExportSlotBusyError(held);
        Object.assign(error, { admissionDecision: runJobAdmission });
        throw error;
      }
      throw this.createAdmissionError('run job', runJobAdmission);
    }
    this.activeExportRunId = exportRunId;

    // For stacked alpha, the encoded video is double height (RGB top + alpha bottom)
    const encodedHeight = this.settings.stackedAlpha ? height * 2 : height;

    exportDiagnostics.start({
      width,
      height: encodedHeight,
      fps,
      totalFrames,
      startTime,
      endTime,
      exportMode: this.exportMode,
      requestedAudio,
      stackedAlpha: !!this.settings.stackedAlpha,
      codec: this.settings.codec,
      container: this.settings.container,
      renderQuality: this.settings.renderQuality,
    });
    exportDiagnostics.annotate({
      requestedAudio,
      effectiveAudio: shouldExportAudio,
      audioClipCount: audioClipsInRange.length,
      renderableClipCount: clipsInRange.length,
      skippedAudioReason: requestedAudio && !shouldExportAudio
        ? 'no unmuted audio clips or mixdowns in export range'
        : undefined,
    });

    if (requestedAudio && !shouldExportAudio) {
      log.info('Audio export skipped: no unmuted audio clips or mixdowns in export range');
    }

    log.info(`Starting export: ${width}x${encodedHeight} @ ${fps}fps, ${totalFrames} frames, audio: ${shouldExportAudio ? 'yes' : 'no'}${this.settings.stackedAlpha ? ', stacked alpha' : ''}`);
    reportExportRunJob(runJobReport);

    // Initialize encoder (with doubled height for stacked alpha)
    this.encoder = new VideoEncoderWrapper({ ...this.settings, height: encodedHeight, includeAudio: shouldExportAudio });
    const encoderInitStart = performance.now();
    let initialized = false;
    try {
      initialized = await this.encoder.init({ deferVideoEncoder: true, memoryOnly: this.memoryOnly });
    } catch (error) {
      exportDiagnostics.recordPhase('encoderInit', performance.now() - encoderInitStart);
      // Release the admitted run job, or every later export is denied (job budget 1).
      this.abortExportSetup(exportRunId, error);
      throw error;
    }
    exportDiagnostics.recordPhase('encoderInit', performance.now() - encoderInitStart);
    if (!initialized) {
      const error = new Error('Failed to initialize encoder');
      log.error(error.message);
      this.abortExportSetup(exportRunId, error);
      return null;
    }

    // Initialize audio pipeline
    if (shouldExportAudio) {
      this.audioPipeline = new AudioExportPipeline({
        sampleRate: this.settings.audioSampleRate ?? 48000,
        bitrate: this.settings.audioBitrate ?? DEFAULT_AUDIO_BITRATE,
        normalize: this.settings.normalizeAudio ?? false,
        codec: this.encoder.getAudioCodec(),
      }, {
        exportRunId,
      });
    }

    const zeroCopySurfaceReport = {
      runId: exportRunId,
      width,
      height,
      zeroCopy: true,
      stackedAlpha: this.settings.stackedAlpha,
    };
    const readbackSurfaceReport = {
      runId: exportRunId,
      width,
      height,
      zeroCopy: false,
      stackedAlpha: this.settings.stackedAlpha,
    };
    const zeroCopySurfaceAdmission = canRetainExportOutputSurface(zeroCopySurfaceReport);
    const readbackSurfaceAdmission = canRetainExportOutputSurface(readbackSurfaceReport);
    if (!zeroCopySurfaceAdmission.admitted && !readbackSurfaceAdmission.admitted) {
      const error = this.createAdmissionError('output surface', zeroCopySurfaceAdmission);
      this.abortExportSetup(exportRunId, error);
      throw error;
    }

    const exportCompositionId = useMediaStore.getState().activeCompositionId
      ?? 'timeline:active';
    const renderSession = new ExportRenderSessionImpl({
      runId: exportRunId,
      compositionId: exportCompositionId,
      width,
      height,
      stackedAlpha: !!this.settings.stackedAlpha,
      preferZeroCopy: zeroCopySurfaceAdmission.admitted,
      readbackAlpha: 'opaque',
      frameDecorator: this.settings.frameDecorator,
    });
    this.renderSession = renderSession;
    try {
      await renderSession.begin();
    } catch (error) {
      this.abortExportSetup(exportRunId, error, renderSession);
      throw error;
    }

    const useZeroCopy = renderSession.usesZeroCopy;
    if (!useZeroCopy && !readbackSurfaceAdmission.admitted) {
      const error = this.createAdmissionError('readback output surface', readbackSurfaceAdmission);
      this.abortExportSetup(exportRunId, error, renderSession);
      throw error;
    }
    reportExportOutputSurface(useZeroCopy ? zeroCopySurfaceReport : readbackSurfaceReport);
    if (useZeroCopy) {
      if (hasGaussianSplatsInRange || has3DAssetsInRange) {
        log.info('Complex 3D export detected, using zero-copy export canvas path');
      } else {
        log.info('Using zero-copy export path (OffscreenCanvas -> VideoFrame)');
      }
    } else {
      log.info('Falling back to readPixels export path');
    }

    let completed = false;
    let finalStatus: 'success' | 'failed' | 'cancelled' = 'failed';
    let finalError: unknown;
    try {
      // Finish audio before allocating the parallel video decoder pool. Nested
      // composition mixdowns can briefly hold decoded source PCM; running both
      // pipelines together made a short export compete with multi-gigabyte
      // VideoFrame buffers and fail runtime admission nondeterministically.
      let audioResult: EncodedAudioResult | null = null;
      if (shouldExportAudio && this.audioPipeline) {
        log.info('Starting audio export before video decoder preparation...');
        const audioStart = performance.now();
        const audioCacheKey = await computeExportAudioFingerprint(startTime, endTime, {
          sampleRate: this.settings.audioSampleRate ?? 48000,
          bitrate: this.settings.audioBitrate ?? DEFAULT_AUDIO_BITRATE,
          normalize: this.settings.normalizeAudio ?? false,
        }).catch(() => null);
        audioResult = audioCacheKey ? await loadCachedExportAudio(audioCacheKey) : null;
        const reusedAudio = audioResult !== null;
        if (audioResult) {
          onProgress({ phase: 'audio', currentFrame: 0, totalFrames, percent: 5, estimatedTimeRemaining: 0, currentTime: startTime, audioPhase: 'complete', audioPercent: 100 });
        } else audioResult = await this.audioPipeline.exportAudio(startTime, endTime, (audioProgress) => {
          if (this.isCancelled) return;
          const progress: ExportProgress = {
            phase: 'audio',
            currentFrame: 0,
            totalFrames,
            percent: audioProgress.percent * 0.05,
            estimatedTimeRemaining: 0,
            currentTime: startTime,
            audioPhase: audioProgress.phase,
            audioPercent: audioProgress.percent,
          };
          exportDiagnostics.updateProgress(progress);
          onProgress(progress);
        });
        exportDiagnostics.recordPhase('audio', performance.now() - audioStart);
        if (audioResult && audioCacheKey && !reusedAudio) await storeExportAudio(audioCacheKey, audioResult);
        if (this.isCancelled) {
          finalStatus = 'cancelled';
          return null;
        }
        if (audioResult) this.encoder.primeAudioChunks(audioResult);
      }

      // Prepare clips for export
      const prepareStart = performance.now();
      const preparation = await prepareClipsForExport(this.settings, this.exportMode, exportRunId);
      exportDiagnostics.recordPhase('prepare', performance.now() - prepareStart);
      this.clipStates = preparation.clipStates;
      this.parallelDecoder = preparation.parallelDecoder;
      this.useParallelDecode = preparation.useParallelDecode;
      this.exportMode = preparation.exportMode;
      reportExportClipStates(exportRunId, this.clipStates);
      this.reportExportRuntimeState(exportRunId, true);
      await prepareTransitionCompositionsForExport();
      this.parameterSnapshot = await captureExportParameterState();

      // Initialize layer builder cache (tracks don't change during export)
      initializeLayerBuilder(tracks);
      if (has3DAssetsInRange) {
        const preload3DStart = performance.now();
        await preload3DAssetsForExport({
          startTime: this.settings.startTime,
          endTime: this.settings.endTime,
          width,
          height,
        });
        exportDiagnostics.recordPhase('preload3D', performance.now() - preload3DStart);
      }
      const preloadSplatsStart = performance.now();
      await preloadGaussianSplatsForExport({
        startTime: this.settings.startTime,
        endTime: this.settings.endTime,
      });
      exportDiagnostics.recordPhase('preloadSplats', performance.now() - preloadSplatsStart);

      // Pre-calculate frame tolerance
      const frameTolerance = getFrameTolerance(fps);
      const keyframeInterval = getKeyframeInterval(fps);
      let previousClipSignature: string | null = null;

      // Phase 1: Encode video frames
      let encodedFrames = 0;
      // A failure deep into a long export keeps what is encoded: the file is closed after the last good
      // frame like Finish File Early, so only the rest needs another run (2026-11-18, a 113-minute show
      // lost 85 minutes of video to one error at 77 %).
      let stoppedBy: unknown = null;
      try {
        for (let frame = 0; frame < totalFrames; frame++) {
          if (this.isCancelled) {
            log.info('Export cancelled');
            this.encoder.cancel();
            this.audioPipeline?.cancel();
            finalStatus = 'cancelled';
            return null;
          }

          if (this.finishEarlyRequested && encodedFrames > 0) break;
          const frameStart = performance.now();
          const time = startTime + frame * frameDuration;

          // Create FrameContext once per frame - avoids repeated getState() calls
          const ctx = createExportFrameContext(time, fps, frameTolerance, width, height,
            this.parameterSnapshot!.timeline, this.parameterSnapshot!.media);
          const activeVideoClips = ctx.clipsAtTime.filter((clip) => {
            const track = ctx.trackMap.get(clip.trackId);
            return track?.visible && clip.source?.type === 'video';
          });
          const activeClipIds = activeVideoClips.map((clip) => clip.id).sort();
          const activeClipNames = activeVideoClips.map((clip) => clip.name);
          const clipSignature = activeClipIds.join('|');
          const cutBoundary = previousClipSignature !== null && clipSignature !== previousClipSignature;
          previousClipSignature = clipSignature;

          if (frame % 30 === 0 || frame < 5) {
            log.debug(`Processing frame ${frame}/${totalFrames} at time ${time.toFixed(3)}s`);
          }

          const seekStart = performance.now();
          await seekAllClipsToTime(ctx, this.clipStates, this.parallelDecoder, this.useParallelDecode);
          const seekMs = performance.now() - seekStart;
          this.reportExportRuntimeState(exportRunId);

          const waitStart = performance.now();
          await waitForAllVideosReady(ctx, this.clipStates, this.parallelDecoder, this.useParallelDecode);
          const waitMs = performance.now() - waitStart;

          const buildLayersStart = performance.now();
          const layers = buildLayersAtTime(ctx, this.clipStates, this.parallelDecoder, this.useParallelDecode);
          const buildLayersMs = performance.now() - buildLayersStart;

          if (layers.length === 0 && frame === 0) {
            log.warn(`No layers at time ${time}`);
          }

          // Calculate timestamp and duration in microseconds
          const timestampMicros = Math.round(frame * (1_000_000 / fps));
          const durationMicros = Math.round(1_000_000 / fps);

          let frameSampling: ExportFrameSampling | undefined;
          let capture: ExportRenderSessionFrameCapture;
          try {
            capture = await renderSession.renderFrame({
              time,
              layers,
              timestampMicros,
              durationMicros,
              frameStepSeconds: 1 / fps,
              framesRemaining: totalFrames - frame,
              frameIndex: frame,
              renderQuality: this.settings.renderQuality,
              layersAtTime: async (subTime) => {
                const subContext = createExportFrameContext(subTime, fps, frameTolerance, width, height,
                  this.parameterSnapshot!.timeline, this.parameterSnapshot!.media);
                await seekAllClipsToTime(subContext, this.clipStates, this.parallelDecoder, this.useParallelDecode);
                await waitForAllVideosReady(subContext, this.clipStates, this.parallelDecoder, this.useParallelDecode);
                return buildLayersAtTime(subContext, this.clipStates, this.parallelDecoder, this.useParallelDecode);
              },
              onSampling: (sampling) => {
                frameSampling = sampling;
                onProgress(this.samplingProgress(frame, totalFrames, time, frameStart, sampling, shouldExportAudio));
              },
            });
          } catch (error) {
            if (error instanceof ExportFrameCaptureUnavailableError) {
              if (error.captureKind === 'video-frame') {
                log.error(`Failed to create VideoFrame at frame ${frame}`);
              } else {
                log.error(`Failed to read pixels at frame ${frame}`);
              }
              throw new Error(`Export frame capture failed at frame ${frame} (${error.captureKind})`);
            }
            throw error;
          }
          const { maskSyncMs, ensureLayersMs, renderMs, captureMs } = capture.metrics;

          let encodeMs = 0;
          if (capture.kind === 'video-frame') {
            const videoFrame = capture.frame;
            try {
              this.previewPublisher.publishFrame(videoFrame, time);
              const encodeStart = performance.now();
              await this.encoder.encodeVideoFrame(videoFrame, frame, keyframeInterval);
              encodeMs = performance.now() - encodeStart;
            } finally {
              videoFrame.close();
            }
          } else {
            const pixels = capture.pixels;
            this.previewPublisher.publishPixels(pixels, capture.width, capture.height, time);
            const encodeStart = performance.now();
            await this.encoder.encodeFrame(pixels, frame, keyframeInterval);
            encodeMs = performance.now() - encodeStart;
          }

          encodedFrames = frame + 1;
          // Early cancellation check after expensive encode
          if (this.isCancelled) {
            finalStatus = 'cancelled';
            return null;
          }

          // Update progress
          const frameTime = performance.now() - frameStart;
          exportDiagnostics.recordFrame({
            frame: frame + 1,
            time,
            totalMs: frameTime,
            seekMs,
            waitMs,
            buildLayersMs,
            maskSyncMs,
            ensureLayersMs,
            renderMs,
            captureMs,
            encodeMs,
            layerCount: layers.length,
            activeClipIds,
            activeClipNames,
            cutBoundary,
          });
          this.frameTimes.push(frameTime);
          if (this.frameTimes.length > 30) this.frameTimes.shift();

          const avgFrameTime = this.frameTimes.reduce((a, b) => a + b, 0) / this.frameTimes.length;
          const remainingFrames = totalFrames - frame - 1;
          const audioWeight = shouldExportAudio ? 5 : 0;
          const videoPercent = audioWeight + ((frame + 1) / totalFrames) * (100 - audioWeight);

          const progress: ExportProgress = {
            phase: 'video',
            currentFrame: frame + 1,
            totalFrames,
            percent: videoPercent,
            ...(frameSampling ? { frameSampling } : {}),
            estimatedTimeRemaining: (remainingFrames * avgFrameTime) / 1000,
            currentTime: time,
            ...(shouldExportAudio ? { audioPhase: 'complete' as const, audioPercent: 100 } : {}),
          };
          exportDiagnostics.updateProgress(progress);
          onProgress(progress);
        }
      } catch (error) {
        if (this.isCancelled || encodedFrames === 0 || isFastSourceUnreadable(error) || error instanceof ExportDiskFullError) throw error;
        stoppedBy = error;
        log.error(`Export stopped at frame ${encodedFrames}; closing the file with the frames encoded so far`, error);
      }

      // Phase 2: Attach the already encoded audio before muxing.
      if (audioResult && audioResult.chunks.length > 0) {
        this.encoder.addAudioChunks(audioResult, encodedFrames < totalFrames ? encodedFrames / fps : undefined);
      } else if (shouldExportAudio) {
        log.debug('No audio to add');
      }

      onProgress({ phase: 'muxing', currentFrame: encodedFrames, totalFrames,
        percent: 100, estimatedTimeRemaining: 0, currentTime: startTime + encodedFrames / fps });
      const muxStart = performance.now();
      let blob: Blob;
      try {
        blob = await this.encoder.finish();
      } catch (finishError) {
        if (stoppedBy) {
          log.error('The frames encoded before the failure could not be closed into a file', finishError);
          throw stoppedBy;
        }
        throw finishError;
      }
      exportDiagnostics.recordPhase('mux', performance.now() - muxStart);
      completed = true;
      if (stoppedBy) {
        finalStatus = 'failed';
        finalError = stoppedBy;
        throw new ExportStoppedEarlyError(stoppedBy, encodedFrames, startTime + encodedFrames / fps, blob);
      }
      finalStatus = 'success';
      log.info(`Export complete: ${(blob.size / 1024 / 1024).toFixed(2)}MB`);
      return blob;
    } catch (error) {
      finalError = error;
      finalStatus = this.isCancelled ? 'cancelled' : 'failed';
      throw error;
    } finally {
      if (!completed) {
        this.encoder?.cancel();
        this.audioPipeline?.cancel();
      }
      const cleanupStart = performance.now();
      this.cleanup(renderSession);
      exportDiagnostics.recordPhase('cleanup', performance.now() - cleanupStart);
      exportDiagnostics.finish(finalStatus, finalError);
      releaseExportRunResources(exportRunId);
      if (this.activeExportRunId === exportRunId) {
        this.activeExportRunId = null;
      }
      this.encoder = null;
      this.audioPipeline = null;
      this.renderSession = null;
    }
  }

  finishEarly(): void {
    this.finishEarlyRequested = true;
  }

  cancel(): void {
    this.isCancelled = true;
    this.renderSession?.cancel('FrameExporter cancelled');
    this.audioPipeline?.cancel();
    cleanupExportMode(this.clipStates, this.parallelDecoder);
    if (this.activeExportRunId) {
      releaseExportRunResources(this.activeExportRunId);
      this.activeExportRunId = null;
    }
  }

  /** Progress while a path traced frame accumulates: the frame's own share and an ETA from finished frames. */
  private samplingProgress(frame: number, totalFrames: number, time: number, frameStart: number, sampling: ExportFrameSampling,
    audio: boolean | undefined): ExportProgress {
    const audioWeight = audio ? 5 : 0;
    const within = sampling.stage === 'sampling' ? 0.9 * sampling.samples / Math.max(1, sampling.targetSamples) : sampling.stage === 'denoising' ? 0.95 : 0.99;
    const elapsed = performance.now() - frameStart;
    const perFrame = this.frameTimes.length ? this.frameTimes.reduce((a, b) => a + b, 0) / this.frameTimes.length : elapsed / Math.max(within, 0.05);
    return {
      phase: 'video', currentFrame: frame + 1, totalFrames, currentTime: time, frameSampling: sampling,
      percent: audioWeight + ((frame + within) / totalFrames) * (100 - audioWeight),
      estimatedTimeRemaining: ((totalFrames - frame - 1) * perFrame + Math.max(0, perFrame - elapsed)) / 1000,
      ...(audio ? { audioPhase: 'complete' as const, audioPercent: 100 } : {}),
    };
  }

  private reportExportRuntimeState(runId: string, force = false): void {
    if (!this.useParallelDecode || !this.parallelDecoder) {
      return;
    }

    const now = performance.now();
    if (!force && now - this.lastExportRuntimeReportMs < FrameExporter.RUNTIME_REPORT_INTERVAL_MS) {
      return;
    }

    this.lastExportRuntimeReportMs = now;
    reportExportParallelDecodeResources(
      runId,
      this.parallelDecoder.getRuntimeSnapshot(),
      this.clipStates
    );
  }

  private cleanup(renderSession: ExportRenderSessionImpl): void {
    this.parameterSnapshot = undefined;
    cleanupExportMode(this.clipStates, this.parallelDecoder);
    cleanupLayerBuilder();
    this.parallelDecoder = null;
    this.useParallelDecode = false;
    renderSession.dispose();
  }

  // Static helper methods - delegate to codecHelpers
  static isSupported(): boolean {
    return 'VideoEncoder' in window && 'VideoFrame' in window;
  }

  static getPresetResolutions() {
    return RESOLUTION_PRESETS;
  }

  static getPresetFrameRates() {
    return FRAME_RATE_PRESETS;
  }

  static getRecommendedBitrate(width: number, _height: number, _fps: number): number {
    return getRecommendedBitrate(width);
  }

  static getContainerFormats() {
    return CONTAINER_FORMATS;
  }

  static getVideoCodecs(container: 'mp4' | 'webm') {
    return getVideoCodecsForContainer(container);
  }

  static async checkCodecSupport(codec: 'h264' | 'h265' | 'vp9' | 'av1', width: number, height: number, fps?: number): Promise<boolean> {
    return checkCodecSupport(codec, width, height, fps);
  }

  static getBitrateRange() {
    return BITRATE_RANGE;
  }

  static formatBitrate(bitrate: number): string {
    return formatBitrate(bitrate);
  }
}

export function downloadBlob(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}
