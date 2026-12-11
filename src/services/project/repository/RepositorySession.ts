import { ReadonlyWorkspace } from './persistence/ReadonlyWorkspace';
import { readNavigationPreferences } from './persistence/navigationPreferences';
import { RepositoryError, SHARED_CAPABILITY } from './contracts';
import type { EntityDTO, EntityKey, JsonValue, NavigationPayload, RepositoryDescriptor, RepositoryProjection, RepositoryRecord } from './contracts';
import type { RepositoryLocation, StorageOpenResult, RepositoryOpenProgress } from './storageWorkerProtocol';
import { StorageWorkerClient } from './persistence/StorageWorkerClient';
import { WorkerCoordinatorStorage } from './transaction/WorkerCoordinatorStorage';
import { ProjectTransactionCoordinator, type CoordinatorActivation } from './transaction/ProjectTransactionCoordinator';
import type { TabState } from '../../../collab/tabs/tabProtocol';
import { FollowerSeat, WriterSeat } from './tabs/tabSeats';
import type { LogicalEntityChange } from './transaction/ProjectTransactionCoordinator';
import type { NativeRepositoryClient } from './backends/nativeBackend';
import { getBrowserStorageKind } from '../core/browserStorageRoot';
import { readPreviousVersionPin, resolvePreviousVersion, writePreviousVersionPin } from './persistence/previousVersionPin';
import { msg } from '../../../i18n';

export interface RepositorySessionOptions {
  descriptor: RepositoryDescriptor; location: RepositoryLocation; workspaceId: string;
  activation: CoordinatorActivation; nativeClient?: NativeRepositoryClient; signal?: AbortSignal;
  onOpenProgress?: (progress: RepositoryOpenProgress) => void;
  /** This tab gives up writing: it opens read-only and does not work through the tab that writes, which may still be itself. */
  handingOver?: boolean;
}
const openSessions: Set<RepositorySession> = import.meta.hot?.data?.openRepositorySessions ?? new Set();
if (import.meta.hot) import.meta.hot.dispose(data => { data.openRepositorySessions = openSessions; });
export function getOpenRepositorySessions(): readonly RepositorySession[] { return [...openSessions]; }

interface StoredHead { cursor: NavigationPayload; projection: RepositoryProjection; redo: Record<string, string> }
async function readCursor(client: StorageWorkerClient, opening: StorageOpenResult, workspaceId: string, signal?: AbortSignal): Promise<NavigationPayload | null> {
  const preferred = opening.recovery.heads[`navigation:${workspaceId}`];
  let cursor: NavigationPayload | null = null;
  for (const [key, reference] of Object.entries(opening.recovery.heads)) {
    if (!key.startsWith('navigation:') || (preferred && key !== `navigation:${workspaceId}`)) continue;
    const record = await client.request<RepositoryRecord>({ type: 'record', reference }, signal);
    if (record.kind !== 'navigation') throw new RepositoryError('corrupt', 'Workspace navigation head has the wrong record type');
    const candidate = record.payload as unknown as NavigationPayload;
    if (!cursor || candidate.sequence > cursor.sequence) cursor = candidate;
  }
  return cursor;
}
async function readHead(client: StorageWorkerClient, cursor: NavigationPayload, signal?: AbortSignal): Promise<StoredHead> {
  const projection = await client.request<RepositoryProjection>({ type: 'projection', reference: cursor.revision, generation: 1 }, signal);
  return { cursor, projection, redo: await readNavigationPreferences(cursor, reference => client.request<RepositoryRecord>({ type: 'record', reference }, signal)) };
}
/** What a tab that works through another one starts from; `first` of its seat carries the project itself. */
export interface TabWorkspace { workspace: JsonValue; revisionId: string | null }
/** An older version this device opened through "Open previous version"; nothing newer was deleted. */
export interface OpenPreviousVersion {
  revisionId: string; latest: string; steps: number;
  /** Shared projects show the older version on this device only: read-only and not connected. */
  readOnly: boolean;
  /** The stored project has moved on since the step back was asked for. */
  newerAvailable: boolean;
}

/** A single location/owner/session, prepared completely before editor activation. */
export class RepositorySession {
  private closed = false;
  private readerWorkspace: ReadonlyWorkspace | null = null;
  readonly descriptor: RepositoryDescriptor;
  readonly location: RepositoryLocation;
  readonly opening: StorageOpenResult;
  readonly client: StorageWorkerClient;
  readonly storage: WorkerCoordinatorStorage;
  readonly coordinator: ProjectTransactionCoordinator;
  /** Set while another tab of this browser writes the project and this one works through it. */
  follower: FollowerSeat | null = null;
  /** Serves other tabs with the same project; null where the browser offers no way between tabs. */
  writerSeat: WriterSeat | null = null;
  private startWorkspace: JsonValue = null;
  /** Set while this device looks at an older version of the project. */
  previousVersion: OpenPreviousVersion | null = null;
  private constructor(descriptor: RepositoryDescriptor, location: RepositoryLocation, opening: StorageOpenResult, client: StorageWorkerClient, storage: WorkerCoordinatorStorage, coordinator: ProjectTransactionCoordinator) {
    this.descriptor = descriptor; this.location = location; this.opening = opening; this.client = client; this.storage = storage; this.coordinator = coordinator;
      if (!opening.writable) this.readerWorkspace = new ReadonlyWorkspace(`${descriptor.repositoryId}:${opening.locationId}:${coordinator.workspaceId}`);
    }
  static async open(options: RepositorySessionOptions): Promise<RepositorySession> {
    const client = new StorageWorkerClient(options.nativeClient, options.onOpenProgress);
    let writerSeat: WriterSeat | null = null;
    try {

      let opening = await client.request<StorageOpenResult>({ type: 'open', location: options.location,
        descriptor: options.descriptor, workspaceId: options.workspaceId, browserStorage: (options.location.kind === 'opfs' ? options.location.store : undefined) ?? getBrowserStorageKind() ?? undefined }, options.signal);

      const tabs = `ms.repository.tabs:${options.descriptor.repositoryId}:${opening.locationId}`;
      // Already while the history is read: a second tab must find this one.
      if (opening.writable) writerSeat = WriterSeat.open(tabs);
      const follower = opening.writable || opening.ownershipReason || options.handingOver ? null : await FollowerSeat.join(tabs, options.signal);
      if (follower) {
        try {
          const start = await follower.call<TabWorkspace>('workspace');
          opening = { ...opening, writable: true };
          const storage = new WorkerCoordinatorStorage(client, opening, follower);
          const coordinator = new ProjectTransactionCoordinator(options.descriptor.repositoryId, options.workspaceId, storage, options.activation);
          coordinator.restore({ revisionId: start.revisionId, generation: 1, entities: new Map((follower.first as { state: TabState }).state.entities) }, opening.recovery.operationSequence);
          client.follow(request => follower.call('storage', [request]));
          const session = new RepositorySession(options.descriptor, options.location, opening, client, storage, coordinator);
          session.follower = follower; session.startWorkspace = start.workspace;
          openSessions.add(session); return session;
        } catch (error) { follower.close(); throw error; }
      }
      const pin = opening.writable ? readPreviousVersionPin(options.descriptor.repositoryId) : null;
      const previous = pin ? await resolvePreviousVersion(pin, reference => client.request<RepositoryRecord>({ type: 'record', reference }, options.signal)) : null;
      if (pin && !previous) writePreviousVersionPin(options.descriptor.repositoryId, null);
      const sharedView = !!previous && pin!.steps > 0 && options.descriptor.requiredReaderCapabilities.includes(SHARED_CAPABILITY);
      // Another person's work must not be thrown back: a shared project shows the older version here only.
      if (sharedView) { opening = { ...opening, writable: false }; writerSeat?.close(); writerSeat = null; }
      const storage = new WorkerCoordinatorStorage(client, opening);
      const coordinator = new ProjectTransactionCoordinator(options.descriptor.repositoryId, options.workspaceId, storage, options.activation);
      options.onOpenProgress?.({ phase: 'projection' });
      let cursor = await readCursor(client, opening, options.workspaceId, options.signal);
      const stored = cursor?.revisionId ?? null;
      if (!opening.writable && !previous) {
        const local = storage.readReaderNavigation(options.workspaceId) as { revisionId?: string; redoPreferences?: Record<string, string>; sequence?: number } | null;
        if (local?.revisionId) {
          const revision = await client.request<import('./contracts').RevisionMetadata | null>({ type: 'revision', revisionId: local.revisionId }, options.signal);
          if (revision) cursor = { workspaceId: options.workspaceId, revisionId: revision.revisionId, revision: revision.reference, redoPreferences: local.redoPreferences ?? {}, sequence: local.sequence ?? 0 };
        }
      }
      if (previous) cursor = { ...(cursor ?? { workspaceId: options.workspaceId, redoPreferences: {}, sequence: 0 }), revisionId: previous.revisionId, revision: previous.reference };
      if (cursor) {

        const { projection, redo } = await readHead(client, cursor, options.signal);
        coordinator.restore(projection, opening.recovery.operationSequence, previous ? { ...redo, ...previous.redo } : redo);

        await storage.bindProjection(cursor.revisionId, options.signal, cursor.revision);

      } else {
        coordinator.restore({ revisionId: null, generation: 0, entities: new Map() }, opening.recovery.operationSequence);
      }
      const session = new RepositorySession(options.descriptor, options.location, opening, client, storage, coordinator);
      session.writerSeat = writerSeat;
      if (previous && pin) {
        // Like Undo: this workspace now stands on the older revision; Redo leads back to the newer ones.
        if (!sharedView) coordinator.persistPosition();
        if (pin.steps === 0) writePreviousVersionPin(options.descriptor.repositoryId, null);
        else session.previousVersion = { revisionId: previous.revisionId, latest: pin.latest, steps: pin.steps, readOnly: sharedView,
          newerAvailable: sharedView && stored !== null && stored !== pin.latest };
      }
      openSessions.add(session); return session;
    } catch (error) { await client.close().catch(() => {}); writerSeat?.close(); throw error; }
  }
  /**
   * Commits the first revision. `flush: false` leaves the confirmation to the caller, who writes the
   * workspace views meanwhile and confirms both with one flush (a new project needs one save point, not two).
   */
  async initialize(entities: ReadonlyMap<string, EntityDTO>, label: string = msg('Project imported'), options: { flush?: boolean } = {}): Promise<void> {
    if (this.coordinator.getProjection().revisionId !== null) throw new RepositoryError('conflict', 'Repository already contains project history');
    this.storage.sharedProject = this.descriptor.requiredReaderCapabilities.includes(SHARED_CAPABILITY);
    const token = this.coordinator.begin(label, 'import');
    try {
      for (const [key, entity] of entities) this.coordinator.write(token, key, entity);
      const committed = this.coordinator.commit(token);
      if (options.flush !== false) await this.coordinator.flush(committed.receipt);
    } catch (error) {
      // Logical commit must remain visible after disk failure; only an open token may cancel.
      try { this.coordinator.cancel(token); } catch { /* Already committed. */ }
      throw error;
    }
  }
  /**
   * The tab that wrote the files is gone: this one goes on. `confirmed` is the state all tabs agreed on. Returns
   * what the files lack of it, or null when another tab was faster.
   */
  async takeOverWriting(confirmed: () => ReadonlyMap<EntityKey, EntityDTO>): Promise<LogicalEntityChange[] | null> {
    const opening = await this.client.request<StorageOpenResult | null>({ type: 'acquire-writer' });
    if (!opening) return null;
    this.client.follow(null);
    const cursor = await readCursor(this.client, opening, this.coordinator.workspaceId), head = cursor && await readHead(this.client, cursor);
    if (cursor) await this.storage.bindProjection(cursor.revisionId, undefined, cursor.revision);
    Object.assign(this.opening, opening); this.follower = null; this.startWorkspace = null; this.storage.continueAsWriter(opening);
    return this.coordinator.continueFrom(head?.projection ?? { revisionId: null, generation: 0, entities: new Map() }, head?.redo ?? {}, confirmed());
  }
  async updateView(key: string, value: JsonValue): Promise<number> {
    // Layout, playhead and selection stay in this tab; stored fields travel with the edits (see tabCollab).
    if (this.follower) return 0;
    const sequence = this.readerWorkspace ? this.readerWorkspace.write(key, value) : await this.client.request<number>({ type: 'view-update', key, value });
    this.coordinator.noteView(key, sequence); return sequence;
  }
  /** Existing view keys for this workspace, or null for local read-only views (probe per key instead). */
  async viewKeys(): Promise<Set<string> | null> { if (this.follower) return new Set(); return this.readerWorkspace ? null : new Set(await this.client.request<string[]>({ type: 'view-keys' })); }
  readView(key: string, previous = false): Promise<JsonValue | null> { if (this.follower) return Promise.resolve(key === 'project' ? this.startWorkspace : null); const local = previous ? null : this.readerWorkspace?.read(key); if (local !== null && local !== undefined) return Promise.resolve(local); return this.client.request({ type: 'view-read', key, ...(previous ? { previous: true } : {}) }); }
  async close(): Promise<void> {
    if (this.closed) return;
    await this.coordinator.handoff(async () => { try { await this.storage.close(); } finally { this.closed = true; openSessions.delete(this); this.leaveTabs(); } });
  }
  /**
   * Ends a session whose files are gone without the final save `close` needs: that save can only fail.
   * Used after its content was carried into a new repository (Save As of a project whose folder vanished).
   */
  async abandon(): Promise<void> {
    if (this.closed) return;
    try { await this.storage.close(); } finally { this.closed = true; openSessions.delete(this); this.leaveTabs(); }
  }
  private leaveTabs(): void { this.follower?.close(); this.writerSeat?.close(); }
}
