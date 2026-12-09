// @vitest-environment node
import { Blob } from 'node:buffer';
import { describe, expect, it } from 'vitest';
import type { EntityDTO, RepositoryBackend, RepositoryDescriptor, RepositoryOwner, RepositoryRecord } from '../../src/services/project/repository/contracts';
import { RepositoryError } from '../../src/services/project/repository/contracts';
import { canonicalBytes, hashBytes } from '../../src/services/project/repository/segments/canonical';
import { blobPath, storeBlob, verifyBlob } from '../../src/services/project/repository/persistence/blobStorage';
import { RecordTransplant } from '../../src/services/project/repository/archive/recordTransplant';
import { exportRepositoryArchive, restoreRepositoryArchive } from '../../src/services/project/repository/archive/archiveTransport';
import { StreamedOriginals } from '../../src/services/project/repository/archive/streamedOriginals';
import type { ArchiveSource } from '../../src/services/project/repository/archive/archiveManifest';

// Gather → Export as ZIP: large originals go from their source straight into the archive. The export
// staging (browser storage) must never hold them, and the restored project must verify them.

const owner: RepositoryOwner = { writerEpoch: 'test-owner', assertOwned() {}, async release() {} };
const descriptor: RepositoryDescriptor = { format: 'masterselects-repository', formatVersion: 1, repositoryId: 'source-repository', lineageId: 'lineage', requiredReaderCapabilities: [], requiredWriterCapabilities: [] };
function memory(locationId: string) {
  const files = new Map<string, Uint8Array>();
  const collect = async (chunks: AsyncIterable<Uint8Array>) => new Uint8Array(await new Blob(await (async () => { const parts: Uint8Array[] = []; for await (const part of chunks) parts.push(part.slice()); return parts; })()).arrayBuffer());
  const backend: RepositoryBackend = { locationId, capabilities: { rangeReads: true, immutableWrites: true, replaceViewSlots: true, ownership: true, durability: 'stream-close' },
    async acquireOwner() { return owner; },
    async list(prefix, cursor, limit = 128) { const names = [...files.keys()].filter(path => path.startsWith(prefix) && (!cursor || path > cursor)).toSorted(); const paths = names.slice(0, limit); return { paths, nextCursor: names.length > limit ? paths.at(-1)! : null }; },
    async read(path, offset = 0, length) { const bytes = files.get(path); if (!bytes) throw new RepositoryError('io', 'Missing test file'); return bytes.slice(offset, length === undefined ? undefined : offset + length); },
    async stat(path) { return files.has(path) ? { length: files.get(path)!.length } : null; },
    async writeNew(path, chunks, signal) { signal?.throwIfAborted(); if (files.has(path)) throw new RepositoryError('conflict', 'Existing immutable file'); files.set(path, await collect(chunks)); },
    async replaceViewSlot(path, chunks) { files.set(path, await collect(chunks)); },
    async removeUnpublished(path) { files.delete(path); },
  };
  return { backend, files };
}
async function* chunks(bytes: Uint8Array, size = 64 * 1024) { for (let offset = 0; offset < bytes.length; offset += size) yield bytes.subarray(offset, offset + size); }
const pattern = (length: number, seed: number) => Uint8Array.from({ length }, (_, index) => (index * 17 + seed) % 253);

/** A project with one embedded original (a blob of the media record) and one linked original outside it. */
async function project() {
  const source = memory('source'); source.files.set('project.msrepo.json', canonicalBytes(descriptor));
  const embedded = pattern(300_000, 1); const embeddedId = { hash: await hashBytes(embedded), length: embedded.length };
  await storeBlob(source.backend, owner, embeddedId, chunks(embedded));
  const linked = pattern(200_000, 9); const linkedId = { hash: await hashBytes(linked), length: linked.length };
  const transport = new RecordTransplant(source.backend, source.backend, descriptor, owner);
  const embeddedMedia: EntityDTO = { type: 'media-aggregate', schemaVersion: 1, value: { id: 'embedded' }, references: [], blobs: [embeddedId] };
  const linkedMedia: EntityDTO = { type: 'media-aggregate', schemaVersion: 1, value: { id: 'linked', $sourceIdentity: { identityStatus: 'verified', algorithm: 'sha256', contentHash: linkedId.hash, byteLength: linkedId.length } }, references: [], blobs: [] };
  const a = await transport.add({ kind: 'object', schemaVersion: 1, payload: embeddedMedia as never, references: [], blobs: [embeddedId] });
  const b = await transport.add({ kind: 'object', schemaVersion: 1, payload: linkedMedia as never, references: [], blobs: [] });
  const revision = await transport.add({ kind: 'revision', schemaVersion: 1, payload: { revisionId: 'r1', transactionId: 't1', parent: null, parentRevisionId: null, label: 'Initial', source: 'user', createdAt: 1, changes: [{ entityKey: 'media:embedded', before: null, after: a }, { entityKey: 'media:linked', before: null, after: b }] } as never, references: [a, b], blobs: [] });
  const pin = await transport.finish({ content: revision });
  return { source, pin, revision, embedded, embeddedId, linked, linkedId };
}
function resolver(bytes: Uint8Array, identity: { hash: string; length: number }, open = () => chunks(bytes)) {
  return async function* (record: RepositoryRecord): AsyncGenerator<ArchiveSource> {
    const value = (record.payload as unknown as EntityDTO).value as { id?: string };
    if (record.kind === 'object' && value?.id === 'linked') yield { sourceId: identity.hash, identity, chunks: open(), open };
  };
}
function sink() {
  const parts: Uint8Array[] = []; let length = 0;
  return { parts, write: async (chunk: Uint8Array) => { parts.push(chunk.slice()); length += chunk.length; },
    patch: async (position: number, bytes: Uint8Array) => {
      let offset = 0;
      for (const part of parts) { if (position < offset + part.length) { part.set(bytes, position - offset); return; } offset += part.length; }
      throw new Error(`patch outside ${length}`);
    } };
}

describe('gather: originals streamed straight into the archive', () => {
  it('keeps large originals out of the staging and restores a project that verifies them', async () => {
    const fixture = await project(); const staging = memory('staging'); const out = sink();
    const streamed = new StreamedOriginals(100_000);
    const manifest = await exportRepositoryArchive(fixture.source.backend, descriptor, fixture.pin, staging.backend, owner, {
      targetRepositoryId: 'archive', history: { kind: 'current', revision: fixture.revision }, journals: 'none', workspace: [], media: 'self-contained',
      resolveSources: resolver(fixture.linked, fixture.linkedId), streamOriginals: streamed,
    }, out);
    expect(streamed.size).toBe(2);
    expect(staging.files.has(blobPath(fixture.embeddedId.hash))).toBe(false);
    expect(staging.files.has(blobPath(fixture.linkedId.hash))).toBe(false);
    const zip = new Uint8Array(await new Blob(out.parts).arrayBuffer());
    expect(new TextDecoder().decode(zip.subarray(30, 30 + 'archive-manifest.json'.length))).toBe('archive-manifest.json');
    const restored = memory('restored');
    await restoreRepositoryArchive(chunks(zip, 256 * 1024), restored.backend, owner);
    await verifyBlob(restored.backend, fixture.embeddedId);
    await verifyBlob(restored.backend, fixture.linkedId);
    expect(manifest.selfContained).toBe(true);
  });

  it('records missing originals in the manifest and still writes an archive that opens', async () => {
    const fixture = await project(); const staging = memory('staging'); const out = sink();
    const manifest = await exportRepositoryArchive(fixture.source.backend, descriptor, fixture.pin, staging.backend, owner, {
      targetRepositoryId: 'archive', history: { kind: 'current', revision: fixture.revision }, journals: 'none', workspace: [], media: 'self-contained',
      resolveSources: async function* () {}, streamOriginals: new StreamedOriginals(100_000), missingOriginals: [{ id: 'linked', name: 'clip.mov', reason: 'Not reachable' }],
    }, out);
    expect(manifest.selfContained).toBe(false);
    expect(manifest.missingOriginals).toEqual([{ id: 'linked', name: 'clip.mov', reason: 'Not reachable' }]);
    const restored = memory('restored');
    await restoreRepositoryArchive(chunks(new Uint8Array(await new Blob(out.parts).arrayBuffer()), 256 * 1024), restored.backend, owner);
    await verifyBlob(restored.backend, fixture.embeddedId);
  });

  it('fails the export when an original changes while it is written', async () => {
    const fixture = await project(); const staging = memory('staging');
    const tampered = fixture.linked.slice(); tampered[10] ^= 0xff;
    await expect(exportRepositoryArchive(fixture.source.backend, descriptor, fixture.pin, staging.backend, owner, {
      targetRepositoryId: 'archive', history: { kind: 'current', revision: fixture.revision }, journals: 'none', workspace: [], media: 'self-contained',
      resolveSources: resolver(fixture.linked, fixture.linkedId, () => chunks(tampered)), streamOriginals: new StreamedOriginals(100_000),
    }, sink())).rejects.toMatchObject({ code: 'conflict' });
  });

  it('still copies small originals through the staging like before', async () => {
    const fixture = await project(); const staging = memory('staging');
    const streamed = new StreamedOriginals(1_000_000);
    await exportRepositoryArchive(fixture.source.backend, descriptor, fixture.pin, staging.backend, owner, {
      targetRepositoryId: 'archive', history: { kind: 'current', revision: fixture.revision }, journals: 'none', workspace: [], media: 'self-contained',
      resolveSources: resolver(fixture.linked, fixture.linkedId), streamOriginals: streamed,
    }, sink());
    expect(staging.files.has(blobPath(fixture.embeddedId.hash))).toBe(true);
    expect(streamed.size).toBe(1);
  });
});
