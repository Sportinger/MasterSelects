import { describe, expect, it } from 'vitest';
import { blobPath, storeBlob } from '../../src/services/project/repository/persistence/blobStorage';
import { hashBytes } from '../../src/services/project/repository/segments/canonical';
import { segmentPath } from '../../src/services/project/repository/segments/recordSegment';
import { RepositoryPersistence, type PublicationBatch } from '../../src/services/project/repository/persistence/RepositoryPersistence';
import { recoverRepository } from '../../src/services/project/repository/persistence/recovery';
import { RepositoryError, type BlobReference, type RepositoryBackend, type RepositoryDescriptor, type RepositoryOwner } from '../../src/services/project/repository/contracts';

// Production 3.4.3 (Safari, macOS): an artifact blob was written short at boot ("Write did not complete"), and the
// project then failed to open with "Missing or truncated blob". Decision (12-11): a derived artifact (thumbnail,
// waveform, analysis, proxy: anything its manifest marks reproducible) never makes a project unopenable; project
// data (commits, segments, descriptor) stays strict, and blobs a manifest marks required stay required.

const descriptor: RepositoryDescriptor = { format: 'masterselects-repository', formatVersion: 1, repositoryId: 'fixture', lineageId: 'fixture-lineage', requiredReaderCapabilities: [], requiredWriterCapabilities: [] };
const owner: RepositoryOwner = { writerEpoch: 'writer', assertOwned() {}, async release() {} };

function memoryBackend() {
  const files = new Map<string, Uint8Array>();
  const backend: RepositoryBackend = { locationId: 'fixture', capabilities: { rangeReads: true, immutableWrites: true, replaceViewSlots: true, ownership: true, durability: 'stream-close' },
    async acquireOwner() { return owner; }, async stat(path) { const file = files.get(path); return file ? { length: file.length } : null; },
    async read(path, offset = 0, length) { const bytes = files.get(path); if (!bytes) throw new RepositoryError('io', 'Missing file'); return bytes.slice(offset, length === undefined ? undefined : offset + length); },
    async list(prefix, cursor, limit = 128) { const names = [...files.keys()].filter(path => path.startsWith(prefix) && (!cursor || path > cursor)).toSorted(); return { paths: names.slice(0, limit), nextCursor: names.length > limit ? names[limit - 1] : null }; },
    async writeNew(path, chunks) {
      if (files.has(path)) throw new RepositoryError('conflict', 'Immutable destination');
      const parts: number[] = []; for await (const chunk of chunks) parts.push(...chunk); files.set(path, Uint8Array.from(parts));
    },
    async replaceViewSlot() {}, async removeUnpublished(path) { files.delete(path); },
  };
  return { backend, files };
}
const chunks = (bytes: Uint8Array) => (async function* () { yield bytes; })();

async function projectWithArtifact(retention: 'reproducible-cache' | 'required') {
  const { backend, files } = memoryBackend();
  const bytes = new TextEncoder().encode('waveform pyramid bytes of a clip');
  const blob: BlobReference = { hash: await hashBytes(bytes), length: bytes.length };
  await storeBlob(backend, owner, blob, chunks(bytes));
  const batch: PublicationBatch = { batchId: 'initial', firstOperation: 1, lastOperation: 1, heads: { content: 'root' }, records: [
    { id: 'manifest', build: () => ({ kind: 'metadata', schemaVersion: 1, payload: { type: 'artifact-manifest', manifest: { artifactId: 'a1', retention } } as never, references: [], blobs: [blob] }) },
    { id: 'entity', build: resolve => ({ kind: 'object', schemaVersion: 1, payload: { type: 'fixture', schemaVersion: 1, value: { clip: 'c1' }, references: [], blobs: [] } as never, references: [resolve('manifest')], blobs: [blob] }) },
    { id: 'root', build: resolve => ({ kind: 'revision', schemaVersion: 1, payload: { revisionId: 'initial', transactionId: 'initial', parent: null, parentRevisionId: null, label: 'Initial', source: 'test', createdAt: 1, changes: [{ entityKey: 'value', before: null, after: resolve('entity') }] } as never, references: [resolve('entity')], blobs: [] }) },
  ] };
  const published = await new RepositoryPersistence(backend, descriptor, owner, { sessionEpoch: 'first' }).publish(batch);
  const truncate = () => { const path = blobPath(blob.hash); files.set(path, files.get(path)!.slice(0, -4)); };
  return { backend, files, blob, bytes, published, truncate };
}

describe('derived artifacts never make a project unopenable', () => {
  it('a short reproducible artifact blob: the project opens at its head, and the artifact counts as absent', async () => {
    const project = await projectWithArtifact('reproducible-cache');
    project.truncate();
    const recovered = await recoverRepository(project.backend, descriptor);
    expect(recovered.head).toEqual(project.published.reference);
    expect(recovered.warnings).toEqual([]);
  });

  it('the same artifact stored again replaces the short leftover instead of failing with "Missing or truncated blob"', async () => {
    const project = await projectWithArtifact('reproducible-cache');
    project.truncate();
    await storeBlob(project.backend, owner, project.blob, chunks(project.bytes));
    expect(project.files.get(blobPath(project.blob.hash))?.length).toBe(project.bytes.length);
  });

  it('a short blob a manifest marks required still invalidates its commit, with a warning', async () => {
    const project = await projectWithArtifact('required');
    project.truncate();
    const recovered = await recoverRepository(project.backend, descriptor);
    expect(recovered.head).toBeNull();
    expect(recovered.warnings.some(warning => warning.includes('Incomplete publication'))).toBe(true);
  });

  it('a short segment is never opened silently wrong: the commit is not accepted and a warning names it', async () => {
    const project = await projectWithArtifact('reproducible-cache');
    const path = segmentPath(project.published.commit.segments[0].segmentId);
    project.files.set(path, project.files.get(path)!.slice(0, -1));
    const recovered = await recoverRepository(project.backend, descriptor);
    expect(recovered.head).toBeNull();
    expect(recovered.warnings.some(warning => warning.includes('Incomplete publication'))).toBe(true);
  });
});
