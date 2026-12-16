/** Repository v1: authoritative records are immutable; the index is disposable. */
export type JsonValue = null | boolean | number | string | JsonValue[] | { [key: string]: JsonValue };
export type EntityKey = string;
export type ContentHash = string;
export interface RepositoryDescriptor {
  format: 'masterselects-repository';
  formatVersion: 1;
  repositoryId: string;
  lineageId: string;
  requiredReaderCapabilities: string[];
  requiredWriterCapabilities: string[];
}
export interface RecordReference {
  hash: ContentHash;
  segmentId: string;
  offset: number;
  length: number;
}
export interface BlobReference { hash: ContentHash; length: number; }
export interface RepositoryRecord {
  kind: 'object' | 'revision' | 'checkpoint' | 'metadata' | 'navigation' | 'journal';
  schemaVersion: 1;
  payload: JsonValue;
  references: RecordReference[];
  blobs: BlobReference[];
}
export interface EntityChange {
  entityKey: EntityKey;
  before: RecordReference | null;
  after: RecordReference | null;
}
/** Who made a revision of a shared project, and its place in the shared order. */
export interface RevisionAuthor { memberId: string; deviceId: string; kind: 'person' | 'agent'; name: string }
/** Required to open a project that other people edit too: an older editor would change it without telling them. */
export const SHARED_CAPABILITY = 'shared-v1';
export interface SharedRevisionPosition {
  sequence: number;
  /** Highest own operation (by its local count) confirmed up to this revision: those entries of the outbox are done. */
  ownOrdinal: number;
  /** Who put the operations in order up to here, oldest first (see `OrderLineage` in src/collab/protocol.ts). */
  lineage: { term: string; at: number }[];
  /** Last operation of each device that this state contains. */
  devices: [deviceId: string, operationId: string][];
  /** Operation this one took back (undo) or restored (redo). */
  undoes?: string;
}
export interface RevisionPayload {
  revisionId: string;
  transactionId: string;
  parent: RecordReference | null;
  parentRevisionId: string | null;
  label: string;
  source: string;
  createdAt: number;
  changes: EntityChange[];
  /** Bounded immutable changeset records; legacy small revisions retain inline changes. */
  changeBlocks?: RecordReference[];
  /** Exact immutable baseline for this revision, independent of other branches. */
  checkpoint?: RecordReference;
  /** Persisted distance prevents reopen from restarting checkpoint intervals. */
  checkpointDistance?: number;
  checkpointBytes?: number;
  /** Shared projects only. */
  author?: RevisionAuthor;
  shared?: SharedRevisionPosition;
}
export interface NavigationPayload {
  workspaceId: string;
  sequence: number;
  revisionId: string;
  revision: RecordReference;
  redoPreferences: Record<string, string>;
  /** Large cursors split their branch choices across bounded immutable records. */
  redoPreferenceBlocks?: RecordReference[];
}
export interface SegmentDescriptor { segmentId: string; hash: ContentHash; length: number; }
export interface CommitReference { commitId: string; hash: ContentHash; }
export interface CommitManifest {
  format: 'masterselects-commit';
  schemaVersion: 1;
  repositoryId: string;
  commitId: string;
  batchId: string;
  previous: CommitReference | null;
  writerEpoch: string;
  firstOperation: number;
  lastOperation: number;
  segments: SegmentDescriptor[];
  heads: Record<string, RecordReference>;
  checkpoints: RecordReference[];
}
export interface OperationReceipt {
  repositoryId: string;
  sessionEpoch: string;
  operationSequence: number;
  views: Record<string, number>;
}
/**
 * `access`: the browser withdrew (or never granted) folder access to a stored location, e.g. Chrome's
 * session-only grant lapsed while the tab was in the background. Re-allowing the same handle resumes it.
 * `permission`: a repository policy refused the operation (invalid or protected path).
 */
/** `missing`: files or folders of the repository were removed or moved while it was open (NotFoundError). */
export type RepositoryErrorCode = 'permission' | 'access' | 'quota' | 'ownership' | 'conflict' | 'corrupt' | 'unsupported' | 'budget' | 'cancelled' | 'io' | 'missing';
export class RepositoryError extends Error {
  public readonly code: RepositoryErrorCode;
  constructor(code: RepositoryErrorCode, message: string, options?: ErrorOptions) {
    super(message, options); this.code = code; this.name = 'RepositoryError';
  }
}
/** Maps a raw storage exception (DOMException or anything thrown) to a RepositoryError with a precise code. */
export function toRepositoryError(error: unknown): RepositoryError {
  if (error instanceof RepositoryError) return error;
  const name = typeof error === 'object' && error !== null ? String((error as { name?: unknown }).name ?? '') : '';
  const code: RepositoryErrorCode = name === 'QuotaExceededError' ? 'quota'
    : name === 'NotAllowedError' || name === 'SecurityError' ? 'access'
      : name === 'NotFoundError' ? 'missing' : 'io';
  const converted = new RepositoryError(code, error instanceof Error ? error.message : String(error), { cause: error });
  // The browser's error name, and where it happened (storageDiagnostics.ts), stay readable in the reports.
  const known = typeof error === 'object' && error !== null ? (error as { diagnosticContext?: object }).diagnosticContext : undefined;
  Object.defineProperty(converted, 'diagnosticContext', { value: { ...(name ? { errorName: name } : {}), ...known }, configurable: true, enumerable: false, writable: true });
  return converted;
}
/** Files of the open repository were removed or moved on disk (also after crossing the storage worker). */
export function isRepositoryFilesMissingError(error: unknown): boolean {
  if (error instanceof RepositoryError) return error.code === 'missing';
  return error instanceof DOMException && error.name === 'NotFoundError';
}
export interface RepositoryCapabilities {
  rangeReads: boolean;
  immutableWrites: boolean;
  replaceViewSlots: boolean;
  ownership: boolean;
  durability: 'stream-close' | 'fsync';
}
export interface RepositoryOwner {
  readonly writerEpoch: string;
  assertOwned(): void | Promise<void>;
  release(): Promise<void>;
}
export interface RepositoryBackend {
  readonly locationId: string;
  readonly capabilities: RepositoryCapabilities;
  acquireOwner(repositoryId: string, signal?: AbortSignal): Promise<RepositoryOwner | null>;
  list(prefix: string, cursor?: string, limit?: number, signal?: AbortSignal): Promise<{ paths: string[]; nextCursor: string | null }>;
  read(path: string, offset?: number, length?: number, signal?: AbortSignal): Promise<Uint8Array>;
  /** Browser-managed File/Blob without assembling a whole-file JS buffer. */
  readBlob?(path: string, signal?: AbortSignal): Promise<Blob | null>;
  stat(path: string): Promise<{ length: number; modifiedTime?: number } | null>;
  writeNew(path: string, chunks: AsyncIterable<Uint8Array>, signal?: AbortSignal): Promise<void>;
  /** Replaces a view or startup cache slot, or the descriptor when a project gets a new required capability. */
  replaceViewSlot(path: string, chunks: AsyncIterable<Uint8Array>, signal?: AbortSignal): Promise<void>;
  removeUnpublished(path: string): Promise<void>;
  /**
   * Optional hint: resolve these folder prefixes (and, with `create` while owning, create them) concurrently
   * ahead of use, so a session does not pay one sequential lookup per folder later. Never needed for
   * correctness; failures are ignored and reappear at the operation that needs the folder.
   */
  prepareDirectories?(prefixes: readonly string[], create: boolean): Promise<void>;
  /** Native adds an OS-lease/expected-head barrier to the browser owner. */
  publishCommit?(path: string, bytes: Uint8Array, expectedPrevious: CommitReference | null, owner: RepositoryOwner, signal?: AbortSignal): Promise<void>;
}
export interface RevisionMetadata {
  revisionId: string;
  parentRevisionId: string | null;
  reference: RecordReference;
  label: string;
  source: string;
  createdAt: number;
  operationSequence: number;
  changedEntities: EntityKey[];
}
export interface MetadataPage<T> { items: T[]; nextCursor: string | null; offset?: number; totalCount?: number; }
export interface RepositoryMetadataIndex {
  putRevision(revision: RevisionMetadata): Promise<void>;
  getRevision(revisionId: string): Promise<RevisionMetadata | null>;
  queryRevisions(options: { parentRevisionId?: string | null; search?: string; cursor?: string; offset?: number; limit: number; direction?: 'asc' | 'desc' }): Promise<MetadataPage<RevisionMetadata>>;
  queryMetadata(options: { prefix: string; cursor?: string; offset?: number; limit: number; direction?: 'asc' | 'desc' }): Promise<MetadataPage<{ key: string; value: JsonValue }>>;
  putMetadata(key: string, value: JsonValue): Promise<void>;
  removeMetadata(key: string): Promise<void>;
  getMetadata(key: string): Promise<JsonValue | null>;
  clear(): Promise<void>;
  close(): void;
}
export interface EntityDTO { type: string; schemaVersion: number; value: JsonValue; references: RecordReference[]; blobs: BlobReference[]; }
export interface DomainCodec<T> {
  readonly domain: string;
  readonly schemaVersion: number;
  encode(value: T): EntityDTO;
  decode(entity: EntityDTO): T;
}
export interface RepositoryProjection {
  revisionId: string | null;
  generation: number;
  entities: ReadonlyMap<EntityKey, EntityDTO>;
}
export type CheckoutResult = { status: 'applied' | 'pending' | 'cancelled' | 'failed'; revisionId: string; error?: string };
export const REPOSITORY_LIMITS = {
  segmentBytes: 4 * 1024 * 1024,
  queueBytes: 32 * 1024 * 1024,
  recordBytes: 1024 * 1024,
  batchDelayMs: 250,
  checkpointRevisions: 128,
  checkpointChangesetBytes: 4 * 1024 * 1024,
  readPageSize: 128,
  objectCacheBytes: 16 * 1024 * 1024,
} as const;
