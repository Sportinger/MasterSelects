import { fingerprintDigest, fingerprintMatches as matchesFingerprint, usesLegacyFingerprint } from '../../stores/mediaStore/helpers/mediaFingerprint';
import { calculateFileHash } from '../../stores/mediaStore/helpers/fileHashHelpers';
import { Logger } from '../logger';
import { cacheMediaSourceDuration, mediaSourceDurationCacheKey, readCachedMediaSourceDuration } from './mediaSourceDurationCache';
import { canReuseMediaSourceValidation, rememberMediaSourceValidation } from './mediaSourceRestoreCache';
import { formatNumber, t } from '../../i18n';

const log = Logger.create('MediaSourceValidation');
const fingerprints = new WeakMap<File, Promise<string>>();
const legacyFingerprints = new WeakMap<File, Promise<string>>();
const durations = new WeakMap<File, Promise<number | undefined>>();

export function readMediaSourceFingerprint(file: File, expectedKey = ''): Promise<string> {
  const legacy = usesLegacyFingerprint(expectedKey);
  const cache = legacy ? legacyFingerprints : fingerprints;
  let pending = cache.get(file);
  if (!pending) {
    pending = calculateFileHash(file, legacy);
    cache.set(file, pending);
  }
  return pending;
}

function readDuration(file: File, type: 'video' | 'audio'): Promise<number | undefined> {
  let pending = durations.get(file);
  if (!pending) {
    pending = import('../../stores/mediaStore/helpers/mediaInfoHelpers')
      .then(async ({ getMediaInfo }) => (await getMediaInfo(file, type)).duration);
    durations.set(file, pending);
  }
  return pending;
}

export interface ExpectedMediaSource {
  name: string;
  type: string;
  duration?: number;
  fileSize?: number;
  fileHash?: string;
}

function positive(value: number | undefined): value is number {
  return typeof value === 'number' && Number.isFinite(value) && value > 0;
}

const seconds = (value: number): string => formatNumber(value, { minimumFractionDigits: 2, maximumFractionDigits: 2, useGrouping: false });

/** Paths and persisted handles locate candidates; they do not prove identity. */
export async function getMediaSourceMismatch(
  expected: ExpectedMediaSource,
  file: File,
  mode: 'restore' | 'relink' = 'restore',
): Promise<string | null> {
  if (file.size === 0) return t('“{file}” is empty. Choose the original media file.', { file: file.name });

  // Explicit relinking may repair a stale fingerprint or use a remuxed source.
  // Automatic restoration must never rewrite the saved identity to fit a candidate.
  if (mode === 'restore' && positive(expected.fileSize) && expected.fileSize !== file.size) {
    return t('“{file}” has a different file size from “{expected}”. Relink the original media.', { file: file.name, expected: expected.name });
  }

  const hasFingerprint = !!fingerprintDigest(expected.fileHash);
  const actualHash = hasFingerprint ? await readMediaSourceFingerprint(file, expected.fileHash) : '';
  const fingerprintMatches = hasFingerprint && matchesFingerprint(expected.fileHash ?? '', actualHash);
  if (mode === 'restore' && hasFingerprint && !fingerprintMatches) {
    return t('“{file}” does not match the saved fingerprint for “{expected}”. Relink the original media.', { file: file.name, expected: expected.name });
  }

  if ((expected.type === 'video' || expected.type === 'audio') && positive(expected.duration)) {
    // Reuse actual parsed duration only for an unchanged, freshly fingerprinted original.
    // Explicit relinks and legacy sources without a size/fingerprint still probe the container.
    const cacheKey = mode === 'restore' && (fingerprintMatches || !hasFingerprint) && expected.fileSize === file.size
      ? mediaSourceDurationCacheKey(file, hasFingerprint ? expected.fileHash! : '', expected.type) : null;
    // Without a saved fingerprint, only a matching validated physical handle may reuse duration.
    let duration = fingerprintMatches ? readCachedMediaSourceDuration(cacheKey) : undefined;
    if (duration === undefined) {
      duration = await readDuration(file, expected.type);
      cacheMediaSourceDuration(cacheKey, duration);
    }
    if (positive(duration)) {
      // Container/edit-list and older metadata readers may differ slightly.
      const tolerance = Math.max(0.5, expected.duration * 0.01);
      if (Math.abs(duration - expected.duration) > tolerance) {
        return t('“{expected}” expects {expectedSeconds} seconds, but “{file}” contains {seconds} seconds. Choose the original media file.', {
          expected: expected.name, expectedSeconds: seconds(expected.duration), file: file.name, seconds: seconds(duration),
        });
      }
    } else if (!fingerprintMatches) {
      return t('Could not verify the duration of “{file}” for “{expected}”. Choose the original media file.', { file: file.name, expected: expected.name });
    }
  }
  return null;
}

/** Rejected candidates stay offline, with their persisted identity untouched. */
export async function isRestoredMediaSourceCompatible(expected: ExpectedMediaSource, file: File,
  handle?: FileSystemFileHandle): Promise<boolean> {
  try {
    if (await canReuseMediaSourceValidation(expected, file, handle)) return true;
    const mismatch = await getMediaSourceMismatch(expected, file);
    if (!mismatch) { await rememberMediaSourceValidation(expected, file, handle); return true; }
    log.warn('Rejected mismatched media source', { name: expected.name, candidate: file.name, reason: mismatch });
  } catch (error) {
    log.warn('Could not verify restored media source', { name: expected.name, candidate: file.name, error });
  }
  return false;
}
