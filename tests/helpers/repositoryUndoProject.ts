// A one-clip browser project for undo tests: seeded stores, and optionally a repository session over a real
// coordinator (revisions kept in memory). Test files must unmock the media store themselves (vi.unmock is per file).
import { useTimelineStore, DEFAULT_TRANSFORM } from '../../src/stores/timeline';
import { useMediaStore } from '../../src/stores/mediaStore';
import { ProjectTransactionCoordinator, type CoordinatorStorage, type LogicalRevision } from '../../src/services/project/repository/transaction/ProjectTransactionCoordinator';
import { installEditorRepositorySession } from '../../src/services/project/repository/transaction/editorMutationRuntime';
import { createEditorRepositoryActivation } from '../../src/services/project/repository/transaction/editorProjectionActivation';
import { withRepositoryHydration } from '../../src/services/project/repository/transaction/storeMutationBoundary';
import { encodeProjectDomains } from '../../src/services/project/repository/domains/projectDomains';
import { convertMediaFiles } from '../../src/services/project/projectMediaSerialization';
import { convertCompositions } from '../../src/services/project/projectCompositionSerialization';
import { createSerializableTimelineState } from '../../src/stores/timeline/serialization/serializableTimelineState';
import type { RepositorySession } from '../../src/services/project/repository/RepositorySession';
import type { EntityDTO } from '../../src/services/project/repository/contracts';
import type { Composition, MediaFile } from '../../src/stores/mediaStore/types';
import type { TimelineClip, TimelineTrack } from '../../src/types/timeline';

const media = { id: 'm1', name: 'm1.mp4', type: 'video', parentId: null, createdAt: 0, file: new File(['x'], 'm1.mp4', { type: 'video/mp4' }), url: 'blob:m1',
  duration: 20, width: 64, height: 64, fps: 25, fileSize: 1, hasAudio: false } as unknown as MediaFile;
const tracks = [{ id: 'v1', name: 'Video 1', type: 'video', height: 60, muted: false, visible: true, solo: false }] as TimelineTrack[];
const clip = { id: 'v', trackId: 'v1', name: 'm1.mp4', mediaFileId: 'm1', startTime: 0, duration: 5, inPoint: 0, outPoint: 5,
  source: { type: 'video', mediaFileId: 'm1', naturalDuration: 20 }, transform: structuredClone(DEFAULT_TRANSFORM), effects: [] } as unknown as TimelineClip;

export function seedStores(): Composition {
  withRepositoryHydration(() => useTimelineStore.setState({ tracks, clips: [clip], clipKeyframes: new Map(), selectedClipIds: new Set(), zoom: 50, scrollX: 0 }));
  const owner: Composition = { id: 'comp', name: 'C', type: 'composition', parentId: null, createdAt: 0, width: 1920, height: 1080, frameRate: 25, duration: 30,
    backgroundColor: '#000', timelineData: createSerializableTimelineState(useTimelineStore.getState()) };
  withRepositoryHydration(() => useMediaStore.setState({ files: [media], compositions: [owner], activeCompositionId: owner.id }));
  return owner;
}

/** Opens the seeded project in a repository session; `cleanup` uninstalls it. */
export async function openRepositoryProject() {
  const owner = seedStores();
  const encoded = encodeProjectDomains({ version: 1, name: 'View', createdAt: '2026-12-09', updatedAt: '2026-12-09',
    settings: { width: 1920, height: 1080, frameRate: 25, sampleRate: 48000 }, media: convertMediaFiles([media]), folders: [],
    compositions: convertCompositions([owner]), activeCompositionId: owner.id, openCompositionIds: [owner.id], expandedFolderIds: [] });
  const revisions: LogicalRevision[] = [], projections = new Map<string, ReadonlyMap<string, EntityDTO>>();
  const storage = {
    publishRevision: async (revision: LogicalRevision) => {
      const entities = new Map(revision.parentRevisionId ? projections.get(revision.parentRevisionId) : []);
      for (const change of revision.changes) { if (change.after) entities.set(change.entityKey, change.after); else entities.delete(change.entityKey); }
      revisions.push(revision); projections.set(revision.revisionId, entities);
    },
    publishNavigation: async () => {}, publishMetadata: async () => {}, publishJournal: async () => {},
    loadProjection: async (id: string) => projections.get(id) ?? new Map(),
    getRevision: async (id: string) => revisions.find(revision => revision.revisionId === id) ?? null,
    getRedoChild: async (id: string) => revisions.filter(revision => revision.parentRevisionId === id).at(-1)?.revisionId ?? null,
    flushViews: async () => {}, assertOwned: () => {},
  } as unknown as CoordinatorStorage;
  const coordinator = new ProjectTransactionCoordinator('view', 'editor', storage, createEditorRepositoryActivation());
  const seed = coordinator.begin('Initial', 'import');
  for (const [key, entity] of encoded.entities) coordinator.write(seed, key, entity);
  await coordinator.flush(coordinator.commit(seed).receipt);
  const session = { opening: { writable: true }, coordinator, updateView: async () => 1, readView: async () => null,
    client: { readJournal: async () => null, readView: async () => null } } as unknown as RepositorySession;
  const cleanup = installEditorRepositorySession(session, {});
  const userRevisionList = async () => { await coordinator.flush(); return revisions.filter(revision => revision.source !== 'background'); };
  return { cleanup, userRevisions: async () => (await userRevisionList()).length,
    /** Labels and changed entity keys of the user revisions, to see where a step split. */
    userRevisionLabels: async () => (await userRevisionList()).map(revision => `${revision.label}: ${revision.changes.map(change => change.entityKey).join(', ')}`) };
}
