import type { BlobReference, CommitManifest, JsonValue, MetadataPage, RecordReference, RepositoryDescriptor, RepositoryErrorCode, RepositoryProjection, RepositoryRecord, RevisionMetadata } from './contracts';
import type { PublicationResult, RecoveryResult } from './persistence/RepositoryPersistence';
import type { RepositoryCommand, OkResponse } from '../../nativeHelper/protocol';
import type { BrowserStorageKind } from '../core/browserStorageRoot';

export type RepositoryLocation =
  | { kind: 'fsa'; handle: FileSystemDirectoryHandle }
  /** Browser-local; `store` pins OPFS or the IndexedDB fallback, otherwise the tab's choice applies. */
  | { kind: 'opfs'; path: string; store?: BrowserStorageKind }
  | { kind: 'native'; path: string };
export interface DraftRecord {
  id: string; kind: RepositoryRecord['kind']; schemaVersion: 1;
  /** {$record: localId} placeholders are resolved in topological order. */
  payload: JsonValue; references: (RecordReference | string)[]; blobs: BlobReference[];
}
export interface DraftPublication {
  batchId: string; firstOperation: number; lastOperation: number; records: DraftRecord[];
  heads: Record<string, RecordReference | string>; checkpoints?: (RecordReference | string)[];
}
export type StorageRequest =
  /** `browserStorage` carries the editor's OPFS-or-fallback choice so the worker opens the same store. */
  | { type: 'open'; location: RepositoryLocation; descriptor: RepositoryDescriptor; workspaceId: string; browserStorage?: BrowserStorageKind }
  /** A reading session becomes the writer. Null while another one still is. */
  | { type: 'acquire-writer' }
  | { type: 'publish'; batch: DraftPublication }
  | { type: 'projection'; reference: RecordReference; generation: number }
  | { type: 'projection-references'; reference: RecordReference }
  | { type: 'record'; reference: RecordReference }
  | { type: 'revision'; revisionId: string }
  | { type: 'query'; options: { parentRevisionId?: string | null; search?: string; cursor?: string; offset?: number; limit: number; direction?: 'asc' | 'desc' } }
  | { type: 'metadata-query'; options: { prefix: string; cursor?: string; offset?: number; limit: number; direction?: 'asc' | 'desc' } }
  | { type: 'metadata'; key: string }
  | { type: 'view-read'; key: string; previous?: boolean }
  | { type: 'view-keys' }
  | { type: 'view-update'; key: string; value: JsonValue }
  | { type: 'view-flush'; views: Record<string, number> }
  | { type: 'hash-source'; blob: Blob; checkpointScope: string }
  | { type: 'index-status' }
  | { type: 'verify-blob'; reference: BlobReference }
  /** Which of these blobs are not stored here. Checks presence and length, not content. */
  | { type: 'absent-blobs'; references: BlobReference[] }
  | { type: 'blob-read'; reference: BlobReference; mimeType?: string }
  | { type: 'blob-range'; reference: BlobReference; offset: number; length: number }
  | { type: 'journal-read'; id: string }
  /** From now on only editors that know this capability open the repository. */
  | { type: 'require-capability'; capability: 'shared-v1' }
  | { type: 'journal-entry'; id: string }
  | { type: 'journal-page'; cursor?: RecordReference | null; limit?: number }
  | { type: 'blob-start'; reference: BlobReference; transferId: string }
  | { type: 'blob-chunk'; transferId: string; offset: number; bytes: Uint8Array }
  | { type: 'blob-finish'; transferId: string }
  | { type: 'blob-abort'; transferId: string }
  /** SHA-256 of a Blob/File read inside the worker (the Blob is a reference, its bytes never cross). */
  | { type: 'blob-hash'; blob: Blob }
  /**
   * Stores a whole Blob/File under its known identity in one request; the worker reads it in 4 MB slices.
   * `confirm` 'length' (project media copies only) confirms the write by its stored length and trusts the
   * blob for the session; 'read-back' re-reads and re-hashes it like every other artifact write.
   */
  | { type: 'blob-store-file'; reference: BlobReference; blob: Blob; confirm: 'read-back' | 'length' }
  | { type: 'close' };
export interface StorageEnvelope { requestId: string; sessionEpoch: string; request: StorageRequest; }
export interface StorageCancel { type: 'cancel'; requestId: string; sessionEpoch: string; }
export interface StorageSuccess { requestId: string; sessionEpoch: string; ok: true; data: unknown; }
export interface StorageFailure { requestId: string; sessionEpoch: string; ok: false; error: { code: RepositoryErrorCode; message: string; context?: import('./storageDiagnostics').StorageDiagnosticContext }; }
export interface NativeCommandRequest { type: 'native-command'; requestId: string; sessionEpoch: string; command: Omit<RepositoryCommand, 'id'>; }
export interface NativeBlobRequest { type: 'native-blob'; requestId: string; sessionEpoch: string; path: string; }
export interface NativeCommandResponse { type: 'native-response'; requestId: string; sessionEpoch: string; data?: OkResponse; error?: string; }
export interface RepositoryOpenProgress { phase: 'opening' | 'source' | 'storage' | 'importing' | 'recovery' | 'projection' | 'activation' | 'ready' | 'failed'; processedRecords?: number; error?: string; }
export interface StorageOpenProgress { type: 'open-progress'; sessionEpoch: string; progress: RepositoryOpenProgress; }
/** Bytes read so far by a running blob-hash or blob-store-file request (throttled; the response follows). */
export interface StorageRequestProgress { type: 'request-progress'; requestId: string; sessionEpoch: string; bytes: number; }
export interface StorageOpenResult {
  /** An interrupted write had damaged project.msrepo.json; it was restored from its checked copy. */
  descriptorRepaired?: boolean;
  ownershipReason?: 'needs-copy-restore' | 'location-registry-unavailable'; writable: boolean; locationId: string; writerEpoch: string | null; recovery: RecoveryResult; }
export type StorageResult = StorageOpenResult | PublicationResult | RepositoryProjection | RepositoryRecord | RevisionMetadata | MetadataPage<RevisionMetadata> | JsonValue | CommitManifest | null | number | void;
