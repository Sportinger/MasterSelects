// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { hashBytes } from '../../src/services/project/repository/segments/canonical';
import { planCollect } from '../../src/services/project/gather/collect/collectPlan';
import { runCollect, type CollectJournal } from '../../src/services/project/gather/collect/collectRun';
import { asDir, MockDirectory, MockFile } from '../helpers/mockFsaHandles';

// The editor wiring of "Collect into project folder": where the media store says each file lies, the
// packaged media folder as target, the switch of the media to their copies, the save before any removal,
// and which sources stay (another project's folder, a file picked one by one in a browser without remove()).

const world = vi.hoisted(() => ({
  files: [] as Array<Record<string, unknown>>, folders: [] as Array<{ id: string; name: string; parentId: string | null }>,
  roots: new Map<string, unknown>(), handles: new Map<string, unknown>(), order: [] as string[], helper: false,
}));
vi.mock('../../src/stores/mediaStore', () => ({
  useMediaStore: {
    getState: () => ({ files: world.files, folders: world.folders }),
    setState: (update: (state: { files: typeof world.files }) => { files: typeof world.files }) => { world.files = update({ files: world.files }).files; },
  },
}));
vi.mock('../../src/stores/mediaStore/slices/fileManage/timelineClipReload', () => ({ updateTimelineClips: vi.fn(async (id: string) => { world.order.push(`clips:${id}`); }) }));
vi.mock('../../src/services/projectDB', () => ({
  projectDB: {
    getStoredHandle: async (key: string) => world.handles.get(key) ?? null,
    storeHandle: async (key: string, handle: unknown) => { world.handles.set(key, handle); },
    deleteHandle: async (key: string) => { world.handles.delete(key); },
  },
}));
vi.mock('../../src/services/nativeHelper/NativeHelperClient', () => ({ NativeHelperClient: { isConnected: () => world.helper, deleteFile: vi.fn(), exists: vi.fn() } }));
vi.mock('../../src/services/project/mediaSourceRoots', () => ({ getMediaSourceRootHandle: async (id: string) => world.roots.get(id) ?? null }));
vi.mock('../../src/services/project/mediaSourceResolver', () => ({ cacheProjectFileHandle: async (id: string, handle: unknown) => { world.handles.set(`media_${id}`, handle); } }));
vi.mock('../../src/services/project/mediaObjectUrlManager', () => ({ createRenderablePrimaryMediaObjectUrl: async (id: string) => `blob:${id}` }));
vi.mock('../../src/services/project/core/projectPackage', () => ({ getFsaProjectFolderPath: () => 'Show Media' }));
vi.mock('../../src/services/project/repository/lifecycle/editorRepositoryLifecycle', () => ({ flushEditorRepository: async () => { world.order.push('save'); return true; } }));
vi.mock('../../src/services/project/repository/transaction/editorMutationRuntime', () => ({
  beginEditorTransaction: () => 'token', runEditorTransaction: (_token: string, action: () => void) => action(), commitEditorTransaction: () => {},
  cancelEditorTransaction: () => {}, ownsEditorTransaction: () => false, flushEditorRepositoryViews: async () => { world.order.push('views'); },
}));
vi.mock('../../src/services/project/gather/gatherSources', () => ({ readableOriginal: () => null, fetchRemoteOriginals: async () => [] }));
vi.mock('../../src/services/logger', () => ({ Logger: { create: () => ({ info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() }) } }));

const { collectSourceItems, parseSourceKey, rememberSourceHandles } = await import('../../src/services/project/gather/collect/collectSources');
const { collectUnavailableReason, editorCollectPorts, physicalProjectPath } = await import('../../src/services/project/gather/collect/collectEditorPorts');

function fileIn(directory: MockDirectory, name: string, bytes: Uint8Array, removable = true) {
  const file = new MockFile(name, directory, 'granted', removable); file.bytes = bytes; directory.entries.set(name, file); return file;
}
function memoryJournal() {
  let saved: CollectJournal | null = null;
  return { read: async () => (saved ? structuredClone(saved) : null), write: async (journal: CollectJournal) => { saved = structuredClone(journal); } };
}
const session = { opening: { writable: true }, location: { kind: 'fsa' }, client: { readBlob: vi.fn() } };

async function setup() {
  const project = new MockDirectory('Show'); await project.getDirectoryHandle('Show Media', { create: true });
  const card = new MockDirectory('Card'); const cards = await card.getDirectoryHandle('cards', { create: true });
  const other = new MockDirectory('Other Show'); fileIn(other, 'project.msrepo.json', Uint8Array.of(1));
  const interview = Uint8Array.from({ length: 4_000 }, (_, at) => at % 251);
  const music = Uint8Array.from({ length: 3_000 }, (_, at) => (at * 3) % 251);
  const still = Uint8Array.from({ length: 2_000 }, (_, at) => (at * 5) % 251);
  const cardFile = fileIn(cards, 'A001.mov', interview);
  const otherFile = fileIn(other, 'theme.wav', music);
  const pickedDir = new MockDirectory('Desktop'); const picked = fileIn(pickedDir, 'still.png', still, false);
  world.roots = new Map<string, unknown>([['root:card', card], ['root:other', other]]);
  world.handles = new Map<string, unknown>([['media_m3', picked]]);
  world.folders = [{ id: 'f1', name: 'Shoot', parentId: null }, { id: 'f2', name: 'Day 1', parentId: 'f1' }];
  world.files = [
    { id: 'm1', name: 'Interview', type: 'video', parentId: 'f2', sourceRootId: 'root:card', sourceRelativePath: 'cards/A001.mov', file: new File([interview.slice()], 'A001.mov') },
    { id: 'm2', name: 'Theme', type: 'audio', parentId: null, sourceRootId: 'root:other', sourceRelativePath: 'theme.wav' },
    { id: 'm3', name: 'Still', type: 'image', parentId: 'f1', hasFileHandle: true, absolutePath: undefined },
    { id: 'm4', name: 'Lost', type: 'video', parentId: null, filePath: 'C:/old/lost.mov' },
  ];
  world.order = [];
  const scan = {
    totalBytes: 9_000, counts: { embedded: 0, ready: 3, fetch: 0, missing: 1 },
    items: [
      { id: 'm1', name: 'Interview', type: 'video', bytes: interview.length, status: 'ready', identity: { hash: await hashBytes(interview), length: interview.length } },
      { id: 'm2', name: 'Theme', type: 'audio', bytes: music.length, status: 'ready', identity: { hash: await hashBytes(music), length: music.length } },
      { id: 'm3', name: 'Still', type: 'image', bytes: still.length, status: 'ready', identity: { hash: await hashBytes(still), length: still.length } },
      { id: 'm4', name: 'Lost', type: 'video', bytes: 10, status: 'missing', reason: 'The file is not reachable.', identity: null },
    ],
  };
  return { project, cards, cardFile, otherFile, picked, scan };
}

beforeEach(() => { world.helper = false; });

describe('collect wiring in the editor', () => {
  it('reads place, Media panel folders and what must stay from the media store', async () => {
    const { scan } = await setup();
    const items = await collectSourceItems(scan as never);
    const byId = new Map(items.map(item => [item.mediaId, item]));
    expect(byId.get('m1')).toMatchObject({ location: 'outside', folderPath: ['Shoot', 'Day 1'], fileName: 'A001.mov', sourceKey: 'root:root:card|cards/A001.mov', sourceLabel: 'Card/cards/A001.mov' });
    expect(byId.get('m1')!.keepSource).toBeUndefined();
    expect(byId.get('m2')!.keepSource).toMatch(/another project's folder/);
    expect(byId.get('m3')).toMatchObject({ sourceKey: 'handle:m3', keepSource: expect.stringMatching(/cannot delete a single picked file/) });
    expect(byId.get('m4')).toMatchObject({ location: 'missing', unavailable: 'The file is not reachable.' });
    expect(parseSourceKey('root:root:card|cards/A001.mov')).toEqual({ kind: 'root', rootId: 'root:card', path: 'cards/A001.mov' });
  });

  it('moves into the packaged media folder, switches the media, saves, and only then removes the original', async () => {
    const { project, cards, otherFile, scan } = await setup();
    const plan = planCollect(await collectSourceItems(scan as never), { structure: 'panel', rename: true, mode: 'move', mediaFolder: 'Raw', includeProjectFiles: false });
    expect(plan.entries.map(entry => [entry.target, entry.action])).toEqual([
      ['Raw/Shoot/Day 1/Interview.mov', 'move'], ['Raw/Theme.wav', 'copy'], ['Raw/Shoot/Still.png', 'copy'],
    ]);
    cards.removeEntry = async (name: string) => { world.order.push(`remove:${name}`); return MockDirectory.prototype.removeEntry.call(cards, name); };

    await rememberSourceHandles(['m3']); // as prepareCollect does for sources reached through a picked file
    const result = await runCollect(plan, memoryJournal(), editorCollectPorts({ session: session as never, root: asDir(project) }));
    expect(result.failed).toEqual([]);
    expect(result.moved.map(entry => entry.target)).toEqual(['Raw/Shoot/Day 1/Interview.mov']);
    expect(result.copied).toHaveLength(2);

    const media = await project.getDirectoryHandle('Show Media');
    const copy = await (await (await media.getDirectoryHandle('Shoot')).getDirectoryHandle('Day 1')).getFileHandle('Interview.mov');
    expect((await copy.getFile()).size).toBe(4_000);
    expect(cards.entries.has('A001.mov')).toBe(false);
    expect(otherFile.parent.entries.has('theme.wav')).toBe(true);
    expect(world.files.find(file => file.id === 'm1')).toMatchObject({ projectPath: 'Raw/Shoot/Day 1/Interview.mov', sourceRootId: undefined, url: 'blob:m1' });
    expect(world.handles.get('media_m1')).toBe(copy);
    // The project is saved before the first original goes.
    expect(world.order.indexOf('save')).toBeLessThan(world.order.indexOf('remove:A001.mov'));
    expect(world.order.indexOf('clips:m1')).toBeLessThan(world.order.indexOf('remove:A001.mov'));
  });

  it('keeps a picked file\'s own handle for removal, never the switched one of the copy', async () => {
    const { project, picked, scan } = await setup();
    const removable = picked as MockFile & { remove?: () => Promise<void> };
    removable.remove = async () => { removable.parent.entries.delete(removable.name); removable.removed = true; };
    const items = await collectSourceItems(scan as never);
    const plan = planCollect(items.filter(item => item.mediaId === 'm3'), { structure: 'type', rename: false, mode: 'move', mediaFolder: 'Raw', includeProjectFiles: false });
    expect(plan.entries[0]).toMatchObject({ target: 'Raw/Images/still.png', action: 'move' });
    await rememberSourceHandles(['m3']);
    const result = await runCollect(plan, memoryJournal(), editorCollectPorts({ session: session as never, root: asDir(project) }));
    expect(result.moved).toHaveLength(1);
    expect(removable.removed).toBe(true);
    const copy = await (await (await project.getDirectoryHandle('Show Media')).getDirectoryHandle('Images')).getFileHandle('still.png');
    expect((copy as unknown as MockFile).removed).toBe(false);
  });

  it('says up front that a refused folder is only copied, and knows files that already lie in the project folder', async () => {
    const { project, scan } = await setup();
    const locked = new MockDirectory('Locked', 'denied'); fileIn(locked, 'b.mov', Uint8Array.of(1, 2, 3));
    world.roots.set('root:locked', locked);
    const footage = await project.getDirectoryHandle('Footage', { create: true }); const inside = fileIn(footage, 'wrong.mp4', Uint8Array.of(4, 5));
    world.handles.set('media_m5', inside);
    world.files.push({ id: 'm5', name: 'Wrong', type: 'video', parentId: 'f1', hasFileHandle: true },
      { id: 'm6', name: 'B', type: 'video', parentId: null, sourceRootId: 'root:locked', sourceRelativePath: 'b.mov' });
    const ready = (id: string, bytes: number) => ({ id, name: id, type: 'video', bytes, status: 'ready', identity: { hash: `sha256:${id}`, length: bytes } });
    const items = await collectSourceItems({ ...scan, items: [...scan.items, ready('m5', 2), ready('m6', 3)] } as never, asDir(project));
    const byId = new Map(items.map(item => [item.mediaId, item]));
    expect(byId.get('m6')!.keepSource).toMatch(/No permission to change the folder "Locked"/);
    expect(byId.get('m5')).toMatchObject({ location: 'project-folder', projectPath: 'Footage/wrong.mp4', fileName: 'wrong.mp4' });
    const plan = (includeProjectFiles: boolean) => planCollect(items.filter(item => ['m5', 'm6'].includes(item.mediaId)), { structure: 'panel', rename: false, mode: 'move', mediaFolder: 'Raw', includeProjectFiles });
    expect(plan(false).entries.map(entry => [entry.target, entry.action])).toEqual([['Raw/b.mov', 'copy']]);
    expect(plan(true).entries.map(entry => [entry.target, entry.action])).toEqual([['Raw/Shoot/wrong.mp4', 'move'], ['Raw/b.mov', 'copy']]);
  });

  it('maps the logical media folder to the physical one and refuses projects it cannot write', async () => {
    const root = asDir(new MockDirectory('Show'));
    expect(physicalProjectPath(root, 'Raw/Shoot/a.mov')).toBe('Show Media/Shoot/a.mov');
    expect(physicalProjectPath(root, 'Gather Logs/run.json')).toBe('Gather Logs/run.json');
    expect(await collectUnavailableReason(null, root)).toMatch(/Open a project/);
    expect(await collectUnavailableReason({ ...session, opening: { writable: false } } as never, root)).toMatch(/read-only/);
    expect(await collectUnavailableReason({ ...session, location: { kind: 'opfs' } } as never, root)).toMatch(/browser storage/);
    expect(await collectUnavailableReason(session as never, asDir(new MockDirectory('Show', 'prompt')))).toMatch(/not writable/);
    expect(await collectUnavailableReason(session as never, root)).toBeNull();
  });
});
