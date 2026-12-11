// "Behind the Scenes": media saved without a project path lie in Material/ of the project folder. Before they count as
// missing, the editor finds them there by name; with several files of that name only the one of the saved size.
import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('../../src/services/project/mediaSourceValidation', () => ({
  isRestoredMediaSourceCompatible: async (expected: { fileSize?: number }, file: File) => !expected.fileSize || expected.fileSize === file.size,
}));

type Tree = { [name: string]: number | Tree };
/** A project folder as FileSystem handles; numbers are file sizes. */
function folder(name: string, tree: Tree, opened: string[] = []): FileSystemDirectoryHandle {
  return {
    kind: 'directory', name,
    async *values() {
      for (const [entry, value] of Object.entries(tree)) {
        if (typeof value === 'number') yield { kind: 'file', name: entry, getFile: async () => { opened.push(`${name}/${entry}`); return new File([new Uint8Array(value)], entry); } };
        else yield folder(entry, value, opened);
      }
    },
  } as unknown as FileSystemDirectoryHandle;
}

const { findMediaInProjectFolder } = await import('../../src/services/project/load/projectFolderNameSearch');
const media = (name: string, fileSize?: number) => ({ name, type: 'video', ...(fileSize ? { fileSize } : {}) });

describe('looking for a media by name in the project folder', () => {
  it('finds it in a subfolder like Material/', async () => {
    const root = folder('Behind the Scenes', { 'Project.msproj': 1, Material: { 'Tag 1': { 'A001.mov': 40 } } });
    expect((await findMediaInProjectFolder(root, media('A001.mov', 40)))?.file.size).toBe(40);
    expect(await findMediaInProjectFolder(root, media('a001.MOV', 40))).not.toBeNull();
  });

  it('takes one of several files of that name only by its saved size, and none without one', async () => {
    const root = folder('P', { Material: { 'clip.mov': 10 }, Backup: { 'clip.mov': 20 }, Other: { 'clip.mov': 20 }, Old: { 'take.mov': 5 }, New: { 'take.mov': 6 } });
    expect((await findMediaInProjectFolder(root, media('clip.mov', 10)))?.file.size).toBe(10);
    // Two copies of the same size cannot be told apart.
    expect(await findMediaInProjectFolder(root, media('clip.mov', 20))).toBeNull();
    expect(await findMediaInProjectFolder(root, media('take.mov'))).toBeNull();
  });

  it('does not take a file of that name with another size, nor look into the editor\'s own folders', async () => {
    const opened: string[] = [];
    const root = folder('P', { Material: { 'a.mov': 99 }, Cache: { 'b.mov': 1 }, '.masterselects': { 'b.mov': 1 } }, opened);
    expect(await findMediaInProjectFolder(root, media('a.mov', 10))).toBeNull();
    expect(await findMediaInProjectFolder(root, media('b.mov'))).toBeNull();
    expect(opened).toEqual(['Material/a.mov']);
  });
});

// The automatic open: not under Raw/<name>, so found by name, kept as its handle and opened.
const mocks = vi.hoisted(() => ({ media: {} as { files: Array<Record<string, unknown>>; selectedIds: string[]; compositions: unknown[]; sourceMonitorFileId: null }, session: {} as unknown, hydrate: vi.fn(), cached: vi.fn() }));
vi.mock('../../src/services/project/repository/transaction/storeMutationBoundary', () => ({
  getRepositoryStore: (name: string) => name === 'media' ? { getState: () => mocks.media, setState: (patch: object) => Object.assign(mocks.media, patch), subscribe: () => () => {} } : undefined,
  withRepositoryHydration: (run: () => unknown) => run(),
}));
vi.mock('../../src/services/project/repository/transaction/editorMutationRuntime', () => ({ getEditorRepositorySession: () => mocks.session, withSourceIdentitiesPaused: <T>(action: () => Promise<T>) => action() }));
vi.mock('../../src/services/project/load/loadMediaHydration', () => ({ convertProjectMediaToStore: mocks.hydrate }));
vi.mock('../../src/services/project/mediaSourceResolver', () => ({ cacheProjectFileHandle: mocks.cached }));
vi.mock('../../src/services/project/repository/transaction/restoreLinkedTimelineMedia', () => ({ restoreLinkedTimelineMedia: vi.fn() }));
vi.mock('../../src/stores/mediaStore/slices/fileManage/timelineClipReload', () => ({ updateTimelineClips: vi.fn() }));
vi.mock('../../src/services/project/repository/lifecycle/editorRepositoryLifecycle', () => ({ readEditorRepositoryProject: () => ({ media: mocks.media.files }) }));
vi.mock('../../src/services/layerBuilder/PlayheadState', () => ({ playheadState: { isUsingInternalPosition: false } }));
vi.mock('../../src/services/project/folderAccess/mediaLocationAccess', () => ({ pauseMediaIfAccessLapsed: async () => false, rememberMediaLocationAccess: vi.fn() }));

describe('the automatic open of a media saved without a path', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.session = { location: { kind: 'fsa', handle: folder('Behind the Scenes', { Material: { 'A002.mov': 30 } }) }, coordinator: { getProjection: () => ({ entities: new Map() }) } };
    mocks.media = { files: [{ id: 'm2', name: 'A002.mov', type: 'video', fileSize: 30 }], selectedIds: [], compositions: [], sourceMonitorFileId: null };
    // The saved location (none) finds nothing; after the handle was kept, the open finds the file.
    mocks.hydrate.mockImplementation(async (items: Array<{ id: string }>, options: { trustSavedLocation?: boolean }) =>
      options.trustSavedLocation && mocks.cached.mock.calls.length ? items.map(item => ({ ...item, type: 'video', file: new File([new Uint8Array(30)], 'A002.mov'), url: 'blob:m2' })) : [{}]);
  });

  it('finds it in Material/ instead of reporting it missing', async () => {
    const { scheduleLinkedMediaConnection } = await import('../../src/services/project/repository/transaction/editorLinkedMediaConnection');
    const { requestLinkedMedia } = await import('../../src/services/project/linkedMediaDemand');
    scheduleLinkedMediaConnection(mocks.session as never, mocks.media.files as never, false);
    expect(await requestLinkedMedia('m2')).toBe(true);
    expect(mocks.cached).toHaveBeenCalledWith('m2', expect.objectContaining({ name: 'A002.mov' }), true);
    expect(mocks.media.files[0]!.file).toBeInstanceOf(File);
  });

  it('leaves a media with a saved project path to its path', async () => {
    mocks.media.files[0]!.projectPath = 'Raw/A002.mov';
    const { scheduleLinkedMediaConnection } = await import('../../src/services/project/repository/transaction/editorLinkedMediaConnection');
    const { requestLinkedMedia } = await import('../../src/services/project/linkedMediaDemand');
    scheduleLinkedMediaConnection(mocks.session as never, mocks.media.files as never, false);
    expect(await requestLinkedMedia('m2')).toBe(false);
    expect(mocks.cached).not.toHaveBeenCalled();
  });
});
