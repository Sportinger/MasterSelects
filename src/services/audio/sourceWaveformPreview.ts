import { analyzeWaveformInWorker, type WaveformPcmSource } from './waveformPyramid/WaveformWorkerClient';
import type { WaveformPreviewResult, WaveformWorkerResult } from './waveformPyramid/waveformWorkerProtocol';

export interface SourceWaveformOptions {
  samplesPerSecond: number;
  maxSamples?: number;
  /** Also builds these pyramid levels while the samples are read for the preview. */
  bucketSizes?: readonly number[];
  onProgress?: (progress: number, partialWaveform: number[]) => void;
  signal?: AbortSignal;
  includePartialPreview?: boolean;
}

/** Reads the source once. Raw PCM scans and preview normalization run outside the UI thread. */
export async function analyzeSourceWaveform(
  audio: WaveformPcmSource,
  { samplesPerSecond, maxSamples = 10000, bucketSizes, onProgress, signal, includePartialPreview = true }: SourceWaveformOptions,
): Promise<WaveformWorkerResult & { preview: WaveformPreviewResult }> {
  const previewSamples = Math.max(200, Math.min(Math.max(200, maxSamples), Math.floor(audio.duration * samplesPerSecond)));
  const result = await analyzeWaveformInWorker(audio, {
    previewSamples, bucketSizes, signal, onPreviewProgress: onProgress, includePartialPreview,
  });
  const { preview } = result;
  if (!preview) throw new Error('Waveform worker did not return a preview');
  onProgress?.(70, preview.waveform);
  return { ...result, preview };
}

export async function generateSourceWaveformPreview(
  audioBuffer: WaveformPcmSource,
  samplesPerSecond: number,
  onProgress?: (progress: number, partialWaveform: number[]) => void,
  maxSamples?: number,
  signal?: AbortSignal,
  includePartialPreview?: boolean,
): Promise<WaveformPreviewResult> {
  return (await analyzeSourceWaveform(audioBuffer, { samplesPerSecond, onProgress, maxSamples, signal, includePartialPreview })).preview;
}
