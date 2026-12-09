import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  RepositoryError,
  SHARED_CAPABILITY,
  type RepositoryBackend,
  type RepositoryDescriptor,
  type NavigationPayload,
  type RevisionMetadata,
  type RepositoryOwner,
} from '../../src/services/project/repository/contracts';
import { RepositoryPersistence } from '../../src/services/project/repository/persistence/RepositoryPersistence';
import { draftPublication } from '../../src/services/project/repository/persistence/draftPublication';
import { readRecord } from '../../src/services/project/repository/segments/recordSegment';
import {
  materializeEntityReferences,
  materializeProjection,
} from '../../src/services/project/repository/persistence/projection';
import { WorkerCoordinatorStorage } from '../../src/services/project/repository/transaction/WorkerCoordinatorStorage';
import { RepositorySession } from '../../src/services/project/repository/RepositorySession';
import {
  readKeepVersionRequest,
  readPreviousVersionPin,
  writePreviousVersionPin,
} from '../../src/services/project/repository/persistence/previousVersionPin';
import { keepPendingProjectVersion } from '../../src/services/collab/keepVersion';
import {
  keepPreviousProjectVersion,
  openPreviousProjectVersion,
  readOpenPreviousVersion,
  returnToLatestProjectVersion,
} from '../../src/services/project/repository/lifecycle/previousVersion';
import type { StorageOpenResult, StorageRequest } from '../../src/services/project/repository/storageWorkerProtocol';
import type { StorageWorkerClient } from '../../src/services/project/repository/persistence/StorageWorkerClient';

const worker = vi.hoisted(() => ({ client: null as unknown }));
vi.mock('../../src/services/project/repository/persistence/StorageWorkerClient', () => ({
  StorageWorkerClient: class {
    constructor() {
      return worker.client;
    }
  },
}));

const owner: RepositoryOwner = { writerEpoch: 'writer', assertOwned() {}, async release() {} };
const value = (text: string) => ({ type: 'fixture', schemaVersion: 1, value: text, references: [], blobs: [] });

/** A real repository in memory; the storage worker is replaced by direct calls. */
async function fixture(shared = false) {
  const descriptor: RepositoryDescriptor = {
    format: 'masterselects-repository',
    formatVersion: 1,
    repositoryId: shared ? 'previous-shared' : 'previous',
    lineageId: 'previous',
    requiredReaderCapabilities: shared ? [SHARED_CAPABILITY] : [],
    requiredWriterCapabilities: [],
  };
  const files = new Map<string, Uint8Array>();
  const backend: RepositoryBackend = {
    locationId: 'previous',
    capabilities: { rangeReads: true, immutableWrites: true, replaceViewSlots: true, ownership: true, durability: 'stream-close' },
    async acquireOwner() {
      return owner;
    },
    async stat(path) {
      const file = files.get(path);
      return file ? { length: file.length } : null;
    },
    async read(path, offset = 0, length) {
      const bytes = files.get(path);
      if (!bytes) throw new RepositoryError('io', 'Missing file');
      return bytes.slice(offset, length === undefined ? undefined : offset + length);
    },
    async list(prefix, cursor, limit = 128) {
      const names = [...files.keys()].filter(path => path.startsWith(prefix) && (!cursor || path > cursor)).toSorted();
      return { paths: names.slice(0, limit), nextCursor: names.length > limit ? names[limit - 1] : null };
    },
    async writeNew(path, chunks) {
      if (files.has(path)) throw new RepositoryError('conflict', 'Immutable destination');
      const parts: Uint8Array[] = [];
      for await (const part of chunks) parts.push(part);
      const bytes = new Uint8Array(parts.reduce((size, part) => size + part.length, 0));
      let offset = 0;
      for (const part of parts) {
        bytes.set(part, offset);
        offset += part.length;
      }
      files.set(path, bytes);
    },
    async replaceViewSlot() {},
    async removeUnpublished() {},
  };
  let persistence = new RepositoryPersistence(backend, descriptor, owner, { sessionEpoch: 'first' });
  let recovery = await persistence.recover();
  const reopen = async () => {
    persistence = new RepositoryPersistence(backend, descriptor, owner, { sessionEpoch: crypto.randomUUID() });
    recovery = await persistence.recover();
  };
  /** Where each saved revision lies, as the storage worker's index knows it. */
  const revisions = new Map<string, RevisionMetadata>();
  const client = {
    errorCode: null,
    close: vi.fn(async () => {}),
    async request(request: StorageRequest) {
      if (request.type === 'open') return { writable: true, locationId: 'previous', writerEpoch: owner.writerEpoch, recovery } satisfies StorageOpenResult;
      if (request.type === 'view-flush') return;
      if (request.type === 'record') return readRecord(backend, request.reference);
      if (request.type === 'revision') return revisions.get(request.revisionId) ?? null;
      if (request.type === 'projection') return materializeProjection(backend, request.reference, recovery.checkpoints);
      if (request.type === 'projection-references') return materializeEntityReferences(backend, request.reference, recovery.checkpoints);
      if (request.type === 'publish') {
        const result = await persistence.publish(draftPublication(request.batch));
        recovery = await persistence.recover();
        return result;
      }
      throw new Error(`Unexpected request ${request.type}`);
    },
  } as unknown as StorageWorkerClient;
  worker.client = client;

  /** Saves the revisions one after another, each setting the project value. */
  const save = async (...texts: string[]) => {
    const storage = new WorkerCoordinatorStorage(client, { writable: true, locationId: 'previous', writerEpoch: owner.writerEpoch, recovery });
    let parent: string | null = null;
    for (const [index, text] of texts.entries()) {
      const revisionId = `r${index}`;
      await storage.publishRevision(
        { revisionId, transactionId: `t${index}`, parentRevisionId: parent, label: text, source: 'user', createdAt: index,
          changes: [{ entityKey: 'value', before: parent ? value(texts[index - 1]!) : null, after: value(text) }] },
        'workspace', {}, index + 1,
      );
      const navigation = await readRecord(backend, recovery.heads['navigation:workspace']!);
      revisions.set(revisionId, {
        revisionId, parentRevisionId: parent, reference: (navigation.payload as unknown as NavigationPayload).revision,
        label: text, source: 'user', createdAt: index, operationSequence: index + 1, changedEntities: ['value'],
      } as RevisionMetadata);
      parent = revisionId;
    }
    await reopen();
  };
  const open = async () => {
    await reopen();
    return RepositorySession.open({
      descriptor,
      workspaceId: 'workspace',
      location: { kind: 'opfs', directoryName: 'previous' } as never,
      activation: { canActivate: () => true, activate: async () => {} },
    });
  };
  /** Closes after everything queued is stored, like leaving the page after a save. */
  const close = async (session: RepositorySession) => {
    await session.coordinator.flush();
    await session.close();
  };
  return { descriptor, save, open, close };
}

const shown = (session: RepositorySession) => session.coordinator.getProjection().entities.get('value')?.value;
const noReload = () => {};

afterEach(() => localStorage.clear());

describe('open previous version', () => {
  it('opens the version before a saved crash, keeps the newer one, and returns to it', async () => {
    const f = await fixture();
    await f.save('good', 'crashes');
    let session = await f.open();
    expect(shown(session)).toBe('crashes');

    expect(await openPreviousProjectVersion(session, noReload)).toBe('reloading');
    expect(readPreviousVersionPin('previous')).toMatchObject({ latest: 'r1', steps: 1 });
    await f.close(session);

    session = await f.open();
    expect(shown(session)).toBe('good');
    expect(session.opening.writable).toBe(true);
    expect(readOpenPreviousVersion(session)).toMatchObject({ revisionId: 'r0', latest: 'r1', steps: 1, readOnly: false });
    // Like a saved Undo: Redo leads to the newer version, which was not deleted.
    expect(await session.coordinator.getNavigationAvailability()).toMatchObject({ canRedo: true });
    await f.close(session);

    // Back to latest opens the newest version again and drops the mark.
    session = await f.open();
    returnToLatestProjectVersion(session, noReload);
    await f.close(session);
    session = await f.open();
    expect(shown(session)).toBe('crashes');
    expect(readPreviousVersionPin('previous')).toBeNull();

    // The position itself is stored like an Undo: also without the mark the project opens at the older version.
    expect(await openPreviousProjectVersion(session, noReload)).toBe('reloading');
    await f.close(session);
    await f.close(await f.open());
    writePreviousVersionPin('previous', null);
    session = await f.open();
    expect(shown(session)).toBe('good');
    expect(session.previousVersion).toBeNull();
    await f.close(session);
  }, 60000);

  it('goes one version further back with every press', async () => {
    const f = await fixture();
    await f.save('first', 'second', 'crashes');
    let session = await f.open();
    await openPreviousProjectVersion(session, noReload);
    await f.close(session);
    session = await f.open();
    expect(shown(session)).toBe('second');
    await openPreviousProjectVersion(session, noReload);
    await f.close(session);
    session = await f.open();
    expect(shown(session)).toBe('first');
    expect(session.previousVersion).toMatchObject({ steps: 2, latest: 'r2' });
    await f.close(session);
  }, 60000);

  it('says so when there is no older version', async () => {
    const f = await fixture();
    await f.save('crashes');
    const session = await f.open();
    expect(await openPreviousProjectVersion(session, noReload)).toBe('no-older-version');
    expect(readPreviousVersionPin('previous')).toBeNull();
    await f.close(session);
  }, 60000);

  it('drops the mark once the older version of a local project is edited', async () => {
    const f = await fixture();
    await f.save('good', 'crashes');
    let session = await f.open();
    await openPreviousProjectVersion(session, noReload);
    await f.close(session);
    session = await f.open();
    await session.coordinator.flush();
    session.coordinator.restore({ revisionId: 'edited', generation: 9, entities: new Map() }, 99);
    expect(readOpenPreviousVersion(session)).toBeNull();
    expect(readPreviousVersionPin('previous')).toBeNull();
    await session.close();
  }, 60000);

  it('shows an older version of a shared project on this device only, read-only, without moving its position', async () => {
    const f = await fixture(true);
    await f.save('good', 'crashes');
    let session = await f.open();
    await openPreviousProjectVersion(session, noReload);
    await f.close(session);

    session = await f.open();
    expect(shown(session)).toBe('good');
    expect(session.opening.writable).toBe(false);
    expect(session.writerSeat).toBeNull();
    expect(readOpenPreviousVersion(session)).toMatchObject({ readOnly: true, newerAvailable: false, steps: 1 });
    await session.close();

    // Nothing was stored: without the mark the project opens where everybody else is.
    writePreviousVersionPin('previous-shared', null);
    session = await f.open();
    expect(shown(session)).toBe('crashes');
    await f.close(session);
  }, 60000);

  it('keeps the older version of a shared project: opens at the newest one and sends the way back once', async () => {
    const f = await fixture(true);
    await f.save('good', 'crashes');
    let session = await f.open();
    // Not offered for the newest version or a local older version.
    expect(keepPreviousProjectVersion(session, noReload)).toBe(false);
    await openPreviousProjectVersion(session, noReload);
    await f.close(session);

    session = await f.open();
    const reload = vi.fn();
    expect(keepPreviousProjectVersion(session, reload)).toBe(true);
    expect(reload).toHaveBeenCalledOnce();
    expect(readPreviousVersionPin('previous-shared')).toBeNull();
    expect(readKeepVersionRequest('previous-shared')).toMatchObject({ steps: 1 });
    await session.close();

    // The project opens writable at the newest version; the room then gets the older one as an edit.
    session = await f.open();
    expect(session.opening.writable).toBe(true);
    expect(shown(session)).toBe('crashes');
    const sent: unknown[] = [];
    const project = { restoreVersion: (target: ReadonlyMap<string, { value: unknown }>, label: string) => { sent.push([target.get('value')?.value, label]); return 1; } };
    expect(await keepPendingProjectVersion(session, project)).toBe('kept');
    expect(sent).toEqual([['good', 'Keep older version (1 step back)']]);
    expect(readKeepVersionRequest('previous-shared')).toBeNull();
    expect(await keepPendingProjectVersion(session, project)).toBe('none');
    await f.close(session);
  }, 60000);
});
