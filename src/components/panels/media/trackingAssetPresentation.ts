import type { TrackingAsset } from '../../../types/trackingAsset';
import { formatNumber, plural, t } from '../../../i18n';

export function getTrackingAssetStateLabel(asset: TrackingAsset): string {
  const cameraCount = asset.track.terrain?.cameras.length ?? 0;
  if (cameraCount > 0) return plural(cameraCount, '{count} camera frame', '{count} camera frames');
  const sampleCount = asset.track.samples.length;
  if (sampleCount === 0) return t('No samples');
  return plural(sampleCount, '{count} sample', '{count} samples');
}

export function getTrackingAssetSourceBounds(asset: TrackingAsset): { start: number; end: number } | null {
  const cameras = asset.track.terrain?.cameras ?? [];
  const timedFrames = cameras.length > 0 ? cameras : asset.track.samples;
  if (timedFrames.length === 0) return null;
  return timedFrames.reduce((bounds, frame) => ({
    start: Math.min(bounds.start, frame.time),
    end: Math.max(bounds.end, frame.time + Math.max(0, frame.duration ?? 0)),
  }), { start: Number.POSITIVE_INFINITY, end: Number.NEGATIVE_INFINITY });
}

function formatSourceTime(seconds: number): string {
  const minutes = Math.floor(seconds / 60);
  const remainder = seconds - minutes * 60;
  return minutes > 0
    ? `${minutes}:${remainder.toFixed(2).padStart(5, '0')}`
    : t('{seconds}s', { seconds: formatNumber(remainder, { minimumFractionDigits: 2, maximumFractionDigits: 2, useGrouping: false }) });
}

export function getTrackingAssetCoverageLabel(asset: TrackingAsset): string | null {
  const bounds = getTrackingAssetSourceBounds(asset);
  return bounds ? t('{start}–{end} source', { start: formatSourceTime(bounds.start), end: formatSourceTime(bounds.end) }) : null;
}
