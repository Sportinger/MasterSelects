// @vitest-environment node
import { createHash } from 'node:crypto';
import { expect, it, vi } from 'vitest';
import { calculateFileHash } from '../../src/stores/mediaStore/helpers/fileHashHelpers';
import { fingerprintMatches, isolateLegacyMedia, scopeSample } from '../../src/stores/mediaStore/helpers/mediaFingerprint';
import { originalVerifier } from '../../src/services/project/originalVerification';
import type { RepositorySession } from '../../src/services/project/repository/RepositorySession';

import { findImportedSource } from '../../src/stores/mediaStore/slices/fileImport/importIdentity';
import type { MediaFile } from '../../src/stores/mediaStore/types';
vi.mock('../../src/services/project/repository/transaction/editorMutationRuntime', () => ({ getEditorRepositorySession: () => null }));

const handles = new Map<string, FileSystemFileHandle>();
vi.mock('../../src/services/projectDB', () => ({
  projectDB: {
    getStoredHandle: async (key: string) => handles.get(key),
    storeHandle: async (key: string, handle: FileSystemFileHandle) => handles.set(key, handle),
  },
}));

const MiB = 1024 * 1024;
function take(size: number, offset: number, value: number) {
  const bytes = new Uint8Array(size);
  bytes[offset] = value;
  return new File([bytes], 'take.wav', { lastModified: 123 });
}

it('separates same-length takes with more than 2 MiB of shared silence', async () => {
  const a = take(4 * MiB, 3 * MiB, 1);
  const b = take(a.size, 3 * MiB, 2);
  const legacy = await calculateFileHash(a, true);
  expect(legacy).toBe(await calculateFileHash(b, true));
  const key = await calculateFileHash(a);
  expect(key).toBe('full-' + createHash('sha256').update(new Uint8Array(await a.arrayBuffer())).digest('hex'));
  expect(key).not.toBe(await calculateFileHash(b));
  const old = { id: 'a', fileHash: legacy, fileSize: a.size, audioProxyStorageKey: legacy, hasProxy: true, hasAudioProxy: true };
  const migrated = isolateLegacyMedia(old);
  expect(migrated).toMatchObject({ hasProxy: false, hasAudioProxy: false, audioProxyStorageKey: migrated.fileHash });
  expect(migrated.fileHash).not.toBe(legacy);
  expect(migrated.fileHash).not.toBe(isolateLegacyMedia({ ...old, id: 'b' }).fileHash);
  expect(fingerprintMatches(migrated.fileHash, legacy)).toBe(true);
  expect(isolateLegacyMedia(migrated)).toBe(migrated);
});

it('isolates even identical samples and checks the full proof on a different physical handle', async () => {
  const a = take(10 * MiB, MiB, 1);
  const b = take(a.size, MiB, 2);
  const sample = await calculateFileHash(a);
  expect(sample).toBe(await calculateFileHash(b));
  const first = scopeSample(sample);
  expect(first).not.toBe(scopeSample(sample));
  expect(fingerprintMatches(first, sample)).toBe(true);
  const digest = async (file: File) => 'sha256:' + createHash('sha256').update(new Uint8Array(await file.arrayBuffer())).digest('hex');
  const hashBlob = vi.fn(digest);
  const check = originalVerifier({ client: { hashBlob } } as unknown as RepositorySession, { hash: await digest(a), length: a.size });
  const handle = { kind: 'file', isSameEntry: async (other: unknown) => other === handle } as FileSystemFileHandle;
  expect(await check(a, handle)).toBe(true);
  expect(await check(a, handle)).toBe(true);
  expect(hashBlob).toHaveBeenCalledTimes(1);
  expect(await check(b, { ...handle, isSameEntry: async () => false })).toBe(false);
  expect(hashBlob).toHaveBeenCalledTimes(2);
});

it('checks all same-name candidates and never repairs from name and size alone', async () => {
  const a = take(16, 8, 1);
  const b = take(16, 8, 2);
  const missing = { id: 'missing', name: a.name, fileSize: a.size } as MediaFile;
  const first = { ...missing, id: 'a', file: a };
  const second = { ...missing, id: 'b', file: b };
  expect(await findImportedSource(() => [missing, first], b)).toBeUndefined();
  expect(await findImportedSource(() => [first, second], take(16, 8, 2))).toBe(second);
});
