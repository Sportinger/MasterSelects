import { prepareStructuralPublication, type StructuralPointer } from './structuralPublication';
import { draftNavigationRecords } from '../persistence/navigationPreferences';
import { draftJournalAggregate } from '../journal/draftJournalAggregate';
import { ReadonlyWorkspace } from '../persistence/ReadonlyWorkspace';
import { REPOSITORY_LIMITS, RepositoryError } from '../contracts';
import { READ_ONLY_PROJECT_MESSAGE } from '../../../editRejection';
import type { EntityDTO, EntityKey, JsonValue, MetadataPage, RecordReference, RepositoryProjection, RepositoryRecord, RevisionMetadata } from '../contracts';
import { canonicalBytes } from '../segments/canonical';
import { StorageWorkerClient } from '../persistence/StorageWorkerClient';
import type { PublicationResult } from '../persistence/RepositoryPersistence';
import type { DraftPublication, DraftRecord, StorageOpenResult } from '../storageWorkerProtocol';
import { WriterMovedError, type FollowerSeat, type TabMethod } from '../tabs/tabSeats';
import type { CoordinatorStorage, LogicalRevision, RevisionPublication } from './ProjectTransactionCoordinator';

const json = (value: unknown): JsonValue => value as JsonValue;
const local = (id: string): JsonValue => ({ $record: id });
/** Changeset bytes after which a group commit stops adding revisions. */
const GROUP_DRAFT_BYTES = 2 * 1024 * 1024;
interface RevisionDraftState {
  references: Map<EntityKey, StructuralPointer>;
  groups: Map<string, Set<string>>;
  checkpointCount: number;
  checkpointBytes: number;
}
function noteStructuralKey(groups: Map<string, Set<string>>, key: string): void {
  const root = key.split('/block/')[0];
  let group = groups.get(root); if (!group) { group = new Set(); groups.set(root, group); }
  group.add(key);
}

/** Physical publication adapter. Domain mutations never call filesystem writers. */
export class WorkerCoordinatorStorage implements CoordinatorStorage {
  private currentReferences = new Map<EntityKey, RecordReference>();
  private structuralGroups = new Map<string, Set<string>>();
  private currentRevision: string | null = null;
  private readonly revisionReferences = new Map<string, RecordReference>();
  private readonly heads: Record<string, RecordReference>;
  private checkpointCount = 0;
  private checkpointBytes = 0;
  private owned: boolean;
  /** Set while another tab writes the project. */
  private writer: FollowerSeat | null;
  /** This tab took over writing: its operation numbers continue the ones in the files. */
  private numbering: { next: number; given: Map<number, number> } | null = null;
  private readonly readerWorkspace: ReadonlyWorkspace | null;
  readonly client: StorageWorkerClient;
  /** Content may name bytes only other members have. */
  sharedProject = false;
  constructor(client: StorageWorkerClient, opening: StorageOpenResult, writer: FollowerSeat | null = null) {
    this.client = client; this.writer = writer;
    this.readerWorkspace = opening.writable ? null : new ReadonlyWorkspace(`${opening.recovery.commit?.repositoryId}:${opening.locationId}:history-reader`);
    this.owned = opening.writable; this.heads = { ...opening.recovery.heads };
  }
  assertOwned(): void {
    if (this.client.error) throw this.client.error;
    if (!this.owned) throw new RepositoryError('ownership', READ_ONLY_PROJECT_MESSAGE);
  }
  /** False: this tab writes, do it here. */
  private async throughWriter(method: TabMethod, args: unknown[]): Promise<boolean> {
    if (!this.writer) return false;
    try { await this.writer.call(method, args); return true; } catch (error) { if (error instanceof WriterMovedError) return false; throw error; }
  }
  continueAsWriter(opening: StorageOpenResult): void {
    this.writer = null; this.numbering = { next: opening.recovery.operationSequence + 1, given: new Map() };
    for (const key of Object.keys(this.heads)) delete this.heads[key];
    Object.assign(this.heads, opening.recovery.heads);
  }
  /** A retry gets the same numbers, so an interrupted publication is recognized. */
  private place(first: number, count = 1): number {
    const { numbering } = this;
    if (!numbering) return first;
    let place = numbering.given.get(first);
    if (place === undefined) { place = numbering.next; numbering.next += count; numbering.given.set(first, place); if (numbering.given.size > 64) numbering.given.delete(numbering.given.keys().next().value!); }
    return place;
  }
  private rememberRevision(id: string, reference: RecordReference): void {
    this.revisionReferences.delete(id); this.revisionReferences.set(id, reference);
    if (this.revisionReferences.size > 256) this.revisionReferences.delete(this.revisionReferences.keys().next().value!);
  }
  private async reference(revisionId: string): Promise<RecordReference> {
    const cached = this.revisionReferences.get(revisionId);
    if (cached) return cached;
    const metadata = await this.getRevision(revisionId);
    if (!metadata) throw new RepositoryError('corrupt', `Revision ${revisionId} is unavailable`);
    this.rememberRevision(revisionId, metadata.reference); return metadata.reference;
  }
  async getRevision(revisionId: string): Promise<RevisionMetadata | null> {
    const metadata = await this.client.request<RevisionMetadata | null>({ type: 'revision', revisionId });
    if (!metadata) return null;
    const record = await this.client.request<import('../contracts').RepositoryRecord>({ type: 'record', reference: metadata.reference });
    const revision = record.payload as unknown as { revisionId: string; parentRevisionId: string | null };
    if (record.kind !== 'revision' || revision.revisionId !== revisionId || revision.parentRevisionId !== metadata.parentRevisionId)
      throw new RepositoryError('corrupt', 'History index disagrees with authoritative revision');
    return metadata;
  }
  async getRedoChild(revisionId: string, preferred?: string): Promise<string | null> {
    if (preferred && (await this.getRevision(preferred))?.parentRevisionId === revisionId) return preferred;
    const page = await this.client.request<MetadataPage<RevisionMetadata>>({ type: 'query', options: { parentRevisionId: revisionId, direction: 'desc', limit: 1 } });
    return page.items[0]?.revisionId ?? null;
  }
  async loadProjection(revisionId: string, signal: AbortSignal): Promise<ReadonlyMap<EntityKey, EntityDTO>> {
    const projection = await this.client.request<RepositoryProjection>({ type: 'projection', reference: await this.reference(revisionId), generation: 0 }, signal);
    return projection.entities;
  }
  async bindProjection(revisionId: string, signal?: AbortSignal, suppliedReference?: RecordReference): Promise<void> {
    if (suppliedReference) this.rememberRevision(revisionId, suppliedReference);
    const data = await this.client.request<{ revisionId: string; references: Map<EntityKey, RecordReference>; checkpointDistance?: number; checkpointBytes?: number }>({ type: 'projection-references', reference: suppliedReference ?? await this.reference(revisionId) }, signal);
    this.currentRevision = data.revisionId; this.currentReferences = data.references;
    this.checkpointCount = data.checkpointDistance ?? REPOSITORY_LIMITS.checkpointRevisions;
    this.checkpointBytes = data.checkpointBytes ?? REPOSITORY_LIMITS.checkpointChangesetBytes;
    this.structuralGroups.clear();
    for (const key of this.currentReferences.keys()) noteStructuralKey(this.structuralGroups, key);
  }
  async publishRevision(revision: LogicalRevision, workspaceId: string, redo: Readonly<Record<string, string>>, sequence: number): Promise<void> {
    await this.publishRevisions([{ revision, redo, sequence }], workspaceId);
  }
  /**
   * Group commit. Publishes a leading run of linearly chained revisions as one
   * publication; every revision keeps its own record, parent link and history
   * step. The batch ends after a revision that writes a checkpoint or when the
   * draft budget is reached. Physical state is updated only after success.
   */
  async publishRevisions(items: readonly RevisionPublication[], workspaceId: string): Promise<number> {
    this.assertOwned();
    const first = items[0];
    if (!first) throw new RepositoryError('corrupt', 'Empty revision publication');
    if (this.writer) return items.length; // the writing tab stores the shared history
    if (first.revision.parentRevisionId && this.currentRevision !== first.revision.parentRevisionId) await this.bindProjection(first.revision.parentRevisionId);
    const state: RevisionDraftState = {
      references: new Map<EntityKey, StructuralPointer>(this.currentReferences),
      groups: new Map([...this.structuralGroups].map(([root, keys]) => [root, new Set(keys)])),
      checkpointCount: this.checkpointCount, checkpointBytes: this.checkpointBytes,
    };
    const drafted = new Map<string, DraftRecord>();
    const records: DraftRecord[] = [], checkpoints: string[] = [], revisionIds: string[] = [];
    let parent: StructuralPointer | null = first.revision.parentRevisionId ? await this.reference(first.revision.parentRevisionId) : null;
    let bytes = 0;
    for (const [index, item] of items.entries()) {
      if (index && item.revision.parentRevisionId !== items[index - 1]!.revision.revisionId) break;
      if (index && bytes >= GROUP_DRAFT_BYTES) break;
      // The first revision keeps the historical single-revision record ids.
      const prefix = index ? `r${index}-` : '';
      const draft = await this.draftRevision(item.revision, parent, state, prefix, drafted);
      for (const record of draft.records) { records.push(record); drafted.set(record.id, record); }
      bytes += draft.bytes; revisionIds.push(`${prefix}revision`); parent = `${prefix}revision`;
      if (draft.checkpoint) { checkpoints.push(`${prefix}checkpoint`); break; }
    }
    const count = revisionIds.length, last = items[count - 1]!;
    const firstOperation = this.place(first.sequence, count), lastOperation = firstOperation + count - 1;
    records.push(...draftNavigationRecords(last.revision.revisionId, revisionIds[count - 1]!, workspaceId, last.redo, lastOperation));
    const result = await this.publish({
      batchId: count === 1 ? first.revision.transactionId : `${first.revision.transactionId}..${last.revision.transactionId}`,
      firstOperation, lastOperation,
      records, heads: { [`navigation:${workspaceId}`]: 'navigation' }, checkpoints });
    const resolve = (pointer: StructuralPointer): RecordReference => typeof pointer === 'string' ? result.records.get(pointer)! : pointer;
    this.currentReferences = new Map([...state.references].map(([key, pointer]) => [key, resolve(pointer)]));
    this.structuralGroups = state.groups;
    for (let index = 0; index < count; index++) this.rememberRevision(items[index]!.revision.revisionId, result.records.get(revisionIds[index]!)!);
    this.currentRevision = last.revision.revisionId;
    this.checkpointCount = state.checkpointCount; this.checkpointBytes = state.checkpointBytes;
    return count;
  }
  /** Drafts one revision on top of `state` and advances it. Ids carry `prefix` so several revisions can share one batch. */
  private async draftRevision(revision: LogicalRevision, parent: StructuralPointer | null, state: RevisionDraftState, prefix: string,
    drafted: ReadonlyMap<string, DraftRecord>): Promise<{ records: DraftRecord[]; checkpoint: boolean; bytes: number }> {
    const read = async (reference: StructuralPointer): Promise<RepositoryRecord> => {
      if (typeof reference !== 'string') return this.client.request({ type: 'record', reference });
      const record = drafted.get(reference);
      if (!record) throw new RepositoryError('corrupt', `Unknown batch-local record ${reference}`);
      // Drafted entity payloads hold {$record} placeholders; expose them as batch-local ids like the pointer map does.
      const payload = record.payload as { references?: unknown[] } | null;
      const references = Array.isArray(payload?.references) ? payload.references.map(item =>
        item && typeof item === 'object' && typeof (item as { $record?: unknown }).$record === 'string' ? (item as { $record: string }).$record : item) : undefined;
      return { kind: record.kind, schemaVersion: record.schemaVersion, payload: references ? { ...payload, references } : record.payload,
        references: [], blobs: record.blobs } as unknown as RepositoryRecord;
    };
    const { records, updates, changes, beforeReferences } = await prepareStructuralPublication(revision.changes, state.references, state.groups, read, prefix);
    if (revision.shared || this.sharedProject) {
      // A member's result can arrive before its bytes. The content keeps naming them; only what is stored
      // here becomes a required dependency of the record.
      const needed = new Map(records.flatMap(record => record.blobs).map(blob => [blob.hash, blob]));
      const absent = new Set(needed.size ? await this.client.request<string[]>({ type: 'absent-blobs', references: [...needed.values()] }) : []);
      if (absent.size) for (const record of records) record.blobs = record.blobs.filter(blob => !absent.has(blob.hash));
    }
    const afterPointers = function* (current: ReadonlyMap<EntityKey, StructuralPointer>) {
      for (const [key, reference] of current) if (!updates.has(key)) yield [key, reference] as const;
      for (const [key, reference] of updates) if (reference) yield [key, reference] as const;
    };
    let revisionChanges: JsonValue[] = changes;
    const changeBlocks: string[] = [];
    const entityIds = records.map(record => record.id);
    const changeBytes = canonicalBytes(changes).byteLength;
    if (changeBytes > 256 * 1024) {
      let block: JsonValue[] = []; let blockReferences: Array<RecordReference | string> = []; let blockBytes = 0;
      const flush = () => {
        const id = `${prefix}changeset-${changeBlocks.length}`;
        records.push({ id, kind: 'object', schemaVersion: 1, payload: { type: 'revision-changeset', changes: block }, references: blockReferences, blobs: [] });
        changeBlocks.push(id); block = []; blockReferences = []; blockBytes = 0;
      };
      for (const change of changes) {
        const size = canonicalBytes(change).byteLength;
        if (block.length && blockBytes + size > 256 * 1024) flush();
        block.push(change); blockBytes += size;
        const row = change as { before: RecordReference | { $record: string } | null; after: { $record: string } | null };
        if (row.before) blockReferences.push('$record' in row.before ? row.before.$record : row.before);
        if (row.after) blockReferences.push(row.after.$record);
      }
      if (block.length) flush(); revisionChanges = [];
    }
    const nextCheckpointCount = state.checkpointCount + 1;
    const nextCheckpointBytes = state.checkpointBytes + changeBytes;
    const checkpoint = nextCheckpointCount >= REPOSITORY_LIMITS.checkpointRevisions || nextCheckpointBytes >= REPOSITORY_LIMITS.checkpointChangesetBytes || !parent;
    if (checkpoint) {
      const blockIds: string[] = [];
      let entries: JsonValue[] = []; let references: (RecordReference | string)[] = []; let size = 0;
      const addBlock = () => {
        const id = `${prefix}checkpoint-block-${blockIds.length}`;
        records.push({ id, kind: 'checkpoint', schemaVersion: 1, payload: { entries }, references, blobs: [] });
        blockIds.push(id); entries = []; references = []; size = 0;
      };
      for (const [entityKey, reference] of afterPointers(state.references)) {
        const entry = { entityKey, reference: typeof reference === 'string' ? local(reference) : json(reference) };
        const entrySize = canonicalBytes(entry).byteLength;
        if (entries.length && size + entrySize > 512 * 1024) addBlock();
        entries.push(entry); references.push(reference); size += entrySize;
      }
      if (entries.length) addBlock();
      records.push({ id: `${prefix}checkpoint`, kind: 'checkpoint', schemaVersion: 1,
        payload: { revisionId: revision.revisionId, blocks: blockIds.map(local) }, references: blockIds, blobs: [] });
    }
    records.push({ id: `${prefix}revision`, kind: 'revision', schemaVersion: 1, payload: json({ revisionId: revision.revisionId,
      transactionId: revision.transactionId, parentRevisionId: revision.parentRevisionId,
      parent: typeof parent === 'string' ? local(parent) : parent, label: revision.label,
      source: revision.source, createdAt: revision.createdAt, changes: revisionChanges,
      ...(revision.author ? { author: revision.author } : {}), ...(revision.shared ? { shared: revision.shared } : {}),
      checkpointDistance: checkpoint ? 0 : nextCheckpointCount,
      checkpointBytes: checkpoint ? 0 : nextCheckpointBytes,
      ...(changeBlocks.length ? { changeBlocks: changeBlocks.map(local) } : {}),
      ...(checkpoint ? { checkpoint: local(`${prefix}checkpoint`) } : {}) }),
      references: [...(checkpoint ? [`${prefix}checkpoint`] : []), ...(parent ? [parent] : []), ...(changeBlocks.length ? changeBlocks : [...beforeReferences, ...entityIds])], blobs: [] });
    for (const [key, pointer] of updates) {
      if (pointer) { state.references.set(key, pointer); noteStructuralKey(state.groups, key); }
      else { state.references.delete(key); const root = key.split('/block/')[0]; state.groups.get(root)?.delete(key); if (!state.groups.get(root)?.size) state.groups.delete(root); }
    }
    state.checkpointCount = checkpoint ? 0 : nextCheckpointCount;
    state.checkpointBytes = checkpoint ? 0 : nextCheckpointBytes;
    return { records, checkpoint, bytes: changeBytes };
  }
  readReaderNavigation(workspaceId: string): JsonValue | null { return this.readerWorkspace?.read(`navigation:${workspaceId}`) ?? null; }
  async publishNavigation(revisionId: string, workspaceId: string, redo: Readonly<Record<string, string>>, sequence: number): Promise<void> {
    if (this.readerWorkspace) {
      await this.bindProjection(revisionId);
      this.readerWorkspace.write(`navigation:${workspaceId}`, { revisionId, redoPreferences: { ...redo }, sequence });
      return;
    }
    const reference = await this.reference(revisionId); sequence = this.place(sequence);
    await this.publish({ batchId: `navigation-${workspaceId}-${sequence}`, firstOperation: sequence, lastOperation: sequence,
      records: draftNavigationRecords(revisionId, reference, workspaceId, redo, sequence), heads: { [`navigation:${workspaceId}`]: 'navigation' } });
    await this.bindProjection(revisionId);
  }
  async publishMetadata(key: string, value: JsonValue, sequence: number, dependencies: { references?: RecordReference[]; blobs?: import('../contracts').BlobReference[] } = {}): Promise<void> {
    if (await this.throughWriter('metadata', [key, value, dependencies])) return;
    const revisionId = value && typeof value === 'object' && !Array.isArray(value) && typeof value.revisionId === 'string' ? value.revisionId : null;
    const reference = revisionId ? await this.reference(revisionId) : null;
    const previous = this.heads.metadata; sequence = this.place(sequence);
    const references = [...(reference ? [reference] : []), ...(previous ? [previous] : []), ...(dependencies.references ?? [])];
    await this.publish({ batchId: `metadata-${sequence}`, firstOperation: sequence, lastOperation: sequence,
      records: [{ id: 'metadata', kind: 'metadata', schemaVersion: 1, payload: json({ key, value, revision: reference, previous: previous ?? null }), references, blobs: dependencies.blobs ?? [] }], heads: { metadata: 'metadata' } });
  }
  async publishJournal(id: string, value: JsonValue, sequence: number, dependencies: { references?: RecordReference[]; blobs?: import('../contracts').BlobReference[] } = {}): Promise<void> {
    if (await this.throughWriter('journal', [id, value, dependencies])) return;
    const previous = this.heads.journal; sequence = this.place(sequence);
    const records: DraftRecord[] = [];
    let storedValue = value;
    const references: Array<RecordReference | string> = [...(previous ? [previous] : []), ...(dependencies.references ?? [])];
    if (value && typeof value === 'object' && !Array.isArray(value) && value.type === 'artifact-manifest' && value.manifest) {
      // This standalone dependency deliberately has no conversation/journal ancestry.
      records.push({ id: 'manifest', kind: 'metadata', schemaVersion: 1,
        payload: { type: 'artifact-manifest', manifest: value.manifest }, references: dependencies.references ?? [], blobs: dependencies.blobs ?? [] });
      storedValue = { ...value, manifestReference: local('manifest') };
      references.push('manifest');
    }
    const aggregate = draftJournalAggregate(storedValue);
    records.push(...aggregate.records);
    records.push({ id: 'journal', kind: 'journal', schemaVersion: 1,
      payload: json({ id, value: aggregate.value, previous: previous ?? null }), references: [...references, ...aggregate.references], blobs: dependencies.blobs ?? [] });
    await this.publish({ batchId: `journal-${sequence}-${id}`, firstOperation: sequence, lastOperation: sequence,
      records, heads: { journal: 'journal' } });
  }
  private async publish(batch: DraftPublication): Promise<PublicationResult> {
    this.assertOwned();
    const result = await this.client.request<PublicationResult>({ type: 'publish', batch });
    Object.assign(this.heads, result.commit.heads); return result;
  }
  async flushViews(views: Readonly<Record<string, number>>): Promise<void> { if (this.readerWorkspace || await this.throughWriter('flush', [])) return; return this.client.request({ type: 'view-flush', views: { ...views } }); }
  async close(): Promise<void> { await this.client.close(); this.owned = false; }
}
