import { HASH_SIZE } from '../constants';
import { Logger } from '../../../services/logger';
import { FULL_HASH_LIMIT } from './mediaFingerprint';

const log = Logger.create('FileHash');

async function sha256(bytes: ArrayBuffer): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', bytes);
  return Array.from(new Uint8Array(digest), byte => byte.toString(16).padStart(2, '0')).join('');
}

/** Reproduce the original size-suffixed digest for legacy projects and small files.
 * Larger imports use all bytes up to 8 MiB, then bounded samples for lookup only. */
export async function calculateFileHash(file: File, legacy = false): Promise<string> {
  try {
    if (!legacy && file.size > HASH_SIZE && file.size <= FULL_HASH_LIMIT) {
      return 'full-' + await sha256(await file.arrayBuffer());
    }
    const sample = !legacy && file.size > FULL_HASH_LIMIT;
    const width = sample ? HASH_SIZE / 4 : Math.min(file.size, HASH_SIZE);
    const offsets = sample ? [0, 1, 2, 3].map(i => Math.floor(i * (file.size - width) / 3)) : [0];
    const combined = new Uint8Array(width * offsets.length + 8);
    for (const [index, offset] of offsets.entries()) {
      const buffer = await file.slice(offset, offset + width).arrayBuffer();
      combined.set(new Uint8Array(buffer), index * width);
    }
    new DataView(combined.buffer).setBigUint64(combined.length - 8, BigInt(file.size), true);
    return (sample ? 'sample-' : '') + await sha256(combined.buffer);
  } catch (error) {
    log.warn('Failed to calculate:', error);
    return '';
  }
}
