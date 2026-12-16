import type { MediaFile } from '../../types';
import { canShareFingerprint, fingerprintDigest, fingerprintMatches, usesLegacyFingerprint } from '../../helpers/mediaFingerprint';
import { calculateFileHash } from '../../helpers/fileHashHelpers';
import { getEditorRepositorySession } from '../../../../services/project/repository/transaction/editorMutationRuntime';
import { isStandIn } from '../../../../services/mediaRuntime/remoteFile';

/** Name and size narrow the search. Only complete bytes can skip an import or
 * reconnect a missing item and carry its existing timeline and analysis over. */
export async function matchesImportedSource(media: MediaFile, file: File): Promise<boolean> {
  if (media.file === file) return true;
  if (!file.size || (media.fileSize && media.fileSize !== file.size)) return false;
  const key = media.fileHash;
  if (key && fingerprintDigest(key)) {
    const actual = await calculateFileHash(file, usesLegacyFingerprint(key));
    if (!fingerprintMatches(key, actual)) return false;
    if (canShareFingerprint(key, file.size)) return true;
  }
  const session = getEditorRepositorySession();
  const proof = session?.coordinator.getEntities().get('source-identity:' + media.id)?.value;
  if (session && proof && typeof proof === 'object' && !Array.isArray(proof)
    && proof.identityStatus === 'verified' && proof.byteLength === file.size && typeof proof.contentHash === 'string') {
    return await session.client.hashBlob(file) === proof.contentHash;
  }
  const original = media.file;
  if (!original || original.size !== file.size || isStandIn(original)) return false;
  // No stored proof yet. Compare bounded chunks and stop at the first difference.
  const chunkSize = 1024 * 1024;
  for (let offset = 0; offset < file.size; offset += chunkSize) {
    const first = new Uint8Array(await original.slice(offset, offset + chunkSize).arrayBuffer());
    const second = new Uint8Array(await file.slice(offset, offset + chunkSize).arrayBuffer());
    if (first.length !== second.length) return false;
    for (let i = 0; i < first.length; i++) if (first[i] !== second[i]) return false;
  }
  return true;
}

export async function findImportedSource(getFiles: () => MediaFile[], file: File): Promise<MediaFile | undefined> {
  for (const media of getFiles()) {
    if (media.isImporting || media.name !== file.name || media.fileSize !== file.size) continue;
    try {
      if (!await matchesImportedSource(media, file)) continue;
      const current = getFiles().find(item => item.id === media.id);
      if (current && !current.isImporting && current.file === media.file && current.fileHash === media.fileHash) return current;
    } catch { /* An unreadable old file cannot prove a duplicate. */ }
  }
}
