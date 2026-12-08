// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { RepositoryError, type EntityDTO, type RepositoryBackend, type RepositoryDescriptor, type RepositoryOwner } from '../../src/services/project/repository/contracts';
import { readJson } from '../../src/services/project/repository/archive/streamIO';
import { backupRepository } from '../../src/services/project/repository/archive/repositoryBackup';
import { RecordTransplant } from '../../src/services/project/repository/archive/recordTransplant';
import { isLegacyProjectBackend } from '../../src/services/project/repository/lifecycle/legacyImportPreparation';
import { storeBlob } from '../../src/services/project/repository/persistence/blobStorage';
import { DESCRIPTOR_PATH, hasDescriptor, readDescriptor, requireCapability } from '../../src/services/project/repository/persistence/descriptorFile';
import { canonicalBytes, hashBytes } from '../../src/services/project/repository/segments/canonical';

const owner: RepositoryOwner = { writerEpoch: 'test-owner', assertOwned() {}, async release() {} };
const descriptor: RepositoryDescriptor = { format: 'masterselects-repository', formatVersion: 1, repositoryId: 'source-repository', lineageId: 'shared-lineage', requiredReaderCapabilities: [], requiredWriterCapabilities: [] };
function memory(locationId: string) {
  const files = new Map<string, Uint8Array>(); const writes: string[] = [];
  const collect = async (chunks: AsyncIterable<Uint8Array>) => {
    const parts: Uint8Array[] = []; let size = 0; for await (const part of chunks) { parts.push(part); size += part.length; }
    const result = new Uint8Array(size); let offset = 0; for (const part of parts) { result.set(part, offset); offset += part.length; } return result;
  };
  const backend: RepositoryBackend = { locationId, capabilities: { rangeReads: true, immutableWrites: true, replaceViewSlots: true, ownership: true, durability: 'stream-close' },
    async acquireOwner() { return owner; },
    async list(prefix, cursor, limit = 128) { const names = [...files.keys()].filter(path => path.startsWith(prefix) && (!cursor || path > cursor)).toSorted(); const paths = names.slice(0, limit); return { paths, nextCursor: names.length > limit ? paths.at(-1)! : null }; },
    async read(path, offset = 0, length) { const bytes = files.get(path); if (!bytes) throw new RepositoryError('io', 'Missing test file'); return bytes.slice(offset, length === undefined ? undefined : offset + length); },
    async stat(path) { return files.has(path) ? { length: files.get(path)!.length } : null; },
    async writeNew(path, chunks, signal) { signal?.throwIfAborted(); if (files.has(path)) throw new RepositoryError('conflict', 'Existing immutable file'); files.set(path, await collect(chunks)); writes.push(path); },
    async replaceViewSlot(path, chunks) { files.set(path, await collect(chunks)); writes.push(path); },
    async removeUnpublished(path) { files.delete(path); },
  };
  return { backend, files, writes };
}
async function* chunks(bytes: Uint8Array, size = 137) { for (let offset = 0; offset < bytes.length; offset += size) yield bytes.subarray(offset, offset + size); }
async function fixture() {
  const source = memory('source'); source.files.set('project.msrepo.json', canonicalBytes(descriptor));
  const binary = new TextEncoder().encode('original immutable artifact bytes'); const identity = { hash: await hashBytes(binary), length: binary.length };
  await storeBlob(source.backend, owner, identity, chunks(binary));
  const transport = new RecordTransplant(source.backend, source.backend, descriptor, owner);
  const entity: EntityDTO = { type: 'fixture', schemaVersion: 1, value: { edited: true }, references: [], blobs: [identity] };
  const reference = await transport.add({ kind: 'object', schemaVersion: 1, payload: entity as never, references: [], blobs: [identity] });
  const revision = await transport.add({ kind: 'revision', schemaVersion: 1, payload: { revisionId: 'initial', transactionId: 'initial-tx', parent: null, parentRevisionId: null, label: 'Initial', source: 'user', createdAt: 1, changes: [{ entityKey: 'fixture', before: null, after: reference }] } as never, references: [reference], blobs: [] });
  const pin = await transport.finish({ content: revision }); return { ...source, identity, entity, revision, pin };
}

const shared = { ...descriptor, requiredReaderCapabilities: ['shared-v1'] };
const copyOf = (files: Map<string, Uint8Array>) => [...files.keys()].find(path => path.includes('/descriptor/'))!;
/** Like a folder provider that writes in place: the writer dies after `bytes` of the given file. */
function dieDuring(backend: RepositoryBackend, files: Map<string, Uint8Array>, target: 'copy' | 'descriptor', bytes: number): RepositoryBackend {
  const torn = async (path: string, chunks: AsyncIterable<Uint8Array>) => { for await (const chunk of chunks) files.set(path, chunk.slice(0, bytes)); throw new RepositoryError('io', 'Tab closed'); };
  return target === 'copy' ? { ...backend, writeNew: torn } : { ...backend, replaceViewSlot: torn };
}

describe('adding a required capability to project.msrepo.json', () => {
  it('opens again wherever the write of the descriptor stops', async () => {
    const length = canonicalBytes(shared).length;
    for (let bytes = 0; bytes <= length; bytes++) {
      const { backend, files } = await fixture();
      await expect(requireCapability(dieDuring(backend, files, 'descriptor', bytes), 'shared-v1')).rejects.toThrow('Tab closed');
      expect(await readDescriptor(backend)).toEqual({ descriptor: shared, damaged: bytes < length });
      await requireCapability(backend, 'shared-v1');
      expect(await readDescriptor(backend)).toEqual({ descriptor: shared, damaged: false });
    }
  });
  it('leaves the project unshared when it stops while the copy is written or right after', async () => {
    const before = canonicalBytes(descriptor);
    for (const bytes of [0, 1, 100, 10_000]) {
      const { backend, files } = await fixture();
      await expect(requireCapability(dieDuring(backend, files, 'copy', bytes), 'shared-v1')).rejects.toThrow('Tab closed');
      expect(files.get(DESCRIPTOR_PATH)).toEqual(before); expect(await readDescriptor(backend)).toEqual({ descriptor, damaged: false });
      await requireCapability(backend, 'shared-v1'); expect((await readDescriptor(backend))!.descriptor).toEqual(shared);
    }
  });
  it('never uses a damaged copy or one of another project', async () => {
    const { backend, files } = await fixture(); await requireCapability(backend, 'shared-v1');
    const path = copyOf(files), good = files.get(path)!; files.set(DESCRIPTOR_PATH, new Uint8Array());
    files.set(path, new TextEncoder().encode(new TextDecoder().decode(good).replace('shared-lineage', 'other-lineage')));
    await expect(readDescriptor(backend)).rejects.toMatchObject({ code: 'corrupt' });
    const foreign = { ...shared, repositoryId: 'another' };
    files.set(path, canonicalBytes({ descriptor: foreign, hash: await hashBytes(canonicalBytes(foreign)) }));
    await expect(readDescriptor(backend)).rejects.toMatchObject({ code: 'corrupt' });
    files.set(path, good); expect((await readDescriptor(backend))!.descriptor).toEqual(shared);
  });
  it('is not taken for an old project to convert when the descriptor is gone', async () => {
    const { backend, files } = await fixture(); files.set('project.json', new Uint8Array([1])); await requireCapability(backend, 'shared-v1');
    files.delete(DESCRIPTOR_PATH);
    expect(await hasDescriptor(backend)).toBe(true); expect(await isLegacyProjectBackend(backend)).toBe(false); expect(await readDescriptor(backend)).toEqual({ descriptor: shared, damaged: true });
  });
  it('lets an editor without this repair refuse a cut-off file (it reads with readJson before it writes)', async () => {
    const { backend, files, writes } = await fixture(); files.set(DESCRIPTOR_PATH, canonicalBytes(shared).slice(0, 40)); const count = writes.length;
    await expect(readJson(backend, DESCRIPTOR_PATH, 65536)).rejects.toMatchObject({ code: 'corrupt' }); expect(writes).toHaveLength(count);
  });
  it('keeps backing up into the same folder after the project was shared', async () => {
    const source = await fixture(), target = memory('backup');
    await backupRepository(source.backend, descriptor, source.pin, target.backend, owner, { views: [] });
    await backupRepository(source.backend, shared, source.pin, target.backend, owner, { views: [] });
    expect((await readDescriptor(target.backend))!.descriptor).toEqual(shared);
  });
});
