import type { TimelineAudioDisplayMode } from '../../../stores/timeline/types';
import type { TimelinePaintSourceClip } from '../../../timeline';
import {
  buildWaveformLod,
  normalizeWaveformColumnsForDisplay,
  quantizeWaveformLodRequest,
  resolveWaveformDisplayReferencePeak,
  smoothWaveformColumns,
  type TimelineWaveformPyramid,
  type WaveformColumn,
} from './waveformLod';

/**
 * Display columns of a clip waveform: level of detail, smoothing and display normalization. The
 * request width is quantized (quarter octave) so zooming reuses cached columns instead of rebuilding
 * them on every zoom step; a small cache per waveform source keeps the recent widths.
 */
const displayColumnCache = new WeakMap<object, Map<string, WaveformColumn[]>>();
const DISPLAY_COLUMN_CACHE_PER_SOURCE = 12;

/** Normalized display columns, computed at a power-of-two width and cached across zoom steps. */
export function computeDisplayColumns(
  clip: TimelinePaintSourceClip,
  pyramid: TimelineWaveformPyramid | null,
  w: number,
  inPoint: number,
  outPoint: number,
  naturalDuration: number,
  pixelsPerSecond: number,
  channelIndex: number,
  mode: TimelineAudioDisplayMode,
): WaveformColumn[] | null {
  const request = quantizeWaveformLodRequest(w, pixelsPerSecond);
  const source = (pyramid ?? clip.waveformChannels ?? clip.waveform) as object | undefined;
  const key = `${channelIndex}|${mode}|${inPoint}|${outPoint}|${naturalDuration}|${request.width}|${request.pixelsPerSecond.toFixed(6)}`;
  const bucket = source ? displayColumnCache.get(source) : undefined;
  const hit = bucket?.get(key);
  if (hit) return hit;
  const lod = buildWaveformLod({
    waveform: clip.waveform ?? [],
    waveformChannels: clip.waveformChannels,
    pyramid,
    width: request.width,
    inPoint,
    outPoint,
    naturalDuration,
    pixelsPerSecond: request.pixelsPerSecond,
    channelIndex,
  });
  if (!lod || lod.columns.length === 0) return null;
  const smoothed = smoothWaveformColumns(lod.columns, lod.source === 'pyramid' ? 1 : 2, 0.45);
  const normalized = normalizeWaveformColumnsForDisplay(smoothed, {
    targetPeak: mode === 'compact' ? 0.52 : 0.66,
    minReferencePeak: mode === 'spectral' ? 0.025 : 0.032,
    maxGain: mode === 'spectral' ? 20 : 16,
    referencePeak: resolveWaveformDisplayReferencePeak(smoothed, { minReferencePeak: mode === 'spectral' ? 0.025 : 0.032 }),
    perceptualScale: mode !== 'compact',
    noiseFloorDb: mode === 'spectral' ? -42 : -30,
  });
  if (source) {
    const map = bucket ?? new Map<string, WaveformColumn[]>();
    if (!bucket) displayColumnCache.set(source, map);
    map.set(key, normalized);
    if (map.size > DISPLAY_COLUMN_CACHE_PER_SOURCE) map.delete(map.keys().next().value!);
  }
  return normalized;
}

