import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.unmock('../../src/stores/mediaStore');
vi.unmock('../../src/services/fileSystemService');
vi.mock('../../src/stores/mediaStore/init', () => ({ triggerTimelineSave: vi.fn(), establishTimelineCompositionSaveBaseline: vi.fn() }));
// The text raster of a text clip: a marker that records the words it was drawn with.
vi.mock('../../src/services/timeline/timelineGeneratedCanvasRuntime', async original => ({
  ...(await original<object>()),
  renderTimelineTextCanvasRuntime: vi.fn(({ textProperties }: { textProperties: { text: string } }) => ({ drawn: textProperties.text })),
}));

import { useTimelineStore } from '../../src/stores/timeline';
import { useMediaStore } from '../../src/stores/mediaStore';
import type { Composition } from '../../src/stores/mediaStore/types';
import type { TimelineClip } from '../../src/types/timeline';
import { createMockClip, createMockTrack } from '../helpers/mockData';
import { SharedProject } from '../../src/services/collab/SharedProject';
import { projectSharedChanges } from '../../src/services/collab/editorProjection';
import type { EntityDTO, JsonValue } from '../../src/services/project/repository/contracts';
import type { RepositorySession } from '../../src/services/project/repository/RepositorySession';
import { convertCompositions } from '../../src/services/project/projectCompositionSerialization';
import { encodeProjectDomains } from '../../src/services/project/repository/domains/projectDomains';
import { splitNestedDomain } from '../../src/services/project/repository/domains/nestedOwnership';
import { entityKey } from '../../src/services/project/repository/domains/jsonBoundary';
import { createSerializableTimelineState } from '../../src/stores/timeline/serialization/serializableTimelineState';
import { ProjectTransactionCoordinator, type CoordinatorStorage } from '../../src/services/project/repository/transaction/ProjectTransactionCoordinator';
import { beginEditorTransaction, cancelEditorTransaction, commitEditorTransaction, installEditorRepositorySession, isEditorCancelling, runEditorTransaction } from '../../src/services/project/repository/transaction/editorMutationRuntime';
import { withRepositoryHydration } from '../../src/services/project/repository/transaction/storeMutationBoundary';
import { aggregateWrites, readAggregate } from '../../src/collab/operations/aggregate';
import { deriveOperation } from '../../src/collab/operations/deriveOperation';

const initialTimeline = useTimelineStore.getState(), initialMedia = useMediaStore.getState();
const timeline = () => useTimelineStore.getState(), clip = (id: string) => timeline().clips.find(item => item.id === id)!;
const solid = (id: string, startTime: number) => createMockClip({ id, trackId: 'video-1', file: undefined, name: `Solid ${id}`, startTime, duration: 2, outPoint: 2, source: { type: 'solid', naturalDuration: 2 } as TimelineClip['source'], solidColor: '#ff0000' } as Partial<TimelineClip>);
const composition = (id: string, timelineData: Composition['timelineData']): Composition => ({ id, name: id, type: 'composition', parentId: null, createdAt: 0, width: 1920, height: 1080, frameRate: 25, duration: 60, backgroundColor: '#000', timelineData });
const CLIPS = entityKey('membership', 'main', 'clips');
let cleanup: (() => void) | undefined, shared: SharedProject, coordinator: ProjectTransactionCoordinator, sequence = 0, busy = false, broken = false;

function install() {
  const main = composition('main', createSerializableTimelineState(timeline())), other = composition('other', createSerializableTimelineState({ ...timeline(), clips: [], clipKeyframes: new Map() }));
  useMediaStore.setState({ compositions: [main, other], activeCompositionId: 'main', openCompositionIds: ['main'] });
  const encoded = encodeProjectDomains({ version: 1, name: 'Shared', createdAt: '2026-12-08', updatedAt: '2026-12-08', settings: { width: 1920, height: 1080, frameRate: 25, sampleRate: 48000 },
    media: [], folders: [], compositions: convertCompositions([main, other]), activeCompositionId: 'main', openCompositionIds: ['main'], expandedFolderIds: [] });
  const storage = { publishRevision: async () => {}, publishNavigation: async () => {}, publishMetadata: async () => {}, publishJournal: async () => {}, loadProjection: async () => new Map(),
    getRevision: async () => null, getRedoChild: async () => null, flushViews: async () => {}, assertOwned: () => {} } as unknown as CoordinatorStorage;
  coordinator = new ProjectTransactionCoordinator('shared', 'editor', storage, { canActivate: () => true, activate: async () => {} });
  const seed = coordinator.begin('Initial project', 'import');
  for (const [key, entity] of encoded.entities) coordinator.write(seed, key, entity);
  coordinator.commit(seed);
  cleanup = installEditorRepositorySession({ opening: { writable: true }, coordinator, updateView: async () => 1 } as unknown as RepositorySession);
  shared = SharedProject.open(coordinator, 'me', { sequence: 0, ownOrdinal: 0, lineage: [], devices: [] }, { outbox: [], nextOrdinal: 1 }, { project: changes => { if (broken) throw new Error('not shown'); projectSharedChanges(changes, coordinator.getEntities()); }, notice: () => {}, ready: () => !busy && !isEditorCancelling() });
  const member = { memberId: 'me', name: 'Me', kind: 'person', role: 'edit' } as const;
  shared.client.connect(() => {}); shared.client.receive({ type: 'welcome', lineage: [{ term: 't', at: 0 }], fork: null, member, members: [member], head: 0, floor: 0, snapshot: null, deviceSequence: 1 });
  sequence = 0;
}
/** Another member changes whole objects. */
function remote(change: Record<string, ((value: Record<string, JsonValue>) => JsonValue) | JsonValue | null>): void {
  const state = shared.client.replica.entities, after = new Map<string, EntityDTO>(state), writes = [];
  for (const [key, next] of Object.entries(change)) {
    const current = readAggregate(state, key), value = typeof next === 'function' ? next(structuredClone(current!.value) as Record<string, JsonValue>) : next;
    writes.push(...aggregateWrites(state, key, value === null ? null : { type: current?.type ?? 'clip-aggregate', value, blobs: [], references: [] }));
  }
  for (const { entityKey: key, after: value } of writes) if (value) after.set(key, value); else after.delete(key);
  const { body } = deriveOperation(writes, after, { label: 'Remote', source: 'user', createdAt: 0 })!;
  shared.client.receive({ type: 'operations', head: ++sequence, operations: [{ operationId: `r${sequence}`, deviceSequence: sequence, scope: 'edit', payload: JSON.stringify(body), sequence, acceptedAt: 0, author: { memberId: 'ben', deviceId: 'b', kind: 'person', name: 'Ben' } }] });
}
const key = (id: string) => entityKey('clip', 'main', id);
const savedClip = (id: string) => readAggregate(coordinator.getEntities(), key(id))?.value as Record<string, JsonValue> | undefined;
/** Saving from the editor must reproduce the shared content, or the next local edit would take it back. */
function expectSavedEqualsShown(): void {
  const token = beginEditorTransaction('Touch all');
  runEditorTransaction(token, () => useTimelineStore.setState({ clips: timeline().clips.map(item => ({ ...item })), tracks: timeline().tracks.map(item => ({ ...item })) }));
  const pending = shared.client.pending.length; commitEditorTransaction(token);
  expect(shared.client.pending.slice(pending).map(entry => entry.body.steps)).toEqual([]);
}

beforeEach(() => {
  withRepositoryHydration(() => useTimelineStore.setState({ ...initialTimeline, clips: [solid('a', 0), solid('b', 4)], tracks: [createMockTrack({ id: 'video-1', type: 'video' })], clipKeyframes: new Map(), duration: 60, durationLocked: true }));
  install();
});
afterEach(() => { shared.close(); cleanup?.(); cleanup = undefined; withRepositoryHydration(() => { useTimelineStore.setState(initialTimeline); useMediaStore.setState(initialMedia); }); });

describe('changes of other members in the open editor', () => {
  it('drops rendered preview frames when the open composition changes, not for one it does not show', () => {
    const cached = () => withRepositoryHydration(() => useTimelineStore.setState({ ramPreviewRange: { start: 0, end: 5 }, cachedFrameTimes: new Set([1]) }));
    cached(); remote({ [entityKey('track', 'other', 'video-1')]: value => ({ ...value, name: 'Elsewhere' }) });
    expect(timeline().ramPreviewRange).not.toBeNull();
    remote({ [key('a')]: value => ({ ...value, startTime: 10 }) });
    expect(timeline().ramPreviewRange).toBeNull(); expect(timeline().cachedFrameTimes.size).toBe(0); expectSavedEqualsShown();
  });
  it('keeps fields of a newer editor when it edits the same track or clip', () => {
    const track = entityKey('track', 'main', 'video-1'), saved = () => readAggregate(coordinator.getEntities(), track)?.value as Record<string, JsonValue>;
    remote({ [track]: value => ({ ...value, future: { level: 1 } }), [key('a')]: value => ({ ...value, future: 'x', transform: { ...(value.transform as object), future: 2 } }) });
    const pending = shared.client.pending.length;
    timeline().renameTrack('video-1', 'New name');
    useTimelineStore.setState({ clips: timeline().clips.map(item => item.id === 'a' ? { ...item, name: 'New clip name' } : item) });
    expect(saved()).toMatchObject({ name: 'New name', future: { level: 1 } });
    expect(savedClip('a')).toMatchObject({ name: 'New clip name', future: 'x', transform: { future: 2 } });
    expect(shared.client.pending.slice(pending).flatMap(entry => entry.body.steps).map(step => 'path' in step && step.path)).toEqual([['name'], ['name']]);
    expectSavedEqualsShown();
    remote({ [track]: ({ future: _, ...value }) => value });
    timeline().renameTrack('video-1', 'Third name');
    expect(saved()).not.toHaveProperty('future');
  });
  it('saves a nested field of a newer editor that the store carries along, and stops on it during development', () => {
    const encode = () => splitNestedDomain({ transform: { future: 1 } }, 'ProjectClip').content;
    expect(encode).toThrow('Unclassified nested DTO field');
    vi.stubEnv('PROD', true);
    try { expect(encode()).toEqual({ transform: { future: 1 } }); } finally { vi.unstubAllEnvs(); }
  });
  it('moves a clip without touching its loaded source, other clips or the playhead', () => {
    const { source } = clip('a'), b = clip('b'); withRepositoryHydration(() => useTimelineStore.setState({ playheadPosition: 3, isPlaying: true }));
    remote({ [key('a')]: value => ({ ...value, startTime: 10 }) });
    expect(clip('a').startTime).toBe(10); expect(clip('a').source).toBe(source); expect(clip('b')).toBe(b);
    expect(timeline()).toMatchObject({ playheadPosition: 3, isPlaying: true });
    expect(useMediaStore.getState().compositions[0]!.timelineData!.clips.find(item => item.id === 'a')!.startTime).toBe(10);
    expectSavedEqualsShown();
  });
  it('adds and removes clips at once and loads the new one afterwards', async () => {
    const fresh = { ...savedClip('a')!, id: 'c', startTime: 20, name: 'New' };
    remote({ [key('c')]: fresh, [CLIPS]: value => [...(value as unknown as JsonValue[]), { $repositoryEntity: key('c') }] });
    expect(clip('c')).toMatchObject({ startTime: 20, name: 'New' }); expectSavedEqualsShown();
    await vi.waitFor(() => expect(clip('c').isLoading).toBe(false)); expectSavedEqualsShown();
    remote({ [key('a')]: null, [CLIPS]: value => (value as unknown as { $repositoryEntity: string }[]).filter(item => item.$repositoryEntity !== key('a')) as unknown as JsonValue });
    expect(timeline().clips.map(item => item.id)).toEqual(['b', 'c']); expectSavedEqualsShown();
  });
  it('takes over keyframes and track fields', () => {
    remote({ [key('a')]: value => ({ ...value, keyframes: [{ id: 'k', property: 'opacity', time: 1, value: 0.5, easing: 'linear' }] }), [entityKey('track', 'main', 'video-1')]: value => ({ ...value, name: 'Renamed' }) });
    expect(timeline().clipKeyframes.get('a')).toMatchObject([{ id: 'k', value: 0.5 }]); expect(timeline().tracks[0]!.name).toBe('Renamed');
    expectSavedEqualsShown();
  });
  it('keeps a local edit of one clip when another clip changes during it', () => {
    const drag = beginEditorTransaction('Drag', 'gesture');
    runEditorTransaction(drag, () => timeline().updateClipTransform('a', { opacity: 0.3 }));
    remote({ [key('b')]: value => ({ ...value, startTime: 30 }) }); remote({ [key('a')]: value => ({ ...value, name: 'Theirs' }) });
    expect(clip('a')).toMatchObject({ name: 'Solid a', transform: { opacity: 0.3 } }); expect(clip('b').startTime).toBe(30);
    commitEditorTransaction(drag);
    expect(clip('a')).toMatchObject({ name: 'Theirs', transform: { opacity: 0.3 } });
    expect(shared.client.pending).toHaveLength(1); expect(shared.client.pending[0]!.body.steps.every(step => step.entity === key('a'))).toBe(true);
    expectSavedEqualsShown();
  });
  it('what waited for the editor comes along with the next change', () => {
    const fresh = (id: string, startTime: number) => ({ [key(id)]: { ...savedClip('a')!, id, startTime }, [CLIPS]: (value: unknown) => [...(value as JsonValue[]), { $repositoryEntity: key(id) }] });
    busy = true; remote(fresh('c', 20)); expect(timeline().clips).toHaveLength(2);
    busy = false; remote(fresh('d', 30));
    expect(timeline().clips.map(item => item.id)).toEqual(['a', 'b', 'c', 'd']); expectSavedEqualsShown();
  });
  it('an own edit never deletes what the editor failed to show', () => {
    broken = true; remote({ [key('c')]: { ...savedClip('a')!, id: 'c', startTime: 20 }, [CLIPS]: value => [...(value as unknown as JsonValue[]), { $repositoryEntity: key('c') }] });
    expect(timeline().clips).toHaveLength(2); broken = false;
    useTimelineStore.setState({ clips: [...timeline().clips, solid('d', 30)] });
    expect(timeline().clips.map(item => item.id).toSorted()).toEqual(['a', 'b', 'c', 'd']); expectSavedEqualsShown();
  });
  it('shows the other change after the own drag is cancelled', () => {
    const drag = beginEditorTransaction('Drag', 'gesture');
    runEditorTransaction(drag, () => timeline().updateClipTransform('a', { opacity: 0.3 }));
    remote({ [key('a')]: value => ({ ...value, name: 'Theirs' }) }); cancelEditorTransaction(drag);
    expect(clip('a')).toMatchObject({ name: 'Theirs', transform: { opacity: 1 } }); expectSavedEqualsShown();
  });
  it('updates a composition that is not open', () => {
    remote({ [entityKey('composition', 'project', 'other')]: value => ({ ...value, name: 'Second' }) });
    expect(useMediaStore.getState().compositions.map(item => item.name)).toEqual(['main', 'Second']); expectSavedEqualsShown();
  });
  it('draws the text of a text clip again when another person typed in it, so the preview shows the new words', () => {
    const raster = { drawn: 'Hello' } as unknown as HTMLCanvasElement,
      text = createMockClip({ id: 't', trackId: 'video-1', file: undefined, name: 'Hello', startTime: 8, duration: 2, outPoint: 2,
        source: { type: 'text', naturalDuration: 2, textCanvas: raster } as TimelineClip['source'], textProperties: { text: 'Hello', fontSize: 40 } } as Partial<TimelineClip>);
    shared.close(); cleanup?.();
    withRepositoryHydration(() => useTimelineStore.setState({ clips: [...timeline().clips, text] }));
    install();
    remote({ [key('a')]: value => ({ ...value, startTime: 1 }) });
    expect(clip('t').source?.textCanvas).toBe(raster);
    remote({ [key('t')]: value => ({ ...value, textProperties: { ...(value.textProperties as object), text: 'Hello world' } }) });
    expect(clip('t').textProperties?.text).toBe('Hello world');
    expect(clip('t').source?.textCanvas).toEqual({ drawn: 'Hello world' });
  });
  it('undoes an own edit in the stores and leaves the edit of the other', async () => {
    timeline().updateClipTransform('a', { opacity: 0.2 }); remote({ [key('b')]: value => ({ ...value, name: 'Theirs' }) });
    await coordinator.undo();
    expect(clip('a').transform.opacity).toBe(1); expect(clip('b').name).toBe('Theirs'); expectSavedEqualsShown();
  });
});
