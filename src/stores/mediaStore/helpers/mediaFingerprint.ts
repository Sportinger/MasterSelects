import { HASH_SIZE } from '../constants';

// Small originals can share artifacts immediately. A sample is only a locator:
// its random suffix keeps even indistinguishable samples in separate caches.
export const FULL_HASH_LIMIT = 4 * HASH_SIZE;
const bare = /^[a-f0-9]{64}$/i;
const scoped = /^(sample|legacy)-([a-f0-9]{64})(-[a-z0-9_-]+)?$/i;
const full = /^full-([a-f0-9]{64})$/i;

export function fingerprintDigest(key?: string): string | undefined {
  if (!key) return;
  return (bare.test(key) ? key : full.exec(key)?.[1] ?? scoped.exec(key)?.[2])?.toLowerCase();
}

export function usesLegacyFingerprint(key: string): boolean {
  return bare.test(key) || key.startsWith('legacy-');
}

export function fingerprintMatches(expected: string, actual: string): boolean {
  if (actual && expected.toLowerCase() === actual.toLowerCase()) return true;
  const digest = fingerprintDigest(expected);
  if (!digest || digest !== fingerprintDigest(actual)) return false;
  if (usesLegacyFingerprint(expected)) return usesLegacyFingerprint(actual);
  return !usesLegacyFingerprint(actual) && full.test(expected) === full.test(actual);
}

export function canShareFingerprint(key: string, size: number): boolean {
  return full.test(key) || (bare.test(key) && size <= HASH_SIZE);
}

export function scopeSample(key: string): string {
  return /^sample-[a-f0-9]{64}$/.test(key) ? key + '-' + crypto.randomUUID() : key;
}

/** Never inherit an old prefix-only proxy or a saved "ready" flag for it.
 * Keep the original digest for locating the source. No old files are removed. */
export function isolateLegacyMedia<T extends {
  id: string; fileHash?: string; fileSize?: number; audioProxyStorageKey?: string;
}>(media: T): T {
  const hash = media.fileHash;
  if (!hash || !bare.test(hash) || (media.fileSize && media.fileSize <= HASH_SIZE)) return media;
  const suffix = Array.from(new TextEncoder().encode(media.id), byte => byte.toString(16).padStart(2, '0')).join('');
  const fileHash = 'legacy-' + hash.toLowerCase() + '-' + suffix;
  const resetAudio = !media.audioProxyStorageKey || media.audioProxyStorageKey === hash;
  return {
    ...media, fileHash, hasProxy: false,
    ...(resetAudio ? { audioProxyStorageKey: fileHash, hasAudioProxy: false } : {}),
  };
}
