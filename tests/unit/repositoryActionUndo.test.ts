import { afterEach, describe, expect, it, vi } from 'vitest';

// Real stores over a real repository coordinator: in a repository session (browser and folder projects) Undo steps
// back one revision, so every user action must land as exactly one revision. A write outside the action (after an
// await, from a timer, or a direct setState from a service) becomes its own revision, and Ctrl+Z then takes back
// only that fragment.
vi.unmock('../../src/stores/mediaStore');
vi.unmock('../../src/services/fileSystemService');
vi.mock('../../src/stores/mediaStore/init', () => ({ triggerTimelineSave: vi.fn(), establishTimelineCompositionSaveBaseline: vi.fn() }));
vi.mock('../../src/services/project/repository/artifacts/queueSourceIdentity', () => ({ queueSourceIdentity: vi.fn(() => new Promise(() => {})) }));

import { useTimelineStore, DEFAULT_TRANSFORM } from '../../src/stores/timeline';
import { useMediaStore } from '../../src/stores/mediaStore';
import { ProjectTransactionCoordinator, type CoordinatorStorage, type LogicalRevision } from '../../src/services/project/repository/transaction/ProjectTransactionCoordinator';
import { installEditorRepositorySession } from '../../src/services/project/repository/transaction/editorMutationRuntime';
import { createEditorRepositoryActivation } from '../../src/services/project/repository/transaction/editorProjectionActivation';
import { navigateEditorHistory } from '../../src/services/project/repository/transaction/editorHistory';
import { withRepositoryHydration } from '../../src/services/project/repository/transaction/storeMutationBoundary';
import { getUnscopedEditorWrites, resetUnscopedEditorWrites } from '../../src/services/project/repository/transaction/editorUnscopedWrites';
import { encodeProjectDomains } from '../../src/services/project/repository/domains/projectDomains';
import { convertMediaFiles } from '../../src/services/project/projectMediaSerialization';
import { convertCompositions } from '../../src/services/project/projectCompositionSerialization';
import { createSerializableTimelineState } from '../../src/stores/timeline/serialization/serializableTimelineState';
import { gradeWholeCamera, releaseCameraGrade } from '../../src/services/colorGrades/cameraColorGrade';
import { copyLocalColorGradeToRemote, copyRemoteColorGradeToLocal, setClipColorGradeMode } from '../../src/services/colorGrades/remoteColorGradeCommands';
import { setMediaDataLevels } from '../../src/services/mediaRuntime/mediaDataLevels';
import { canonicalJson } from '../../src/services/project/repository/segments/canonical';
import type { RepositorySession } from '../../src/services/project/repository/RepositorySession';
import type { EntityDTO } from '../../src/services/project/repository/contracts';
import type { Composition, MediaFile } from '../../src/stores/mediaStore/types';
import type { TimelineClip, TimelineTrack } from '../../src/types/timeline';

const initialTimeline = useTimelineStore.getState(), initialMedia = useMediaStore.getState();
let cleanup: (() => void) | undefined;
afterEach(() => { cleanup?.(); cleanup = undefined; resetUnscopedEditorWrites(); useTimelineStore.setState(initialTimeline); useMediaStore.setState(initialMedia); });

const media = { id: 'm1', name: 'm1.mp4', type: 'video', parentId: null, createdAt: 0, file: new File(['x'], 'm1.mp4', { type: 'video/mp4' }), url: 'blob:m1',
  duration: 20, width: 64, height: 64, fps: 25, fileSize: 1, hasAudio: true, videoCodecId: 'mxf:avc-intra' } as unknown as MediaFile;
const tracks = [
  { id: 'v1', name: 'Video 1', type: 'video', height: 60, muted: false, visible: true, solo: false },
  { id: 'a1', name: 'Audio 1', type: 'audio', height: 40, muted: false, visible: true, solo: false },
] as TimelineTrack[];
const clip = (id: string, trackId: string, start: number, extra: Partial<TimelineClip> = {}) => ({
  id, trackId, name: 'm1.mp4', mediaFileId: 'm1', startTime: start, duration: 5, inPoint: 0, outPoint: 5,
  source: { type: trackId === 'v1' ? 'video' : 'audio', mediaFileId: 'm1', naturalDuration: 20 },
  transform: structuredClone(DEFAULT_TRANSFORM), effects: [], ...extra,
}) as unknown as TimelineClip;

/** A browser project with one video clip and its sound (v, a) and a second video clip (w), opened in a repository session. */
async function openProject() {
  withRepositoryHydration(() => useTimelineStore.setState({
    tracks, clips: [clip('v', 'v1', 0, { linkedClipId: 'a' }), clip('a', 'a1', 0, { linkedClipId: 'v' }), clip('w', 'v1', 8)],
    clipKeyframes: new Map(), selectedClipIds: new Set(), playheadPosition: 1,
  }));
  const owner: Composition = { id: 'comp', name: 'C', type: 'composition', parentId: null, createdAt: 0, width: 1920, height: 1080, frameRate: 25, duration: 30,
    backgroundColor: '#000', timelineData: createSerializableTimelineState(useTimelineStore.getState()) };
  withRepositoryHydration(() => useMediaStore.setState({ files: [media], compositions: [owner], activeCompositionId: owner.id }));
  const encoded = encodeProjectDomains({ version: 1, name: 'Undo', createdAt: '2026-12-09', updatedAt: '2026-12-09',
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
  const coordinator = new ProjectTransactionCoordinator('undo', 'editor', storage, createEditorRepositoryActivation());
  const seed = coordinator.begin('Initial', 'import');
  for (const [key, entity] of encoded.entities) coordinator.write(seed, key, entity);
  await coordinator.flush(coordinator.commit(seed).receipt);
  const session = { opening: { writable: true }, coordinator, updateView: async () => 1, readView: async () => null,
    client: { readJournal: async () => null, readView: async () => null } } as unknown as RepositorySession;
  cleanup = installEditorRepositorySession(session, {});
  return { userRevisions: async () => { await coordinator.flush(); return revisions.filter(revision => revision.source !== 'background').map(revision => revision.label); } };
}

const T = () => useTimelineStore.getState();
const effectsOf = (id: string) => T().clips.find(candidate => candidate.id === id)!.effects;
/** What a user sees of the project: clips with their timing, effects, links, grades and audio state, and the media files' settings. */
function shown(): string {
  const clips = T().clips.map(item => ({ ...item, mask: (item.masks ?? []).length, masks: undefined, runtime: undefined }))
    .map(({ id, trackId, startTime, duration, effects, linkedClipId, linkedGroupId, colorCorrection, colorGradeMode, localColorCorrection, audioState, mask, parentClipId }) =>
      ({ id, trackId, startTime, duration, effects: effects?.map(effect => [effect.type, effect.enabled, effect.params]), linkedClipId, linkedGroupId,
        colorCorrection, colorGradeMode, localColorCorrection, audioState, mask, parentClipId }))
    .toSorted((first, second) => first.id.localeCompare(second.id));
  const files = useMediaStore.getState().files.map(({ id, dataLevels, remoteColorGrade }) => ({ id, dataLevels, remoteColorGrade }));
  return canonicalJson({ clips, regions: T().videoBakeRegions, files });
}
const tick = () => new Promise(resolve => setTimeout(resolve, 0));

/** `red`: known to create a write outside the action today; the case shows the defect until it is fixed. */
interface UndoCase { action: string; run: () => unknown; prepare?: () => unknown; red?: true }
const cases: UndoCase[] = [
  { action: 'add an effect', run: () => T().addClipEffect('v', 'blur') },
  { action: 'change an effect', prepare: () => T().addClipEffect('v', 'blur'), run: () => T().updateClipEffect('v', effectsOf('v')[0]!.id, { radius: 7 }) },
  { action: 'switch an effect off', prepare: () => T().addClipEffect('v', 'blur'), run: () => T().setClipEffectEnabled('v', effectsOf('v')[0]!.id, false) },
  { action: 'reorder effects', prepare: () => { T().addClipEffect('v', 'blur'); T().addClipEffect('v', 'invert'); }, run: () => T().reorderClipEffect('v', effectsOf('v')[1]!.id, 0) },
  { action: 'remove an effect', prepare: () => T().addClipEffect('v', 'blur'), run: () => T().removeClipEffect('v', effectsOf('v')[0]!.id) },
  { action: 'add an audio effect', run: () => T().addClipAudioEffectInstance('a', 'audio-eq') },
  { action: 'mute a clip', run: () => T().setClipAudioMuted('a', true) },
  { action: 'link clips', run: () => T().linkClips(['v', 'w']) },
  { action: 'unlink clips', run: () => T().unlinkClips(['v']) },
  { action: 'paste effects', prepare: () => { T().addClipEffect('v', 'blur'); T().copyClipEffects('v'); }, run: () => T().pasteClipEffects(['w']) },
  { action: 'paste a color grade', prepare: () => T().copyClipColor('v'), run: () => T().pasteClipColor(['w']) },
  { action: 'mark a composition bake region', run: () => T().addCompositionVideoBakeRegion(1, 2) },
  { action: 'remove a composition bake region', prepare: () => T().addCompositionVideoBakeRegion(1, 2), run: () => T().removeCompositionVideoBakeRegion(T().videoBakeRegions[0]!.id) },
  { action: 'set a motion parent', run: () => T().setClipParent('w', 'v') },
  { action: 'ripple delete', run: () => T().rippleDeleteSelection(['w']) },
  { action: 'grade the whole camera', red: true, run: () => gradeWholeCamera('v') },
  { action: 'grade clips separately', red: true, prepare: () => gradeWholeCamera('v'), run: () => releaseCameraGrade('v') },
  { action: 'use the remote grade', red: true, run: () => setClipColorGradeMode('w', 'remote') },
  { action: 'copy the local grade to remote', red: true, run: () => copyLocalColorGradeToRemote('v') },
  { action: 'copy the remote grade to local', red: true, prepare: () => { setClipColorGradeMode('w', 'remote'); T().addColorNode('v'); copyLocalColorGradeToRemote('v'); }, run: () => copyRemoteColorGradeToLocal('w') },
  { action: 'set full data levels', red: true, run: () => setMediaDataLevels('m1', 'full') },
];

describe('one Undo step per user action in a repository session', () => {
  const check = async ({ run, prepare }: UndoCase) => {
    const project = await openProject();
    if (prepare) { await prepare(); await tick(); }
    resetUnscopedEditorWrites();
    const before = shown(), revisionsBefore = (await project.userRevisions()).length;
    await run(); await tick();
    const added = (await project.userRevisions()).slice(revisionsBefore);
    expect(shown(), 'the action changed nothing').not.toBe(before);
    expect(getUnscopedEditorWrites(), 'writes outside the action').toEqual([]);
    expect(added, 'Undo steps the action created').toHaveLength(1);
    await navigateEditorHistory('undo'); await tick();
    expect(shown(), 'one Ctrl+Z restores the project').toBe(before);
  };
  it.each(cases.filter(item => !item.red))('$action', check);
  it.fails.each(cases.filter(item => item.red))('$action (known defect: writes outside the action)', check);

  it('names a write outside any action once per caller, with its fields', async () => {
    await openProject();
    resetUnscopedEditorWrites();
    function moveFromAService(to: number) { useTimelineStore.setState(state => ({ clips: state.clips.map(item => item.id === 'w' ? { ...item, startTime: to } : item) })); }
    moveFromAService(9); moveFromAService(10);
    const writes = getUnscopedEditorWrites();
    expect(writes).toHaveLength(1);
    expect(writes[0]).toMatchObject({ domain: 'timeline', fields: expect.arrayContaining(['clips']) });
    expect(writes[0]!.caller).toContain('moveFromAService');
  });
});
