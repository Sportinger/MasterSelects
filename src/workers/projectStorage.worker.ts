import '../runtime/arrayCopySorting';
import { attestWritableRepositoryLocation, isRegisteredElsewhere } from '../services/project/repository/backends/repositoryLocationIdentity';
import { readCommit, commitPath } from '../services/project/repository/persistence/publication';
import { CommittedMetadataReader } from '../services/project/repository/index/CommittedMetadataReader';
import { hashSourceResumable } from '../services/project/repository/segments/sourceHashCheckpoints';
import { RepositoryJournalReader, createJournalIndexCache } from '../services/project/repository/journal/RepositoryJournalReader';
import { outdatedReaderError, SUPPORTED_READER_CAPABILITIES } from '../services/project/repository/outdatedReader';
import { storageDiagnosticContext } from '../services/project/repository/storageDiagnostics';
import { RepositoryError, toRepositoryError, type RepositoryBackend, type RepositoryDescriptor, type RepositoryOwner } from '../services/project/repository/contracts';
import { createFsaRepositoryBackend } from '../services/project/repository/backends/fsaBackend';
import { createOpfsRepositoryBackend } from '../services/project/repository/backends/opfsBackend';
import { adoptBrowserStorageKind } from '../services/project/core/browserStorageRoot';
import { createNativeRepositoryBackend } from '../services/project/repository/backends/nativeBackend';
import { RepositoryPersistence } from '../services/project/repository/persistence/RepositoryPersistence';
import { DESCRIPTOR_PATH, hasDescriptor, readDescriptor, replaceDescriptor, requireCapability } from '../services/project/repository/persistence/descriptorFile';
import { recoverRepository } from '../services/project/repository/persistence/recovery';
import { materializeProjection, materializeEntityReferences } from '../services/project/repository/persistence/projection';
import { draftPublication } from '../services/project/repository/persistence/draftPublication';
import { readRecord } from '../services/project/repository/segments/recordSegment';
import { canonicalBytes, canonicalJson } from '../services/project/repository/segments/canonical';
import { IndexedDBMetadataIndex } from '../services/project/repository/index/IndexedDBMetadataIndex';
import { WorkspaceViewStore } from '../services/project/repository/workspace/WorkspaceViewStore';
import { IncomingBlobTransfer } from '../services/project/repository/persistence/IncomingBlobTransfer';
import { blobPath, verifyBlob } from '../services/project/repository/persistence/blobStorage';
import { BLOB_FILE_CHUNK_BYTES, NATIVE_FILE_HASH_BYTES, createFileJobLimiter, hashBlobContent, readBlobChunks, throttleBlobReadProgress, type BlobReadProgress } from '../services/project/repository/persistence/blobFileSource';
import { createSessionBlobVerification } from '../services/project/repository/persistence/sessionBlobVerification';
import type { NativeCommandResponse, StorageCancel, StorageEnvelope, StorageRequest, StorageOpenResult, RepositoryOpenProgress } from '../services/project/repository/storageWorkerProtocol';
import type { OkResponse, RepositoryCommand } from '../services/nativeHelper/protocol';

const scope = self as unknown as { postMessage(message: unknown): void; onmessage: ((event: MessageEvent) => void) | null };
let epoch: string | null = null;
let backend: RepositoryBackend | null = null;
let owner: RepositoryOwner | null = null;
let persistence: RepositoryPersistence | null = null;
let index: IndexedDBMetadataIndex | null = null;
let views: WorkspaceViewStore | null = null;
let recovery: StorageOpenResult['recovery'] | null = null;
/** Background startup cache refresh (see view-flush); close() waits for it before releasing the writer. */
let opened: { descriptor: RepositoryDescriptor; workspaceId: string } | null = null;
let startupCacheJob: Promise<void> = Promise.resolve();
// Opening a project looks up one journal per entity; the index turns each lookup into a map read.
const journalIndex = createJournalIndexCache();
let hashingSources = 0;
let indexedReady = false;
let indexPhase: 'ready' | 'fallback' | 'rebuilding' = 'fallback';
let indexedRecords = 0;
let publicationTail: Promise<unknown> = Promise.resolve();
const requests = new Map<string, AbortController>();
const nativeRequests = new Map<string, { resolve: (value: OkResponse) => void; reject: (error: unknown) => void }>();
const transfers = new Map<string, { stream: IncomingBlobTransfer; done: Promise<void> }>();
/** Project media copies this worker stored this session: later checks only confirm their length (see the module). */
const sessionBlobs = createSessionBlobVerification(verifyBlob);
/** blob-hash and blob-store-file hold up to one whole-file buffer each: at most two at once, the rest wait. */
const fileJobs = createFileJobLimiter();

function openProgress(progress: RepositoryOpenProgress): void {
  scope.postMessage({ type: 'open-progress', sessionEpoch: epoch, progress });
}

async function nativeCommand(command: Omit<RepositoryCommand, 'id'>): Promise<OkResponse> {
  const requestId = crypto.randomUUID();
  return new Promise((resolve, reject) => {
    nativeRequests.set(requestId, { resolve, reject });
    scope.postMessage({ type: 'native-command', requestId, sessionEpoch: epoch, command });
  });
}
async function nativeBlob(path: string): Promise<Blob | null> {
  const requestId = crypto.randomUUID();
  const response = await new Promise<OkResponse>((resolve, reject) => {
    nativeRequests.set(requestId, { resolve, reject });
    scope.postMessage({ type: 'native-blob', requestId, sessionEpoch: epoch, path });
  });
  return response.blob instanceof Blob ? response.blob : null;
}
function queryState(options: { cursor?: string; offset?: number; limit: number; [key: string]: unknown }) {
  const { cursor: token, offset, limit: _limit, ...filters } = options;
  const query = canonicalJson(filters);
  let state = { query, offset: offset ?? 0, head: recovery?.head ?? null, indexCursor: undefined as string | undefined };
  if (token) {
    try { const parsed = JSON.parse(token);
      if (parsed.query !== query || !Number.isSafeInteger(parsed.offset) || parsed.offset < 0) throw new Error('query mismatch');
      state = parsed;
    } catch { throw new RepositoryError('corrupt', 'Invalid metadata continuation'); }
  }
  return state;
}
function fallback() { return new CommittedMetadataReader(requireBackend(), () => recovery?.head ?? null, records => { indexedRecords = records; }); }
function requireBackend(): RepositoryBackend { if (!backend) throw new RepositoryError('ownership', 'Storage worker has no open repository'); return backend; }
function requireWriter(): RepositoryPersistence { if (!persistence) throw new RepositoryError('ownership', 'Repository is read-only'); return persistence; }
async function close(): Promise<void> {
  for (const transfer of transfers.values()) transfer.stream.abort(new RepositoryError('cancelled', 'Project storage session closed'));
  await Promise.allSettled([...transfers.values()].map(value => value.done)); transfers.clear();
  if (views) await views.stop();
  await startupCacheJob; startupCacheJob = Promise.resolve();
  if (owner) await owner.release();
  index?.close(); index = null; owner = null; views = null; persistence = null; backend = null; recovery = null;
  journalIndex.head = null; journalIndex.entries = null; opened = null;
}
/** Opens the history for writing: validates it, then appends to it. */
async function recoverForWriting(descriptor: RepositoryDescriptor, signal: AbortSignal, report: typeof openProgress): Promise<StorageOpenResult['recovery']> {
  try { index = await IndexedDBMetadataIndex.open(descriptor.repositoryId, requireBackend().locationId); }
  catch { index = null; }
  let progressAt = 0, openingRecovery = true;
  indexedReady = index !== null; indexPhase = index ? 'rebuilding' : 'fallback';
  // Retain the disposable index. Recovery still validates authoritative bytes;
  // completed commit markers avoid rebuilding unchanged entries on every open.
  persistence = new RepositoryPersistence(requireBackend(), descriptor, owner!, { sessionEpoch: epoch!, index: indexedReady ? index ?? undefined : undefined,
    onIndexError: () => { indexedReady = false; indexPhase = 'fallback'; }, onIndexProgress: () => {
      indexedRecords++;
      if (openingRecovery && (performance.now() - progressAt >= 100 || indexedRecords === 1)) {
        progressAt = performance.now(); report({ phase: 'recovery', processedRecords: indexedRecords });
      }
    } });
  report({ phase: 'recovery', processedRecords: 0 });
  const recovered = await persistence.recover(signal);
  report({ phase: 'recovery', processedRecords: indexedRecords });
  openingRecovery = false;
  indexPhase = indexedReady ? 'ready' : 'fallback';
  // Pay a full history validation once: snapshot the confirmed state now instead of at the next
  // explicit save, so an unsaved close does not make every later open slow. No-op when current.
  startupCacheJob = persistence.saveStartupCache().catch(() => {});
  return recovered;
}
/** The tab that wrote this project is gone; this reading session goes on in its place. */
async function acquireWriter(signal: AbortSignal): Promise<StorageOpenResult | null> {
  const target = requireBackend();
  if (!opened) throw new RepositoryError('ownership', 'Storage worker has no open repository');
  const { descriptor, workspaceId } = opened;
  // A first attempt got this far and failed afterwards.
  if (owner && recovery) return { writable: true, writerEpoch: owner.writerEpoch, locationId: target.locationId, recovery };
  const acquired = await target.acquireOwner(descriptor.repositoryId, signal);
  if (!acquired) return null;
  const readingViews = views;
  try {
    if (await attestWritableRepositoryLocation(descriptor.repositoryId, target.locationId) !== 'same-location') { await acquired.release(); return null; }
    owner = acquired; journalIndex.head = null; journalIndex.entries = null; indexedRecords = 0;
    views = new WorkspaceViewStore(target, owner, descriptor.repositoryId, workspaceId);
    // The project stays open meanwhile, so there is no loading to report.
    recovery = await recoverForWriting(descriptor, signal, () => {});
    return { writable: true, writerEpoch: acquired.writerEpoch, locationId: target.locationId, recovery };
  } catch (error) { owner = null; persistence = null; views = readingViews; index?.close(); index = null; indexedReady = false; indexPhase = 'fallback'; await acquired.release().catch(() => {}); throw error; }
}
async function open(request: Extract<StorageRequest, { type: 'open' }>, signal: AbortSignal): Promise<StorageOpenResult> {
  if (backend) throw new RepositoryError('ownership', 'Close the previous worker repository before opening another');
  const descriptor = request.descriptor;
  if (descriptor.format !== 'masterselects-repository' || descriptor.formatVersion !== 1 || !descriptor.repositoryId || !descriptor.lineageId)
    throw new RepositoryError('unsupported', 'Unsupported repository descriptor');

  openProgress({ phase: 'opening' });
  if (request.browserStorage) adoptBrowserStorageKind(request.browserStorage);
  backend = request.location.kind === 'fsa' ? await createFsaRepositoryBackend(request.location.handle)
    : request.location.kind === 'opfs' ? await createOpfsRepositoryBackend(request.location.path, request.location.store)
    : await createNativeRepositoryBackend(request.location.path, { repositoryCommand: nativeCommand, readRepositoryBlob: nativeBlob });
  // Folders this session reads first (history) and writes first (segments, commits, this workspace's
  // views): resolved concurrently while the descriptor is checked, instead of one lookup each later.
  const sessionFolders = ['.masterselects/commits/', '.masterselects/segments/', `.masterselects/views/${encodeURIComponent(request.workspaceId)}/`];
  void backend.prepareDirectories?.(sessionFolders, false);
  try {

    // A missing file is written below: from the new descriptor, or from the checked copy this open was prepared with.
    const existing = await backend.stat(DESCRIPTOR_PATH), stored = existing ? await readDescriptor(backend, signal) : null;
    if (stored) {
      const actual = stored.descriptor;
      if (actual.format !== descriptor.format || actual.formatVersion !== 1 || actual.repositoryId !== descriptor.repositoryId || actual.lineageId !== descriptor.lineageId)
        throw new RepositoryError('conflict', 'Repository descriptor identity changed before opening');
      if (actual.requiredReaderCapabilities.some(value => !SUPPORTED_READER_CAPABILITIES.has(value))) throw outdatedReaderError();
    }

    owner = await backend.acquireOwner(descriptor.repositoryId, signal);

    let ownershipReason: 'needs-copy-restore' | 'location-registry-unavailable' | undefined;
    if (owner) {

      const attestation = await attestWritableRepositoryLocation(descriptor.repositoryId, backend.locationId);

      if (attestation !== 'same-location') { ownershipReason = attestation; await owner.release(); owner = null; }
      // A tab writes the project in another folder: it can neither hand over to this copy nor share its work with it.
    } else if (await isRegisteredElsewhere(descriptor.repositoryId, backend.locationId)) ownershipReason = 'needs-copy-restore';
    let ownedViews: WorkspaceViewStore | null = null;
    if (owner) {
      // The writer creates the folders its first save writes into anyway (a no-op lookup when they exist),
      // and starts the workspace view listing beside recovery (see WorkspaceViewStore.prefetch).
      void backend.prepareDirectories?.(sessionFolders, true);
      ownedViews = new WorkspaceViewStore(backend, owner, descriptor.repositoryId, request.workspaceId);
      ownedViews.prefetch();
    }
    let descriptorRepaired = false;
    if (!existing) {
      if (!owner) throw new RepositoryError('ownership', 'Creating a repository requires an exclusive writer');
      descriptorRepaired = descriptor.requiredReaderCapabilities.length > 0 && await hasDescriptor(backend);
      await backend.writeNew(DESCRIPTOR_PATH, (async function* () { yield canonicalBytes(descriptor); })(), signal);
    }
    if (owner && stored?.damaged) {
      // The checked copy is enough to work with, so a failed repair does not keep the project closed.
      try { await replaceDescriptor(backend, stored.descriptor, signal); descriptorRepaired = true; console.warn('[ProjectStorage] Damaged project.msrepo.json was restored from its checked copy'); }
      catch (error) { console.warn('[ProjectStorage] Damaged project.msrepo.json could not be restored; the checked copy is used', error); }
    }
    if (owner) {
      recovery = await recoverForWriting(descriptor, signal, openProgress);
      views = ownedViews ?? new WorkspaceViewStore(backend, owner, descriptor.repositoryId, request.workspaceId);
    } else {
      indexedReady = false; indexPhase = 'fallback';

      openProgress({ phase: 'recovery' });
      recovery = await recoverRepository(backend, descriptor, signal);

      views = new WorkspaceViewStore(backend, { writerEpoch: 'readonly', assertOwned() { throw new RepositoryError('ownership', 'Reader workspace cannot mutate shared views'); }, release: async () => {} }, descriptor.repositoryId, request.workspaceId);
      // A read-only tab never updates shared index metadata outside the owner.
    }
    if (ownershipReason === 'needs-copy-restore') recovery.warnings.push('Repository identity is registered at another location; use Copy/Restore to create an independent writer identity');
    else if (ownershipReason) recovery.warnings.push('Repository location identity registry is unavailable; opened read-only');

    opened = { descriptor, workspaceId: request.workspaceId };
    return { ...(descriptorRepaired ? { descriptorRepaired } : {}), ownershipReason, writable: owner !== null, writerEpoch: owner?.writerEpoch ?? null, locationId: backend.locationId, recovery };
  } catch (error) {
    await owner?.release().catch(() => {}); index?.close(); owner = null; index = null; backend = null; persistence = null;
    throw error;
  }
}
async function verifyIndexedRevision(item: import('../services/project/repository/contracts').RevisionMetadata, signal: AbortSignal): Promise<void> {
  const record = await readRecord(requireBackend(), item.reference, signal);
  const value = record.payload as unknown as import('../services/project/repository/contracts').RevisionPayload;
  if (record.kind !== 'revision' || value.revisionId !== item.revisionId || value.parentRevisionId !== item.parentRevisionId
    || value.label !== item.label || value.source !== item.source || value.createdAt !== item.createdAt) throw new RepositoryError('corrupt', 'Derived revision index disagrees with authoritative record');
  const attestation = await index?.getMetadata(`revision-publication:${item.revisionId}`) as { commitId?: string; hash?: string; operationSequence?: number } | null;
  if (!attestation?.commitId || !attestation.hash) throw new RepositoryError('corrupt', 'Derived revision index lacks publication proof');
  const publication = await readCommit(requireBackend(), commitPath(attestation.commitId), signal);
  if (publication.reference.hash !== attestation.hash || publication.commit.lastOperation !== item.operationSequence
    || attestation.operationSequence !== item.operationSequence || !publication.commit.segments.some(segment => segment.segmentId === item.reference.segmentId)) throw new RepositoryError('corrupt', 'Derived revision sequence is not authoritative');
}
async function execute(request: StorageRequest, signal: AbortSignal, onRead?: BlobReadProgress): Promise<unknown> {
  switch (request.type) {
    case 'open': return open(request, signal);
    case 'close': return close();
    case 'acquire-writer': return acquireWriter(signal);
    case 'publish': {
      const result = await requireWriter().publish(draftPublication(request.batch), signal);
      if (recovery) {
        recovery.head = result.reference; recovery.commit = result.commit; recovery.operationSequence = result.commit.lastOperation;
        Object.assign(recovery.heads, result.commit.heads);
        if (result.commit.checkpoints.length) recovery.checkpoints = result.commit.checkpoints;
      }
      return result;
    }
    case 'record': return readRecord(requireBackend(), request.reference, signal);
    case 'projection': return persistence ? persistence.materializeProjection(request.reference, request.generation, signal)
      : materializeProjection(requireBackend(), request.reference, recovery?.checkpoints ?? [], request.generation, signal);
    case 'projection-references': return materializeEntityReferences(requireBackend(), request.reference, recovery?.checkpoints ?? [], signal);
    case 'revision': {
      if (indexedReady && index) { try { const result = await index.getRevision(request.revisionId);
        if (result) { await verifyIndexedRevision(result, signal); return result; }
      } catch (error) { if (signal.aborted) throw error; indexedReady = false; indexPhase = 'fallback'; } }
      return fallback().getRevision(request.revisionId, signal);
    }
    case 'query': {
      const state = queryState(request.options);
      const pinned = { ...request.options, cursor: JSON.stringify(state), offset: undefined };
      if (indexedReady && state.head?.hash === recovery?.head?.hash && index && !(request.options.search && state.offset > 0)) { try {
        const page = await index.queryRevisions({ ...request.options, cursor: state.indexCursor, offset: state.indexCursor ? undefined : state.offset });
        for (const item of page.items) await verifyIndexedRevision(item, signal);
        return { ...page, offset: state.offset, nextCursor: page.nextCursor ? JSON.stringify({ ...state, offset: state.offset + page.items.length, indexCursor: page.nextCursor }) : null };
      } catch (error) { if (signal.aborted || error instanceof RepositoryError && ['budget', 'unsupported'].includes(error.code)) throw error; indexedReady = false; indexPhase = 'fallback'; } }
      return fallback().queryRevisions(pinned, signal);
    }
    case 'metadata': return fallback().getMetadata(request.key, signal);
    case 'metadata-query': {
      const state = queryState(request.options);
      const pinned = { ...request.options, cursor: JSON.stringify(state), offset: undefined };
      if (indexedReady && state.head?.hash === recovery?.head?.hash && index) { try {
        const page = await index.queryMetadata({ ...request.options, cursor: state.indexCursor, offset: state.indexCursor ? undefined : state.offset });
        for (const item of page.items) {
          const actual = await fallback().getMetadata(item.key, signal);
          if (canonicalJson(actual) !== canonicalJson(item.value)) throw new RepositoryError('corrupt', 'Derived metadata index disagrees with committed records');
        }
        return { ...page, offset: state.offset, nextCursor: page.nextCursor ? JSON.stringify({ ...state, offset: state.offset + page.items.length, indexCursor: page.nextCursor }) : null };
      } catch (error) { if (signal.aborted || error instanceof RepositoryError && error.code === 'budget') throw error; indexedReady = false; indexPhase = 'fallback'; } }
      return fallback().queryMetadata(pinned, signal);
    }
    case 'index-status': return { phase: indexPhase, scannedRecords: indexedRecords, writable: owner !== null };
    case 'view-read': {
      if (!views) throw new RepositoryError('ownership', 'Read-only views must use a separate local workspace');
      return views.read(request.key, request.previous);
    }
    case 'view-keys': {
      if (!views) throw new RepositoryError('ownership', 'Read-only views must use a separate local workspace');
      return views.keys();
    }
    case 'view-update': {
      if (!views || !owner) throw new RepositoryError('ownership', 'Repository views are read-only');
      return views.update(request.key, request.value);
    }
    case 'view-flush': {
      // The startup cache is a disposable, locally attested shortcut for the next open, never part of what
      // a save confirms: the save point is reached once the commits and views above are durable. Writing
      // it (a stat per history file plus a slot write) therefore runs after the save has returned, still
      // serialized with publications by RepositoryPersistence; close() waits for it.
      if (owner) { await views?.flush(request.views); if (persistence) startupCacheJob = persistence.saveStartupCache().catch(() => {}); }
      return;
    }
    case 'hash-source': {
      requireBackend();
      if (!(request.blob instanceof Blob)) throw new RepositoryError('corrupt', 'Source verification requires a Blob');
      if (hashingSources >= 2) throw new RepositoryError('budget', 'Source verification queue is full');
      hashingSources++;
      try {
        // Native SHA-256 is ~40x faster; bounded originals are read whole, larger ones keep the streaming hash.
        if (request.blob.size <= 512 * 1024 * 1024) {
          const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', await request.blob.arrayBuffer()));
          signal.throwIfAborted();
          return { hash: 'sha256:' + Array.from(digest, value => value.toString(16).padStart(2, '0')).join(''), length: request.blob.size };
        }
        // Large originals resume an interrupted run (reload, project switch) instead of starting at byte 0.
        const { hash } = await hashSourceResumable(request.blob, signal, onRead, undefined, request.checkpointScope);
        return { hash, length: request.blob.size };
      } finally { hashingSources--; }
    }
    case 'absent-blobs': {
      const absent: string[] = [];
      for (const reference of request.references) if ((await requireBackend().stat(blobPath(reference.hash)))?.length !== reference.length) absent.push(reference.hash);
      return absent;
    }
    case 'verify-blob': return sessionBlobs.verify(requireBackend(), request.reference, signal);
    case 'blob-hash': {
      if (!(request.blob instanceof Blob)) throw new RepositoryError('corrupt', 'Blob hashing requires a Blob');
      const blob = request.blob;
      return fileJobs.run(async () => ({ hash: await hashBlobContent(blob, signal, NATIVE_FILE_HASH_BYTES, onRead), length: blob.size }), signal);
    }
    case 'blob-store-file': {
      if (!(request.blob instanceof Blob) || request.blob.size !== request.reference.length) throw new RepositoryError('corrupt', 'Stored file does not match its declared length');
      const { blob, reference, confirm } = request;
      return fileJobs.run(async () => {
        const backend = requireBackend();
        if (await backend.stat(blobPath(reference.hash))) { await sessionBlobs.verify(backend, reference, signal); return; }
        // One pass over the file: hashed (native up to 64 MB, streamed above) and written in 4 MB slices. A
        // project media copy ('length') is confirmed by its stored length and trusted for this session; every
        // other artifact is read back and re-hashed (see storeBlob).
        await requireWriter().storeBlob(reference, readBlobChunks(blob, signal, BLOB_FILE_CHUNK_BYTES, onRead), signal, { verifyWritten: confirm === 'length' ? 'length' : 'read-back' });
        if (confirm === 'length') sessionBlobs.remember(backend, reference);
      }, signal);
    }
    case 'blob-read': {
      const backend = requireBackend();
      const path = blobPath(request.reference.hash);
      if (!await backend.stat(path)) return null;
      await sessionBlobs.verify(backend, request.reference, signal);
      if (backend.readBlob) {
        const blob = await backend.readBlob(path, signal);
        if (!blob || blob.size !== request.reference.length) throw new RepositoryError('corrupt', 'Required repository blob is missing');
        return blob.slice(0, blob.size, request.mimeType ?? blob.type);
      }
      if (request.reference.length > 32 * 1024 * 1024) throw new RepositoryError('budget', 'Large artifact requires file-backed Blob access');
      const parts: BlobPart[] = [];
      for (let offset = 0; offset < request.reference.length; offset += 256 * 1024) {
        signal.throwIfAborted();
        const part = await backend.read(path, offset, Math.min(256 * 1024, request.reference.length - offset), signal);
        parts.push(part.slice().buffer as ArrayBuffer);
      }
      return new Blob(parts, { type: request.mimeType });
    }
    case 'blob-range': {
      if (!Number.isSafeInteger(request.offset) || !Number.isSafeInteger(request.length) || request.offset < 0
        || request.length < 0 || request.length > 256 * 1024 || request.offset + request.length > request.reference.length)
        throw new RepositoryError('budget', 'Invalid artifact range');
      return requireBackend().read(blobPath(request.reference.hash), request.offset, request.length, signal);
    }
    case 'journal-entry': return new RepositoryJournalReader({ getHead: () => recovery?.heads.journal ?? null, index: journalIndex,
      readRecord: reference => readRecord(requireBackend(), reference, signal) }).latestEntry(request.id, signal);
    case 'require-capability': {
      requireWriter();
      const target = requireBackend();
      try { await requireCapability(target, request.capability, signal); }
      catch (error) {
        if (target.locationId.startsWith('native:') && String(error).includes('Only inactive view slots')) throw new RepositoryError('unsupported', 'Update the Native Helper to share projects stored through it.');
        throw error;
      }
      return null;
    }
    case 'journal-read': return new RepositoryJournalReader({ getHead: () => recovery?.heads.journal ?? null, index: journalIndex,
      readRecord: reference => readRecord(requireBackend(), reference, signal) }).latest(request.id, signal);
    case 'journal-page': return new RepositoryJournalReader({ getHead: () => recovery?.heads.journal ?? null,
      readRecord: reference => readRecord(requireBackend(), reference, signal) }).page(request.cursor, request.limit ?? 128, signal);
    case 'blob-start': {
      if (await requireBackend().stat(blobPath(request.reference.hash))) {
        await sessionBlobs.verify(requireBackend(), request.reference, signal); return { skip: true };
      }
      if (transfers.size >= 4 || transfers.has(request.transferId)) throw new RepositoryError('budget', 'Too many concurrent repository blob transfers');
      const stream = new IncomingBlobTransfer();
      const done = requireWriter().storeBlob(request.reference, stream.chunks, signal);
      done.catch(error => stream.abort(error));
      transfers.set(request.transferId, { stream, done }); return { skip: false };
    }
    case 'blob-chunk': {
      const transfer = transfers.get(request.transferId);
      if (!transfer) throw new RepositoryError('ownership', 'Blob transfer is no longer owned');
      return transfer.stream.push(request.offset, request.bytes);
    }
    case 'blob-finish': {
      const transfer = transfers.get(request.transferId);
      if (!transfer) throw new RepositoryError('ownership', 'Blob transfer is no longer owned');
      transfer.stream.finish();
      try { await transfer.done; } finally { transfers.delete(request.transferId); }
      return;
    }
    case 'blob-abort': {
      const transfer = transfers.get(request.transferId);
      if (transfer) {
        transfer.stream.abort(new RepositoryError('cancelled', 'Blob transfer cancelled'));
        await transfer.done.catch(() => {}); transfers.delete(request.transferId);
      }
      return;
    }
  }
}
scope.onmessage = event => {
  const message = event.data as StorageEnvelope | StorageCancel | NativeCommandResponse;
  if ('type' in message && message.type === 'native-response') {
    if (message.sessionEpoch !== epoch) return;
    const pending = nativeRequests.get(message.requestId); nativeRequests.delete(message.requestId);
    if (message.error || !message.data) pending?.reject(new RepositoryError('io', message.error ?? 'Native helper returned no response'));
    else pending?.resolve(message.data);
    return;
  }
  if ('type' in message && message.type === 'cancel') { if (message.sessionEpoch === epoch) requests.get(message.requestId)?.abort(); return; }
  const envelope = message as StorageEnvelope;
  if (envelope.request.type === 'open' && epoch === null) epoch = envelope.sessionEpoch;
  const controller = new AbortController(); requests.set(envelope.requestId, controller);
  void (async () => {
    try {
      if (envelope.sessionEpoch !== epoch) throw new RepositoryError('ownership', 'Stale storage worker request epoch');
      const serial = ['open', 'acquire-writer', 'publish', 'close'].includes(envelope.request.type);
      if (envelope.request.type === 'close') {
        for (const transfer of transfers.values()) transfer.stream.abort(new RepositoryError('cancelled', 'Storage session closing'));
        for (const [id, request] of requests) if (id !== envelope.requestId) request.abort();
      }
      // Whole-file jobs report how far they read, so a long media copy shows progress in the tab.
      const onRead = envelope.request.type === 'blob-hash' || envelope.request.type === 'blob-store-file' || envelope.request.type === 'hash-source'
        ? throttleBlobReadProgress(bytes => scope.postMessage({ type: 'request-progress', requestId: envelope.requestId, sessionEpoch: epoch, bytes }))
        : undefined;
      const run = serial ? publicationTail.catch(() => {}).then(() => execute(envelope.request, controller.signal)) : execute(envelope.request, controller.signal, onRead);
      if (serial) publicationTail = run;
      const data = await run;
      scope.postMessage({ requestId: envelope.requestId, sessionEpoch: epoch, ok: true, data });
    } catch (error) {
      // Access withdrawn by the browser must reach the tab as `access`, not as a generic I/O failure.
      const failure = toRepositoryError(error);
      const context = { ...storageDiagnosticContext(failure), request: envelope.request.type };
      scope.postMessage({ requestId: envelope.requestId, sessionEpoch: envelope.sessionEpoch, ok: false, error: { code: failure.code, message: failure.message, context } });
    } finally { requests.delete(envelope.requestId); }
  })();
};
