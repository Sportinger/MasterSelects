// Originals that a streaming export writes straight from their source into the archive. The export
// staging holds only the small repository files; the bytes of large originals are read once, while the
// archive is written, and their SHA-256 is checked on the way (a changed source fails the export).

import { RepositoryError, type BlobReference, type RepositoryBackend } from '../contracts';
import { blobPath } from '../persistence/blobStorage';
import { StreamHash } from '../segments/streamHash';
import { readFileChunks } from './streamIO';
import type { SizedArchiveEntry } from './zip64Writer';

/** Repository blobs below this size are copied through the staging like before. */
export const STREAMED_ORIGINAL_MIN_BYTES = 8 * 1024 * 1024;

interface StreamedOriginal { identity: BlobReference; open: () => AsyncIterable<Uint8Array>; }

export class StreamedOriginals {
  private readonly items = new Map<string, StreamedOriginal>();
  readonly minBytes: number;
  constructor(minBytes = STREAMED_ORIGINAL_MIN_BYTES) { this.minBytes = minBytes; }

  /** An external original (media file, cloud download) the resolver can reopen. */
  addExternal(identity: BlobReference, open: () => AsyncIterable<Uint8Array>): void {
    if (!this.items.has(identity.hash)) this.items.set(identity.hash, { identity, open });
  }

  /** A large blob already inside the source repository; true when it is streamed instead of staged. */
  deferStored(blob: BlobReference, source: RepositoryBackend, signal?: AbortSignal): boolean {
    if (blob.length < this.minBytes) return false;
    if (!this.items.has(blob.hash)) this.items.set(blob.hash, { identity: blob, open: () => readFileChunks(source, blobPath(blob.hash), signal) });
    return true;
  }

  get size(): number { return this.items.size; }
  get totalBytes(): number { let total = 0; for (const item of this.items.values()) total += item.identity.length; return total; }

  /** Recovery proof keys: the staging may reference these blobs before the archive holds them. */
  proofKeys(): Set<string> { return new Set([...this.items.values()].map(item => `${item.identity.hash}:${item.identity.length}`)); }

  /** Archive entries for every streamed original whose path the staging does not already hold. */
  *entries(skip: ReadonlySet<string>, onBytes?: (bytes: number) => void): Generator<SizedArchiveEntry> {
    for (const { identity, open } of this.items.values()) {
      const path = blobPath(identity.hash);
      if (skip.has(path)) continue;
      yield { path, length: identity.length, open: () => verified(identity, open(), onBytes) };
    }
  }
}

async function* verified(identity: BlobReference, chunks: AsyncIterable<Uint8Array>, onBytes?: (bytes: number) => void): AsyncGenerator<Uint8Array> {
  const hash = new StreamHash(); let length = 0;
  for await (const chunk of chunks) {
    length += chunk.length;
    if (length > identity.length) throw new RepositoryError('conflict', 'An original grew while it was archived');
    hash.update(chunk); onBytes?.(chunk.length); yield chunk;
  }
  if (length !== identity.length || hash.digest() !== identity.hash) throw new RepositoryError('conflict', 'An original changed while it was archived; export again');
}
