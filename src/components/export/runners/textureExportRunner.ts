// Texture-codec export runner (HAP, DXV): renders timeline frames through the
// export render session, BC-compresses them on a private WebGPU device (CPU
// worker fallback), lets the codec's worker pool package each frame, and muxes
// a QuickTime movie with optional PCM audio. No FFmpeg involvement: the
// pipeline is fully local. The codec-specific parts come from a
// TextureExportCodec (hapExportRunner.ts, dxvExportRunner.ts).

import { AudioExportPipeline } from '../../../engine/audio';
import { HapGpuBlockEncoder, type HapGpuEncodeFormat } from '../../../engine/hap/HapGpuBlockEncoder';
import { Logger } from '../../../services/logger';
import { HapMovWriter, type HapMovWriterOptions } from '../../../services/hap/hapMovMuxer';
import { useTimelineStore } from '../../../stores/timeline';
import { FFmpegFrameRenderer } from '../exportHelpers';
import {
  attachRenderSession,
  disposeRenderSession,
  forceOpaqueAlpha,
  straightenExportAlpha,
  type ExportRenderSessionFactory,
  type ExportRenderSessionRef,
} from './runnerUtils';

const log = Logger.create('TextureExportRunner');

// Bound the number of frames simultaneously in worker packaging.
const MAX_PIPELINE_DEPTH = 8;

/** Frame packaging of one codec, on workers. Session-owned. */
export interface TextureFramePackPool {
  readonly workerCount: number;
  /** Package BC blocks of the whole frame (from the GPU encoder) into one sample. */
  packBlocks(blocks: Uint8Array): Promise<Uint8Array>;
  /** CPU fallback: BC-compress RGBA pixels and package them. */
  encodeAndPack(pixels: Uint8Array, width: number, height: number): Promise<Uint8Array>;
  dispose(): void;
}

/** What differs between the texture codecs this runner exports. */
export interface TextureExportCodec {
  /** Name in logs ("HAP", "DXV"). */
  label: string;
  /** Short format name for the start log line. */
  variant: string;
  runtimeExportKind: string;
  /** BC format of the shared WebGPU/CPU block encoder. */
  blockFormat: HapGpuEncodeFormat;
  /** Sample-description fields of the QuickTime writer. */
  movie: Pick<HapMovWriterOptions, 'videoFourCC' | 'depth' | 'compressorName'>;
  createPool(): TextureFramePackPool;
}

export interface TextureExportRunnerInput {
  width: number;
  height: number;
  fps: number;
  startTime: number;
  endTime: number;
  exportMode: 'fast' | 'precise';
  filename: string;
  includeAudio: boolean;
  audioSampleRate: number;
  audioBitrate: number;
  normalizeAudio: boolean;
  includeAlpha: boolean;
  frameRendererRef: { current: FFmpegFrameRenderer | null };
  audioPipelineRef: { current: AudioExportPipeline | null };
  renderSessionRef: ExportRenderSessionRef;
  createRenderSession: ExportRenderSessionFactory;
  onProgress: (progress: {
    phase: 'video' | 'muxing';
    currentFrame: number;
    totalFrames: number;
    percent: number;
    estimatedTimeRemaining: number;
    currentTime: number;
  }) => void;
  onTimelineProgress: (percent: number, time: number) => void;
}

export interface TextureExportRunnerResult {
  blob: Blob;
  filename: string;
}

function interleaveToInt16(buffer: AudioBuffer): Int16Array {
  const channels = Math.min(2, Math.max(1, buffer.numberOfChannels));
  const out = new Int16Array(buffer.length * channels);
  for (let ch = 0; ch < channels; ch++) {
    const data = buffer.getChannelData(Math.min(ch, buffer.numberOfChannels - 1));
    for (let i = 0; i < buffer.length; i++) {
      const clamped = Math.max(-1, Math.min(1, data[i]));
      out[i * channels + ch] = Math.round(clamped * 32767);
    }
  }
  return out;
}

export async function runTextureExport(
  input: TextureExportRunnerInput,
  codec: TextureExportCodec,
): Promise<TextureExportRunnerResult | null> {
  const totalFrames = Math.max(1, Math.ceil((input.endTime - input.startTime) * input.fps));
  const frameDuration = 1 / Math.max(input.fps, 1);
  const encodeFormat = codec.blockFormat;

  const timelineState = useTimelineStore.getState();
  const shouldIncludeAudio = input.includeAudio && AudioExportPipeline.hasAudioInRange(
    Array.isArray(timelineState.clips) ? timelineState.clips : [],
    Array.isArray(timelineState.tracks) ? timelineState.tracks : [],
    input.startTime,
    input.endTime,
    timelineState.masterAudioState,
  );

  const frameRenderer = new FFmpegFrameRenderer({
    width: input.width,
    height: input.height,
    fps: input.fps,
    startTime: input.startTime,
    endTime: Math.max(input.endTime, input.startTime + frameDuration),
    exportMode: input.exportMode,
    runtimeReporting: true,
    runtimeExportKind: codec.runtimeExportKind,
    includeAudio: shouldIncludeAudio,
  });
  input.frameRendererRef.current = frameRenderer;

  const writer = new HapMovWriter({
    ...codec.movie,
    width: input.width,
    height: input.height,
    fps: input.fps,
  });

  let renderSession: ReturnType<ExportRenderSessionFactory> | null = null;
  let gpuEncoder: HapGpuBlockEncoder | null = null;
  const workerPool = codec.createPool();
  const pendingSamples: Promise<Uint8Array>[] = [];
  let drainedSamples = 0;

  const drainOneSample = async (): Promise<void> => {
    const sample = await pendingSamples[drainedSamples];
    writer.addVideoSample(sample);
    drainedSamples++;
  };

  try {
    await frameRenderer.initialize();
    gpuEncoder = await HapGpuBlockEncoder.create(encodeFormat, input.width, input.height);
    log.info(
      `${codec.label} export started: ${codec.variant}, ${input.width}x${input.height}@${input.fps}, `
      + `${totalFrames} frames, backend=${gpuEncoder ? 'webgpu' : 'cpu-worker'}, `
      + `workers=${workerPool.workerCount}`,
    );

    renderSession = input.createRenderSession({
      runId: frameRenderer.getRuntimeRunId() ?? `${codec.label.toLowerCase()}-${Date.now()}`,
      width: input.width,
      height: input.height,
      stackedAlpha: false,
      // rgba-pixels captures like every other runner; the GPU encoder uploads
      // them via writeTexture. Zero-copy VideoFrames can come later with
      // dedicated evidence.
      preferZeroCopy: false,
    });
    attachRenderSession(input.renderSessionRef, renderSession);
    await renderSession.begin();

    const startedAt = performance.now();
    for (let frameIndex = 0; frameIndex < totalFrames; frameIndex++) {
      if (frameRenderer.isCancelled()) return null;
      if (frameRenderer.shouldFinishEarly() && pendingSamples.length > 0) break;

      const frameTime = input.startTime + frameIndex * frameDuration;
      const layers = await frameRenderer.buildLayersAtTime(frameTime);
      const capture = await renderSession.renderFrame({ time: frameTime, layers });

      // Own copy of the readback: opaque (colour over black), or with alpha straight
      // colour (the readback is premultiplied; HAP Alpha stores straight colour and
      // the DXV encoder premultiplies straight input itself).
      let preparedPixels: Uint8Array | null = null;
      if (!input.includeAlpha || capture.kind === 'rgba-pixels') {
        if (capture.kind === 'video-frame') {
          preparedPixels = new Uint8Array(input.width * input.height * 4);
          try {
            await capture.frame.copyTo(preparedPixels, { format: 'RGBA' });
          } finally {
            capture.frame.close();
          }
        } else {
          preparedPixels = new Uint8Array(
            capture.pixels.buffer.slice(
              capture.pixels.byteOffset,
              capture.pixels.byteOffset + capture.pixels.byteLength,
            ),
          );
        }
        if (input.includeAlpha) straightenExportAlpha(preparedPixels);
        else forceOpaqueAlpha(preparedPixels);
      }

      if (gpuEncoder) {
        let blocks: Uint8Array;
        if (preparedPixels) {
          blocks = await gpuEncoder.encode({ pixels: preparedPixels });
        } else if (capture.kind === 'video-frame') {
          try {
            blocks = await gpuEncoder.encode(capture.frame);
          } finally {
            capture.frame.close();
          }
        } else {
          blocks = await gpuEncoder.encode({ pixels: capture.pixels });
        }
        pendingSamples.push(workerPool.packBlocks(blocks));
      } else {
        let pixels: Uint8Array;
        if (preparedPixels) {
          pixels = preparedPixels;
        } else if (capture.kind === 'video-frame') {
          const frame = capture.frame;
          try {
            const size = input.width * input.height * 4;
            const copy = new Uint8Array(size);
            await frame.copyTo(copy, { format: 'RGBA' });
            pixels = copy;
          } finally {
            frame.close();
          }
        } else {
          pixels = new Uint8Array(
            capture.pixels.buffer.slice(
              capture.pixels.byteOffset,
              capture.pixels.byteOffset + capture.pixels.byteLength,
            ),
          );
        }
        pendingSamples.push(workerPool.encodeAndPack(pixels, input.width, input.height));
      }

      while (pendingSamples.length - drainedSamples >= MAX_PIPELINE_DEPTH) {
        await drainOneSample();
      }

      const completedFrames = frameIndex + 1;
      const renderPercent = (completedFrames / totalFrames) * 88;
      const elapsedMs = performance.now() - startedAt;
      const avgFrameMs = elapsedMs / completedFrames;
      input.onProgress({
        phase: 'video',
        currentFrame: completedFrames,
        totalFrames,
        percent: renderPercent,
        estimatedTimeRemaining: ((totalFrames - completedFrames) * avgFrameMs) / 1000,
        currentTime: frameTime,
      });
      input.onTimelineProgress(renderPercent, frameTime);
    }

    while (drainedSamples < pendingSamples.length) {
      if (frameRenderer.isCancelled()) return null;
      await drainOneSample();
    }

    if (shouldIncludeAudio) {
      try {
        const audioPipeline = new AudioExportPipeline({
          sampleRate: input.audioSampleRate,
          bitrate: input.audioBitrate,
          normalize: input.normalizeAudio,
        }, {
          exportRunId: frameRenderer.getRuntimeRunId() ?? undefined,
        });
        input.audioPipelineRef.current = audioPipeline;
        const audioBuffer = await audioPipeline.exportRawAudio(
          input.startTime,
          Math.min(input.endTime, input.startTime + pendingSamples.length / input.fps),
          (audioProgress) => {
            const percent = 88 + audioProgress.percent * 0.06;
            input.onTimelineProgress(percent, input.endTime);
          },
        );
        input.audioPipelineRef.current = null;
        if (audioBuffer && audioBuffer.length > 0) {
          writer.setAudio({
            samples: interleaveToInt16(audioBuffer),
            sampleRate: audioBuffer.sampleRate,
            channelCount: Math.min(2, Math.max(1, audioBuffer.numberOfChannels)),
          });
        }
      } catch (audioError) {
        log.warn(`${codec.label} audio extraction failed, continuing video-only`, audioError);
      }
    }

    if (frameRenderer.isCancelled()) return null;

    input.onProgress({
      phase: 'muxing',
      currentFrame: totalFrames,
      totalFrames,
      percent: 96,
      estimatedTimeRemaining: 0,
      currentTime: input.endTime,
    });
    input.onTimelineProgress(96, input.endTime);

    const blob = writer.finalize();
    input.onTimelineProgress(100, input.endTime);
    log.info(`${codec.label} export finished: ${writer.sampleCount} samples, ${(blob.size / 1e6).toFixed(1)} MB`);
    return { blob, filename: `${input.filename}.mov` };
  } catch (error) {
    if (frameRenderer.isCancelled()) {
      log.info(`${codec.label} export cancelled`);
      return null;
    }
    log.error(`${codec.label} export failed`, error);
    throw error;
  } finally {
    disposeRenderSession(input.renderSessionRef, renderSession);
    gpuEncoder?.destroy();
    workerPool.dispose();
    frameRenderer.cleanup();
    input.frameRendererRef.current = null;
    input.audioPipelineRef.current = null;
  }
}
