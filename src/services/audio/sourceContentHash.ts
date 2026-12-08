import { sha256ArrayBuffer, sha256Blob } from '../../artifacts';
import { readBlobAsArrayBuffer } from '../../importers/fileIdentity';
import type { AudioArtifactStore } from './AudioArtifactStore';
import { createCurrentAudioArtifactStore } from './currentAudioArtifactStore';

/** Small enough to hold briefly for the native digest, which needs the whole input at once. */
const NATIVE_HASH_BYTES = 32 * 1024 * 1024;

/**
 * SHA-256 (hex) of the whole source without holding it: large files are hashed in slices, in the project
 * storage worker where there is one. The value is the same on every path; saved analyses are found by it.
 */
export async function hashSourceContent(
  file: Blob,
  options: { store?: Pick<AudioArtifactStore, 'hashInStorageWorker'>; signal?: AbortSignal } = {},
): Promise<string> {
  const { signal } = options;
  if (file.size <= NATIVE_HASH_BYTES) return sha256ArrayBuffer(await readBlobAsArrayBuffer(file));
  try {
    const hash = await (options.store ?? createCurrentAudioArtifactStore()).hashInStorageWorker(file, signal);
    if (hash) return hash;
  } catch {
    // Closed or paused project storage says nothing about the file: hash it here.
    signal?.throwIfAborted();
  }
  return sha256Blob(file, signal);
}
