import type { RepositorySession } from './repository/RepositorySession';
import { projectDB } from '../projectDB';

type Proof = { hash: string; length: number };

// Separate from the old duration/fingerprint cache. Only a full-byte comparison
// can populate this record, and reuse requires the very same filesystem entry.
function snapshot(file: File, proof: Proof): string | null {
  return file.lastModified > 0
    ? JSON.stringify(['verified-original-v1', proof.hash, proof.length, file.lastModified, file.name])
    : null;
}

async function rememberVerifiedOriginal(file: File, proof: Proof, handle?: FileSystemFileHandle): Promise<void> {
  const key = snapshot(file, proof);
  if (!key || !handle?.isSameEntry) return;
  try { await projectDB.storeHandle(key, handle); }
  catch { /* Recheck the bytes next time. */ }
}

const importHandles = new WeakMap<File, FileSystemFileHandle>();

export function trackOriginalHandle(file: File, handle: FileSystemFileHandle): void {
  importHandles.set(file, handle);
}

export async function rememberVerifiedImport(blob: Blob, proof: Proof): Promise<void> {
  if (blob instanceof File) await rememberVerifiedOriginal(blob, proof, importHandles.get(blob));
}

export function originalVerifier(session: RepositorySession, proof: Proof) {
  return async (file: File, handle?: FileSystemFileHandle): Promise<boolean> => {
    if (!file.size || file.size !== proof.length) return false;
    const key = snapshot(file, proof);
    if (key && handle?.isSameEntry) {
      try {
        const stored = await projectDB.getStoredHandle(key);
        if (stored?.kind === 'file' && await handle.isSameEntry(stored)) return true;
      } catch { /* A missing cache is not a mismatch. */ }
    }
    // The bounded blob queue waits for capacity and always starts at byte zero.
    const hash = await session.client.hashBlob(file);
    if (hash !== proof.hash) return false;
    await rememberVerifiedOriginal(file, proof, handle);
    return true;
  };
}
