import { afterEach, describe, expect, it, vi } from 'vitest';

// Real stores over a real repository coordinator: in a repository session (browser and folder projects) Undo steps
// back one revision, so every user action must land as exactly one revision. A write outside the action (after an
// await, from a timer, or a direct setState from a service) becomes its own revision, and Ctrl+Z then takes back
// only that fragment.
vi.unmock('../../src/stores/mediaStore');
vi.unmock('../../src/services/fileSystemService');
vi.mock('../../src/stores/mediaStore/init', () => ({
  triggerTimelineSave: vi.fn(),
  establishTimelineCompositionSaveBaseline: vi.fn(),
}));
const syncTarget = vi.hoisted(() => ({ start: 10 }));
vi.mock('../../src/services/audioSync', async original => ({
  ...(await original<object>()),
  audioSync: {
    syncTimelineClipsViaAudio: vi.fn(async () => ({
      masterClipId: 'a',
      masterAudioClipId: 'a',
      failures: [],
      alignments: [
        {
          clipId: 'a',
          audioClipId: 'a',
          offsetSeconds: 0,
          targetStartTime: 0,
          peakRatio: 1,
          confidence: 'high',
          method: 'cross-correlation',
        },
        {
          clipId: 'b',
          audioClipId: 'b',
          offsetSeconds: 2,
          targetStartTime: syncTarget.start,
          peakRatio: 1,
          confidence: 'high',
          method: 'cross-correlation',
        },
      ],
    })),
  },
}));
const diagnostics = vi.hoisted(() => ({ report: vi.fn() }));
vi.mock('../../src/services/diagnostics/diagnosticReporter', async original => ({
  ...(await original<object>()),
  reportRuntimeError: diagnostics.report,
}));
// Baking audio: render and decode are browser work; the import path, its store writes and the clip change stay real.
vi.mock('../../src/engine/audio/AudioExtractor', () => ({
  AudioExtractor: class {},
  audioExtractor: { extractAudio: vi.fn(async () => ({})) },
}));
vi.mock('../../src/services/audio/ClipAudioRenderService', () => ({
  ClipAudioRenderService: class {
    async render() {
      return { buffer: { duration: 3 } };
    }
  },
}));
vi.mock('../../src/engine/audio/AudioFileEncoder', () => ({
  encodeAudioBufferToWavBlob: vi.fn(() => new Blob(['wav'], { type: 'audio/wav' })),
}));
// Switching a media source probes the file and makes a playable URL: browser work.
vi.mock('../../src/stores/mediaStore/helpers/mediaInfoHelpers', async original => ({
  ...(await original<object>()),
  getMediaInfo: vi.fn(async () => ({ videoCodecId: 'avc1', codec: 'H.264', fps: 30 })),
}));
vi.mock('../../src/services/project/mediaObjectUrlManager', async original => ({
  ...(await original<object>()),
  createRenderablePrimaryMediaObjectUrl: vi.fn(async () => 'blob:m1-original'),
}));
vi.mock('../../src/services/depthEstimation/bakeDepthVideo', () => ({
  bakeDepthVideo: vi.fn(async () => new Blob(['depth'], { type: 'video/mp4' })),
}));
vi.mock('../../src/services/project/mediaSourceValidation', async original => ({
  ...(await original<object>()),
  readMediaSourceFingerprint: vi.fn(async () => 'f'.repeat(64)),
}));
vi.mock('../../src/services/audio/timelineWaveformPyramidCache', async original => ({
  ...(await original<object>()),
  generateTimelineWaveformAnalysisForFile: vi.fn(async () => ({})),
}));
vi.mock('../../src/stores/mediaStore/helpers/importPipeline', async original => ({
  ...(await original<object>()),
  processImport: vi.fn(async ({ file, id, parentId }: { file: File; id: string; parentId: string | null }) => {
    await new Promise(resolve => setTimeout(resolve, 0));
    return {
      mediaFile: {
        id,
        name: file.name,
        type: file.type.startsWith('video/') ? 'video' : 'audio',
        parentId,
        createdAt: 1,
        file,
        url: `blob:${id}`,
        duration: 3,
        fileSize: file.size,
        hasAudio: true,
      },
    };
  }),
}));
// A thumbnail needs a video decoder: here it is made at once.
vi.mock('../../src/stores/mediaStore/helpers/thumbnailHelpers', async original => ({
  ...(await original<object>()),
  createThumbnail: vi.fn(async () => 'data:image/jpeg;base64,AA'),
  handleThumbnailDedup: vi.fn(async () => 'blob:thumb-m1'),
}));
// No encoder in the test browser: a bake runs through its status writes and ends with an error.
vi.mock('../../src/engine/export', () => ({ FrameExporter: { checkCodecSupport: vi.fn(async () => false) } }));
vi.mock('../../src/services/project/repository/artifacts/queueSourceIdentity', () => ({
  queueSourceIdentity: vi.fn(() => new Promise(() => {})),
}));

import { useTimelineStore, DEFAULT_TRANSFORM } from '../../src/stores/timeline';
import { useMediaStore } from '../../src/stores/mediaStore';
import { createSubcompositionFromClipIds } from '../../src/services/timelineSubcomposition';
import {
  ProjectTransactionCoordinator,
  type CoordinatorStorage,
  type LogicalRevision,
} from '../../src/services/project/repository/transaction/ProjectTransactionCoordinator';
import { getEditorRepositorySession, installEditorRepositorySession } from '../../src/services/project/repository/transaction/editorMutationRuntime';
import { createEditorRepositoryActivation } from '../../src/services/project/repository/transaction/editorProjectionActivation';
import { navigateEditorHistory } from '../../src/services/project/repository/transaction/editorHistory';
import { isSystemRevisionSource, revisionStepGroupOf } from '../../src/services/project/repository/transaction/historyNavigationPlan';
import { withRepositoryHydration } from '../../src/services/project/repository/transaction/storeMutationBoundary';
import {
  getUnscopedEditorWrites,
  resetUnscopedEditorWrites,
} from '../../src/services/project/repository/transaction/editorUnscopedWrites';
import { encodeProjectDomains } from '../../src/services/project/repository/domains/projectDomains';
import { convertMediaFiles } from '../../src/services/project/projectMediaSerialization';
import { convertCompositions } from '../../src/services/project/projectCompositionSerialization';
import { createSerializableTimelineState } from '../../src/stores/timeline/serialization/serializableTimelineState';
import { gradeWholeCamera, releaseCameraGrade } from '../../src/services/colorGrades/cameraColorGrade';
import {
  copyLocalColorGradeToRemote,
  copyRemoteColorGradeToLocal,
  setClipColorGradeMode,
} from '../../src/services/colorGrades/remoteColorGradeCommands';
import { runEditorAsyncAction } from '../../src/services/project/repository/transaction/editorTransactionBinding';
import { setMediaDataLevels } from '../../src/services/mediaRuntime/mediaDataLevels';
import { startMediaFileWaveformGeneration } from '../../src/stores/mediaStore/helpers/mediaWaveformHelpers';
import { selectMediaSource } from '../../src/services/project/linkedMediaSources';
import { placeLiveInputOnTimeline } from '../../src/services/mediaRuntime/liveInputTimelineAdapter';
import { processImport } from '../../src/stores/mediaStore/helpers/importPipeline';
import { importPhoneFilesInOrder } from '../../src/components/mobileSkin/media/usePhoneMediaImport';
import { setSourceAnnotations } from '../../src/services/project/sourceAnnotationCommands';
import { bakeDepthMedia } from '../../src/services/depthEstimation/bakeDepthMedia';
import { commitCaptureRecording } from '../../src/services/capture/recording/commitRecording';
import { upsertCaptureRecoveryEntry } from '../../src/services/capture/recording/recoveryPersistence';
import { canonicalJson } from '../../src/services/project/repository/segments/canonical';
import { entityKey } from '../../src/services/project/repository/domains/jsonBoundary';
import type { RepositorySession } from '../../src/services/project/repository/RepositorySession';
import type { EntityDTO } from '../../src/services/project/repository/contracts';
import type { Composition, MediaFile } from '../../src/stores/mediaStore/types';
import type { TimelineClip, TimelineTrack } from '../../src/types/timeline';

const initialTimeline = useTimelineStore.getState(),
  initialMedia = useMediaStore.getState();
let cleanup: (() => void) | undefined;
afterEach(() => {
  cleanup?.();
  cleanup = undefined;
  resetUnscopedEditorWrites();
  useTimelineStore.setState(initialTimeline);
  useMediaStore.setState(initialMedia);
});

const media = {
  id: 'm1',
  name: 'm1.mp4',
  type: 'video',
  parentId: null,
  createdAt: 0,
  file: new File(['x'], 'm1.mp4', { type: 'video/mp4' }),
  url: 'blob:m1',
  duration: 20,
  width: 64,
  height: 64,
  fps: 25,
  fileSize: 1,
  hasAudio: true,
  videoCodecId: 'mxf:avc-intra',
} as unknown as MediaFile;
const tracks = [
  { id: 'v1', name: 'Video 1', type: 'video', height: 60, muted: false, visible: true, solo: false },
  { id: 'a1', name: 'Audio 1', type: 'audio', height: 40, muted: false, visible: true, solo: false },
] as TimelineTrack[];
const clip = (id: string, trackId: string, start: number, extra: Partial<TimelineClip> = {}) =>
  ({
    id,
    trackId,
    name: 'm1.mp4',
    mediaFileId: 'm1',
    startTime: start,
    duration: 5,
    inPoint: 0,
    outPoint: 5,
    source: { type: trackId === 'v1' ? 'video' : 'audio', mediaFileId: 'm1', naturalDuration: 20 },
    transform: structuredClone(DEFAULT_TRANSFORM),
    effects: [],
    ...extra,
  }) as unknown as TimelineClip;

/** A browser project with two video clips and their sound (v with a, w with b), opened in a repository session. */
async function openProject() {
  withRepositoryHydration(() =>
    useTimelineStore.setState({
      tracks,
      clips: [
        clip('v', 'v1', 0, { linkedClipId: 'a' }),
        clip('a', 'a1', 0, { linkedClipId: 'v' }),
        clip('w', 'v1', 8, { linkedClipId: 'b' }),
        clip('b', 'a1', 8, { linkedClipId: 'w' }),
      ],
      clipKeyframes: new Map(),
      selectedClipIds: new Set(),
      playheadPosition: 1,
    }),
  );
  const owner: Composition = {
    id: 'comp',
    name: 'C',
    type: 'composition',
    parentId: null,
    createdAt: 0,
    width: 1920,
    height: 1080,
    frameRate: 25,
    duration: 30,
    backgroundColor: '#000',
    timelineData: createSerializableTimelineState(useTimelineStore.getState()),
  };
  // A second composition to replace a clip's source with.
  // Shorter than clip w: the replaced clip must end with it, as every load would make it.
  const scene: Composition = {
    ...owner,
    id: 'scene',
    name: 'Scene',
    duration: 2,
    timelineData: { ...owner.timelineData!, clips: [], duration: 2 },
  };
  withRepositoryHydration(() =>
    useMediaStore.setState({ files: [media], compositions: [owner, scene], activeCompositionId: owner.id }),
  );
  const encoded = encodeProjectDomains({
    version: 1,
    name: 'Undo',
    createdAt: '2026-12-09',
    updatedAt: '2026-12-09',
    settings: { width: 1920, height: 1080, frameRate: 25, sampleRate: 48000 },
    media: convertMediaFiles([media]),
    folders: [],
    compositions: convertCompositions([owner, scene]),
    activeCompositionId: owner.id,
    openCompositionIds: [owner.id],
    expandedFolderIds: [],
  });
  const revisions: LogicalRevision[] = [],
    projections = new Map<string, ReadonlyMap<string, EntityDTO>>();
  const storage = {
    publishRevision: async (revision: LogicalRevision) => {
      const entities = new Map(revision.parentRevisionId ? projections.get(revision.parentRevisionId) : []);
      for (const change of revision.changes) {
        if (change.after) entities.set(change.entityKey, change.after);
        else entities.delete(change.entityKey);
      }
      revisions.push(revision);
      projections.set(revision.revisionId, entities);
    },
    publishNavigation: async () => {},
    publishMetadata: async () => {},
    publishJournal: async () => {},
    loadProjection: async (id: string) => projections.get(id) ?? new Map(),
    getRevision: async (id: string) => revisions.find(revision => revision.revisionId === id) ?? null,
    getRedoChild: async (id: string) =>
      revisions.filter(revision => revision.parentRevisionId === id).at(-1)?.revisionId ?? null,
    flushViews: async () => {},
    assertOwned: () => {},
  } as unknown as CoordinatorStorage;
  const coordinator = new ProjectTransactionCoordinator('undo', 'editor', storage, createEditorRepositoryActivation());
  const seed = coordinator.begin('Initial', 'import');
  for (const [key, entity] of encoded.entities) coordinator.write(seed, key, entity);
  await coordinator.flush(coordinator.commit(seed).receipt);
  const session = {
    opening: { writable: true },
    coordinator,
    updateView: async () => 1,
    readView: async () => null,
    client: { readJournal: async () => null, readView: async () => null },
  } as unknown as RepositorySession;
  cleanup = installEditorRepositorySession(session, {});
  return {
    userRevisions: async () => {
      await coordinator.flush();
      return revisions.filter(revision => revision.source !== 'background').map(revision => revision.label);
    },
    /** Undo steps: consecutive revisions of one request or async action are one step. */
    userSteps: async () => {
      await coordinator.flush();
      return revisions.filter(revision => !isSystemRevisionSource(revision.source)).reduce<{ label: string; group: string | null }[]>((steps, revision) => {
        const group = revisionStepGroupOf(revision.source);
        if (!group || steps.at(-1)?.group !== group) steps.push({ label: revision.label, group });
        return steps;
      }, []).map(step => step.label);
    },
  };
}

const T = () => useTimelineStore.getState();
const effectsOf = (id: string) => T().clips.find(candidate => candidate.id === id)!.effects;
const makeSolid = (id: string) =>
  T().updateClip(id, { source: { type: 'solid', naturalDuration: 5 }, solidColor: '#ff0000' } as Partial<TimelineClip>);
/** What a user sees of the project: clips with their timing, effects, links, grades and audio state, and the media files' settings. */
function shown(): string {
  const clips = T()
    .clips.map(item => ({ ...item, mask: (item.masks ?? []).length, masks: undefined, runtime: undefined }))
    .map(
      ({
        id,
        trackId,
        startTime,
        duration,
        effects,
        linkedClipId,
        linkedGroupId,
        colorCorrection,
        colorGradeMode,
        localColorCorrection,
        audioState,
        mask,
        parentClipId,
        compositionId,
        isComposition,
        reversed,
        source,
      }) => ({
        id,
        trackId,
        startTime,
        duration,
        compositionId,
        isComposition,
        effects: effects?.map(effect => [effect.type, effect.enabled, effect.params]),
        linkedClipId,
        linkedGroupId,
        colorCorrection,
        colorGradeMode,
        localColorCorrection,
        audioState,
        mask,
        parentClipId,
        reversed: reversed === true,
        sourceType: source?.type,
      }),
    )
    .toSorted((first, second) => first.id.localeCompare(second.id));
  const files = useMediaStore
    .getState()
    .files.map(({ id, dataLevels, remoteColorGrade, sourceSelection, sourceAnnotations, depthMap, duration }) =>
      ({ id, dataLevels, remoteColorGrade, sourceSelection, sourceAnnotations, depthMap, duration }));
  const folders = useMediaStore.getState().folders.map(({ id, name }) => ({ id, name }));
  const compositions = useMediaStore.getState().compositions.map(({ id, name }) => ({ id, name }));
  return canonicalJson({
    clips,
    tracks: T().tracks.map(({ id, type }) => ({ id, type })),
    regions: T().videoBakeRegions,
    files,
    folders,
    compositions,
  });
}
const tick = () => new Promise(resolve => setTimeout(resolve, 0));

/** `red`: known to create a write outside the action today; the case shows the defect until it is fixed. */
interface UndoCase {
  action: string;
  run: () => unknown;
  prepare?: () => unknown;
  red?: true;
}
const cases: UndoCase[] = [
  { action: 'add an effect', run: () => T().addClipEffect('v', 'blur') },
  {
    // A drop on the timeline calls the placement from its event handler, outside every store action.
    action: 'place a live input past the end',
    run: () => placeLiveInputOnTimeline({ item: { ...media, liveInput: { kind: 'video-device', deviceId: 'cam' } } as unknown as MediaFile, trackId: 'v1', startTime: 40, duration: 3 }),
  },
  {
    action: 'change an effect',
    prepare: () => T().addClipEffect('v', 'blur'),
    run: () => T().updateClipEffect('v', effectsOf('v')[0]!.id, { radius: 7 }),
  },
  {
    action: 'switch an effect off',
    prepare: () => T().addClipEffect('v', 'blur'),
    run: () => T().setClipEffectEnabled('v', effectsOf('v')[0]!.id, false),
  },
  {
    action: 'reorder effects',
    prepare: () => {
      T().addClipEffect('v', 'blur');
      T().addClipEffect('v', 'invert');
    },
    run: () => T().reorderClipEffect('v', effectsOf('v')[1]!.id, 0),
  },
  {
    action: 'remove an effect',
    prepare: () => T().addClipEffect('v', 'blur'),
    run: () => T().removeClipEffect('v', effectsOf('v')[0]!.id),
  },
  { action: 'add an audio effect', run: () => T().addClipAudioEffectInstance('a', 'audio-eq') },
  { action: 'mute a clip', run: () => T().setClipAudioMuted('a', true) },
  { action: 'link clips', run: () => T().linkClips(['v', 'w']) },
  { action: 'unlink clips', run: () => T().unlinkClips(['v']) },
  {
    action: 'paste effects',
    prepare: () => {
      T().addClipEffect('v', 'blur');
      T().copyClipEffects('v');
    },
    run: () => T().pasteClipEffects(['w']),
  },
  { action: 'paste a color grade', prepare: () => T().copyClipColor('v'), run: () => T().pasteClipColor(['w']) },
  { action: 'mark a composition bake region', run: () => T().addCompositionVideoBakeRegion(1, 2) },
  {
    action: 'remove a composition bake region',
    prepare: () => T().addCompositionVideoBakeRegion(1, 2),
    run: () => T().removeCompositionVideoBakeRegion(T().videoBakeRegions[0]!.id),
  },
  { action: 'set a motion parent', run: () => T().setClipParent('w', 'v') },
  { action: 'ripple delete', run: () => T().rippleDeleteSelection(['w']) },
  { action: 'grade the whole camera', run: () => gradeWholeCamera('v') },
  { action: 'grade clips separately', prepare: () => gradeWholeCamera('v'), run: () => releaseCameraGrade('v') },
  { action: 'use the remote grade', run: () => setClipColorGradeMode('w', 'remote') },
  { action: 'copy the local grade to remote', run: () => copyLocalColorGradeToRemote('v') },
  {
    action: 'copy the remote grade to local',
    prepare: () => {
      setClipColorGradeMode('w', 'remote');
      T().addColorNode('v');
      copyLocalColorGradeToRemote('v');
    },
    run: () => copyRemoteColorGradeToLocal('w'),
  },
  { action: 'set full data levels', run: () => setMediaDataLevels('m1', 'full') },
  { action: 'choose the original as media source', run: () => selectMediaSource('m1', { mode: 'original' }) },
  {
    action: 'bake depth (the depth video, its thumbnail job and its provenance come and go with it)',
    run: () => bakeDepthMedia(useMediaStore.getState().files[0]!, 'm1 depth.mp4', {
      url: 'blob:m1', from: 0, to: 1, fps: 15, edge: 1, smoothing: 0, invert: false,
      signal: new AbortController().signal, progress: () => {},
    } as never, () => true),
  },
  {
    action: 'annotate a media file',
    run: () => setSourceAnnotations('m1', [{ id: 'n1', text: 'Cue', startTime: 1, endTime: 2 } as never]),
  },
  {
    action: 'remove detected silence',
    run: () => T().applyDetectedSilenceRemoval('a', { ranges: [{ start: 1, end: 2, duration: 1, rmsDb: -60 }] }),
  },
  {
    action: 'soften detected transients',
    run: () =>
      T().applyDetectedTransientSoftening('a', {
        ranges: [{ start: 1, end: 1.1, duration: 0.1, peakDb: -3, rmsDb: -20, crestDb: 17, strength: 1 }],
      }),
  },
  {
    action: 'fill room tone',
    run: () =>
      T().applyRoomToneFill('a', {
        targetRange: { start: 1, end: 2 },
        sourceRanges: [{ start: 3, end: 4, duration: 1, rmsDb: -60 }],
      }),
  },
  {
    action: 'bake audio edits (the baked media and its folder come and go with it)',
    prepare: () => T().applyDetectedSilenceRemoval('a', { ranges: [{ start: 1, end: 2, duration: 1, rmsDb: -60 }] }),
    run: async () => {
      expect(await T().bakeClipAudioEditStack('a')).toBeTruthy();
    },
  },
  {
    action: 'replace a clip source with a composition',
    run: async () => {
      expect(await T().replaceClipSourceWithComposition('w', 'scene')).toBe(true);
      expect(T().clips.find(item => item.id === 'w')).toMatchObject({ inPoint: 0, outPoint: 2, duration: 2 });
    },
  },
  {
    action: 'sync via audio',
    prepare: () => {
      syncTarget.start = 10;
    },
    run: () => T().syncClipsViaAudio(['v', 'w'], 'v'),
  },
  {
    action: 'sync via audio onto covered clips (they move to a free track)',
    prepare: () => {
      syncTarget.start = 2;
    },
    run: async () => {
      await T().syncClipsViaAudio(['v', 'w'], 'v');
      expect(T().tracks.length).toBeGreaterThan(2);
    },
  },
  {
    action: 'create a subcomposition (the composition comes and goes with it)',
    run: async () => {
      expect((await createSubcompositionFromClipIds(['v', 'w'])).success).toBe(true);
    },
  },
  { action: 'reverse a clip', run: () => T().toggleClipReverse('v') },
  { action: 'split at the playhead', prepare: () => T().selectClip('v'), run: () => T().splitClipAtPlayhead() },
  { action: 'delete the gap before a clip', run: () => T().deleteGapAtTime?.(6) },
  { action: 'duplicate a composition', run: () => useMediaStore.getState().duplicateComposition('scene') },
  {
    action: 'convert a solid to a motion shape',
    prepare: () => makeSolid('w'),
    run: () => {
      expect(T().convertSolidToMotionShape('w')).toBe('w');
    },
  },
  {
    action: 'a later edit keeps a solid linked to its audio',
    prepare: () => {
      T().unlinkClips(['w']);
      makeSolid('w');
      T().linkClips(['w', 'b']);
    },
    run: () => {
      expect(T().clips.find(item => item.id === 'w')?.linkedClipId).toBe('b');
      T().addClipEffect('v', 'blur');
    },
  },
  {
    action: 'unlink a clip group',
    prepare: () => T().linkClips(['v', 'w', 'a']),
    run: () => {
      expect(T().clips.find(item => item.id === 'v')?.linkedGroupId).toBeTruthy();
      T().unlinkGroup('v');
    },
  },
];

describe('one Undo step per user action in a repository session', () => {
  const check = async ({ run, prepare }: UndoCase) => {
    const project = await openProject();
    if (prepare) {
      await prepare();
      await tick();
    }
    resetUnscopedEditorWrites();
    const before = shown(),
      revisionsBefore = (await project.userRevisions()).length;
    await run();
    await tick();
    const added = (await project.userRevisions()).slice(revisionsBefore);
    expect(shown(), 'the action changed nothing').not.toBe(before);
    expect(getUnscopedEditorWrites(), 'writes outside the action').toEqual([]);
    expect(added, 'Undo steps the action created').toHaveLength(1);
    const after = shown();
    await navigateEditorHistory('undo');
    await tick();
    expect(JSON.parse(shown()), 'one Ctrl+Z restores the project').toEqual(JSON.parse(before));
    await navigateEditorHistory('redo');
    await tick();
    expect(JSON.parse(shown()), 'one Ctrl+Shift+Z brings the action back').toEqual(JSON.parse(after));
  };
  it.each(cases.filter(item => !item.red))('$action', check);
  it.fails.each(cases.filter(item => item.red))('$action (known defect: writes outside the action)', check);

  it('bake a region: runtime state only, so no Undo step and no write outside an action', async () => {
    const project = await openProject();
    T().addCompositionVideoBakeRegion(1, 2);
    await tick();
    resetUnscopedEditorWrites();
    const revisionsBefore = (await project.userRevisions()).length;
    expect(await T().bakeCompositionVideoBakeRegion(T().videoBakeRegions[0]!.id)).toBe(false);
    expect(T().videoBakeRegions[0]!.status).toBe('error');
    expect(await project.userRevisions()).toHaveLength(revisionsBefore);
    expect(getUnscopedEditorWrites()).toEqual([]);
  });
  it('keeps an async action with several write phases one Undo step, and an edit made meanwhile its own', async () => {
    const project = await openProject();
    resetUnscopedEditorWrites();
    const revisionsBefore = (await project.userRevisions()).length;
    let release!: () => void;
    const imported = new Promise<void>(resolve => {
      release = resolve;
    });
    const bake = runEditorAsyncAction('Bake test', 'timeline', async phase => {
      await tick();
      phase(() => T().addClipEffect('v', 'blur'));
      await imported;
      phase(() =>
        useMediaStore.setState(state => ({
          files: state.files.map(file => ({ ...file, dataLevels: 'full' as const })),
        })),
      );
    });
    await tick();
    T().setClipAudioMuted('b', true);
    release();
    await bake;
    await tick();
    expect((await project.userRevisions()).slice(revisionsBefore)).toEqual(['setClipAudioMuted', 'Bake test']);
    expect(getUnscopedEditorWrites()).toEqual([]);
    await navigateEditorHistory('undo');
    await tick();
    expect(effectsOf('v')).toEqual([]);
    expect(useMediaStore.getState().files[0]!.dataLevels).toBeUndefined();
    expect(T().clips.find(item => item.id === 'b')!.audioState?.muted).toBe(true);
  });
  it('names a write outside any action once per caller, with its fields', async () => {
    await openProject();
    resetUnscopedEditorWrites();
    function moveFromAService(to: number) {
      useTimelineStore.setState(state => ({
        clips: state.clips.map(item => (item.id === 'w' ? { ...item, startTime: to } : item)),
      }));
    }
    moveFromAService(9);
    moveFromAService(10);
    const writes = getUnscopedEditorWrites();
    expect(writes).toHaveLength(1);
    expect(writes[0]).toMatchObject({ domain: 'timeline', fields: expect.arrayContaining(['clips']) });
    expect(writes[0]!.caller).toContain('moveFromAService');
  });
  it('sends one diagnostic event per caller in production, with field names and the caller but no values', async () => {
    await openProject();
    resetUnscopedEditorWrites();
    diagnostics.report.mockClear();
    vi.stubEnv('PROD', true);
    try {
      function renameFromAService(name: string) {
        useTimelineStore.setState(state => ({
          clips: state.clips.map(item => (item.id === 'w' ? { ...item, name } : item)),
        }));
      }
      renameFromAService('secret one');
      renameFromAService('secret two');
      await vi.waitFor(() => expect(diagnostics.report).toHaveBeenCalledTimes(1));
    } finally {
      vi.unstubAllEnvs();
    }
    const [event] = diagnostics.report.mock.calls[0]!;
    expect(event).toMatchObject({
      stage: 'editor_unscoped_write',
      extra: { domain: 'timeline', fields: expect.arrayContaining(['clips']) },
    });
    expect(event.extra.caller).toContain('renameFromAService');
    // The writer's callers as plain positions, to be found in the live chunk.
    expect(event.extra.frames.length).toBeGreaterThan(0);
    for (const frame of event.extra.frames) expect(frame).toMatch(/^[^\s()?]+:\d+:\d+$/);
    expect(JSON.stringify(event)).not.toContain('secret');
  });
  it('corrects a screen recording duration as a background revision: no Undo step, no write outside an action', async () => {
    const project = await openProject();
    resetUnscopedEditorWrites();
    const revisionsBefore = (await project.userRevisions()).length;
    const items = new Map<string, string>();
    const storage = { getItem: (key: string) => items.get(key) ?? null, setItem: (key: string, value: string) => void items.set(key, value),
      removeItem: (key: string) => void items.delete(key) };
    upsertCaptureRecoveryEntry(storage as never, { sessionId: 'rec', status: 'stopped', tier: 'media-recorder', startedAt: 0,
      chunks: [{ artifactId: 'c0', chunkIndex: 0, mimeType: 'video/webm', bytes: 1, startedAt: 0, timeStart: 0 }] });
    await commitCaptureRecording({ sessionId: 'rec', mimeType: 'video/webm', durationSeconds: 7, bytes: 1, artifactIds: ['c0'] }, {
      recoveryStorage: storage as never,
      blobStore: { putChunk: async () => { throw new Error('unused'); }, getChunk: async () => new Blob(['x']) },
      isProjectOpen: () => true,
      listFolders: () => [{ id: 'recordings', name: 'Recordings', parentId: null }],
      // The probe found no duration in the recorded file.
      importFile: async () => ({ ...useMediaStore.getState().files[0]!, duration: Infinity }),
      deleteRecovery: async () => {},
    });
    await tick();
    expect(useMediaStore.getState().files[0]!.duration).toBe(7);
    expect(getUnscopedEditorWrites()).toEqual([]);
    expect(await project.userRevisions()).toHaveLength(revisionsBefore);
  });
  it('writes waveform results as background revisions: no Undo step, no write outside an action', async () => {
    const project = await openProject();
    resetUnscopedEditorWrites();
    const revisionsBefore = (await project.userRevisions()).length;
    // A result after an await, as when an analysis finishes: here the job skips a source too large to analyse.
    await tick();
    const large = new File(['x'], 'm1.mp4', { type: 'video/mp4' });
    Object.defineProperty(large, 'size', { value: 8 * 1024 ** 4 });
    startMediaFileWaveformGeneration({ ...useMediaStore.getState().files[0]!, file: large }, (id, updates) =>
      useMediaStore.setState(state => ({
        files: state.files.map(file => (file.id === id
          ? { ...file, ...updates, audioAnalysisRefs: { waveformPyramidId: 'pyramid-m1' } }
          : file)),
      })));
    await tick();
    expect(useMediaStore.getState().files[0]).toMatchObject({
      waveformStatus: 'skipped',
      audioAnalysisRefs: { waveformPyramidId: 'pyramid-m1' },
    });
    expect(getUnscopedEditorWrites()).toEqual([]);
    expect(await project.userRevisions()).toHaveLength(revisionsBefore);
  });
  it.each([
    ['one file', ['one.mp4'], (files: File[]) => useMediaStore.getState().importFile(files[0]!, null)],
    ['several files at once', ['one.mp4', 'two.mp4'], (files: File[]) => useMediaStore.getState().importFiles(files, null)],
    ['a phone pick of several files', ['one.mp4', 'two.mp4'], (files: File[]) => importPhoneFilesInOrder(files)],
  ] as const)('imports %s as one Undo step: Undo removes the media, Redo brings them back finished', async (_label, names, run) => {
    const project = await openProject();
    resetUnscopedEditorWrites();
    const stepsBefore = (await project.userSteps()).length;
    await run(names.map(name => new File(['yy'], name, { type: 'video/mp4' })));
    await tick();
    const imported = () => useMediaStore.getState().files.filter(file => (names as readonly string[]).includes(file.name))
      .map(file => [file.name, file.isImporting ?? false]);
    expect(imported()).toEqual(names.map(name => [name, false]));
    expect((await project.userSteps()).slice(stepsBefore), 'Undo steps of the import').toHaveLength(1);
    expect(getUnscopedEditorWrites()).toEqual([]);
    await navigateEditorHistory('undo');
    await tick();
    expect(imported(), 'one Ctrl+Z takes the whole import back, no placeholder stays').toEqual([]);
    await navigateEditorHistory('redo');
    await tick();
    expect(imported()).toEqual(names.map(name => [name, false]));
  });
  it('keeps an import running through an Undo of another edit, and its media enter the project only when it finishes', async () => {
    const project = await openProject();
    const stepsBefore = (await project.userSteps()).length;
    let release!: () => void;
    const gate = new Promise<void>(resolve => { release = resolve; });
    const finish = vi.mocked(processImport).getMockImplementation()!;
    vi.mocked(processImport).mockImplementationOnce(async args => { await gate; return finish(args); });
    const importing = useMediaStore.getState().importFile(new File(['yy'], 'slow.mp4', { type: 'video/mp4' }), null);
    await tick();
    const slow = () => useMediaStore.getState().files.filter(file => file.name === 'slow.mp4').map(file => file.isImporting ?? false);
    expect(slow()).toEqual([true]);
    // The placeholder is no Undo step of its own.
    expect((await project.userSteps()).slice(stepsBefore)).toEqual([]);
    T().setClipAudioMuted('b', true);
    await tick();
    await navigateEditorHistory('undo');
    await tick();
    expect(slow(), 'the running import keeps its placeholder').toEqual([true]);
    release();
    await importing;
    await tick();
    expect(slow()).toEqual([false]);
    await navigateEditorHistory('undo');
    await tick();
    expect(slow()).toEqual([]);
  });
  it('lets the thumbnail job an import started run after the project closed, without an AbortError in its timer', async () => {
    await openProject();
    const errors: unknown[] = [];
    const onError = (event: ErrorEvent) => { errors.push(event.error); event.preventDefault(); };
    window.addEventListener('error', onError);
    try {
      const imported = await useMediaStore.getState().importFile(new File(['yy'], 'late.mp4', { type: 'video/mp4' }), null);
      // The import's project closes before the thumbnail task runs (on a phone: right after the pick).
      cleanup?.();
      cleanup = undefined;
      await new Promise(resolve => setTimeout(resolve, 20));
      await tick();
      expect(errors).toEqual([]);
      expect(useMediaStore.getState().files.find(file => file.id === imported.id)?.thumbnailUrl).toBe('blob:thumb-m1');
    } finally {
      window.removeEventListener('error', onError);
    }
  });
  it('keeps a thumbnail of verified media runtime state: no Undo step, no write outside an action, the proof stays', async () => {
    const project = await openProject();
    // What the source verification commits after hashing an imported file: the proof on the media aggregate.
    const session = getEditorRepositorySession()!;
    const proof = { identityStatus: 'verified', algorithm: 'sha256', contentHash: `sha256:${'a'.repeat(64)}`, byteLength: 1 };
    const key = entityKey('media', 'project', 'm1');
    const token = session.coordinator.begin('Verify media source', 'source-identity');
    const saved = session.coordinator.getEntities().get(key)!;
    session.coordinator.write(token, key, { ...saved, value: { ...(saved.value as object), $sourceIdentity: proof } } as EntityDTO);
    session.coordinator.commit(token);
    const proofOf = () => (session.coordinator.getEntities().get(key)!.value as { $sourceIdentity?: unknown }).$sourceIdentity;
    resetUnscopedEditorWrites();
    const revisionsBefore = (await project.userRevisions()).length;
    // The media panel asks for the thumbnail after an await; the thumbnail is never saved in the project.
    expect(await useMediaStore.getState().ensureFileThumbnail('m1')).toBe(true);
    await tick();
    expect(useMediaStore.getState().files[0]!.thumbnailUrl).toBe('blob:thumb-m1');
    expect(getUnscopedEditorWrites()).toEqual([]);
    expect(await project.userRevisions()).toHaveLength(revisionsBefore);
    // A real edit of the same media is one Undo step and keeps the proof.
    useMediaStore.getState().renameFile('m1', 'renamed.mp4');
    await tick();
    expect((await project.userRevisions()).slice(revisionsBefore)).toHaveLength(1);
    expect(proofOf()).toEqual(proof);
  });
});
