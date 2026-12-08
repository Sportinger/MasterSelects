import { renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.unmock('../../src/stores/mediaStore');
vi.unmock('../../src/services/fileSystemService');
vi.mock('../../src/stores/mediaStore/init', () => ({ triggerTimelineSave: vi.fn(), establishTimelineCompositionSaveBaseline: vi.fn() }));

import { usePreparedColorGrade } from '../../src/components/panels/color/usePreparedColorGrade';
import { convertCompositions } from '../../src/services/project/projectCompositionSerialization';
import { RepositoryError } from '../../src/services/project/repository/contracts';
import { encodeProjectDomains } from '../../src/services/project/repository/domains/projectDomains';
import type { RepositorySession } from '../../src/services/project/repository/RepositorySession';
import { installEditorRepositorySession } from '../../src/services/project/repository/transaction/editorMutationRuntime';
import { ProjectTransactionCoordinator, type CoordinatorStorage, type LogicalEntityChange } from '../../src/services/project/repository/transaction/ProjectTransactionCoordinator';
import { withRepositoryHydration } from '../../src/services/project/repository/transaction/storeMutationBoundary';
import { useMediaStore } from '../../src/stores/mediaStore';
import type { Composition } from '../../src/stores/mediaStore/types';
import { useTimelineStore } from '../../src/stores/timeline';
import { createSerializableTimelineState } from '../../src/stores/timeline/serialization/serializableTimelineState';
import type { TimelineClip } from '../../src/types/timeline';
import { createMockClip, createMockTrack } from '../helpers/mockData';

const initialTimeline = useTimelineStore.getState(), initialMedia = useMediaStore.getState();
const grade = () => useTimelineStore.getState().clips[0]!.colorCorrection;
let cleanup: () => void, coordinator: ProjectTransactionCoordinator, revisions: string[];

beforeEach(() => {
  const clip = createMockClip({ id: 'a', trackId: 'video-1', file: undefined, duration: 2, outPoint: 2, solidColor: '#ff0000', source: { type: 'solid', naturalDuration: 2 } as TimelineClip['source'] });
  withRepositoryHydration(() => useTimelineStore.setState({ ...initialTimeline, clips: [clip], tracks: [createMockTrack({ id: 'video-1', type: 'video' })], clipKeyframes: new Map() }));
  const main: Composition = { id: 'main', name: 'main', type: 'composition', parentId: null, createdAt: 0, width: 1920, height: 1080, frameRate: 25, duration: 60, backgroundColor: '#000', timelineData: createSerializableTimelineState(useTimelineStore.getState()) };
  useMediaStore.setState({ compositions: [main], activeCompositionId: 'main', openCompositionIds: ['main'] });
  const { entities } = encodeProjectDomains({ version: 1, name: 'Color', createdAt: '2026-12-08', updatedAt: '2026-12-08', settings: { width: 1920, height: 1080, frameRate: 25, sampleRate: 48000 },
    media: [], folders: [], compositions: convertCompositions([main]), activeCompositionId: 'main', openCompositionIds: ['main'], expandedFolderIds: [] });
  const storage = { publishRevision: async () => {}, publishNavigation: async () => {}, publishMetadata: async () => {}, publishJournal: async () => {}, loadProjection: async () => new Map(),
    getRevision: async () => null, getRedoChild: async () => null, flushViews: async () => {}, assertOwned: () => {} } as unknown as CoordinatorStorage;
  coordinator = new ProjectTransactionCoordinator('color', 'editor', storage, { canActivate: () => true, activate: async () => {} });
  const seed = coordinator.begin('Initial project', 'import');
  for (const [key, entity] of entities) coordinator.write(seed, key, entity);
  coordinator.commit(seed);
  revisions = [];
  const target = coordinator as unknown as { appendRevision(id: string, label: string, source: string, changes: LogicalEntityChange[], bytes: number): void }, append = target.appendRevision.bind(coordinator);
  target.appendRevision = (id, label, source, changes, bytes) => { revisions.push(source); append(id, label, source, changes, bytes); };
  cleanup = installEditorRepositorySession({ opening: { writable: true }, coordinator, updateView: async () => 1 } as unknown as RepositorySession);
});
afterEach(() => { vi.restoreAllMocks(); cleanup(); withRepositoryHydration(() => { useTimelineStore.setState(initialTimeline); useMediaStore.setState(initialMedia); }); });

describe('opening a color panel', () => {
  it('stores a neutral grade without an Undo step, and only once', () => {
    renderHook(() => usePreparedColorGrade('a')); renderHook(() => usePreparedColorGrade('a'));
    expect(grade()).toBeDefined(); expect(revisions).toEqual(['background']);
  });

  it.each(['Project activation or handoff is in progress', 'This project is read-only in this tab'])('works while the project takes no writes: %s', message => {
    vi.spyOn(coordinator, 'assertMutable').mockImplementation(() => { throw new RepositoryError('ownership', message); });
    expect(() => useTimelineStore.getState().ensureColorCorrection('a')).toThrow(message);
    expect(() => renderHook(() => usePreparedColorGrade('a'))).not.toThrow();
    expect(revisions).toEqual([]);
  });
});
