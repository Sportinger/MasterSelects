// A linked media folder (sourceRootId) whose read permission waits for the prompt after a reload or project switch:
// the editor says folder access is missing (one button) and reads the files through that folder, never "missing / Relink".
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

type Permission = 'granted' | 'prompt' | 'denied';
const mocks = vi.hoisted(() => ({
  handles: new Map<string, unknown>(),
  stored: new Map<string, unknown>(),
  files: [] as Array<Record<string, unknown>>,
}));

/** A media folder like Frida's: Material/<name> files, with a permission the test controls. */
function folder(name: string, files: Record<string, number>, permission: { state: Permission; requests: number }) {
  const file = (path: string, size: number) => ({
    kind: 'file', name: path.split('/').at(-1),
    getFile: async () => {
      if (permission.state !== 'granted') throw new DOMException('denied', 'NotAllowedError');
      return new File([new Uint8Array(size)], path.split('/').at(-1)!);
    },
    queryPermission: async () => permission.state,
  });
  const directory = (prefix: string): unknown => ({
    kind: 'directory', name: prefix.split('/').at(-1) || name,
    queryPermission: async () => permission.state,
    requestPermission: async () => { permission.requests++; permission.state = 'granted'; return 'granted'; },
    getDirectoryHandle: async (segment: string) => {
      const next = prefix ? `${prefix}/${segment}` : segment;
      if (!Object.keys(files).some(path => path.startsWith(`${next}/`))) throw new DOMException('gone', 'NotFoundError');
      return directory(next);
    },
    getFileHandle: async (segment: string) => {
      const path = prefix ? `${prefix}/${segment}` : segment;
      if (!(path in files)) throw new DOMException('gone', 'NotFoundError');
      return file(path, files[path]!);
    },
  });
  return directory('');
}

vi.mock('../../src/services/projectDB', () => ({ projectDB: {
  getStoredHandle: async (key: string) => mocks.handles.get(key),
  storeHandle: async (key: string, handle: unknown) => { mocks.stored.set(key, handle); },
} }));
vi.mock('../../src/services/fileSystemService', () => ({ fileSystemService: { getFileHandle: () => undefined, storeFileHandle: vi.fn() } }));
vi.mock('../../src/services/project/ProjectFileService', () => ({ projectFileService: {
  isProjectOpen: () => false, getProjectData: () => ({ mediaSourceRoots: [{ id: 'source-root:frida', name: 'Frida-Material' }] }), getProjectHandle: () => null,
} }));
vi.mock('../../src/services/project/repository/transaction/editorAsyncMutation', () => ({
  captureEditorAsyncMutation: () => ({ isCurrent: () => true }),
  bindEditorAsyncStore: (set: unknown, get: unknown) => ({ set, get }),
}));
vi.mock('../../src/services/project/mediaObjectUrlManager', () => ({
  createRenderablePrimaryMediaObjectUrl: async (id: string) => `blob:${id}`, revokeMediaFileObjectUrls: vi.fn(),
}));
vi.mock('../../src/stores/mediaStore/helpers/thumbnailHelpers', () => ({ createManagedThumbnailUrl: vi.fn(), createThumbnail: vi.fn() }));
vi.mock('../../src/stores/mediaStore/slices/fileManage/sourceReplacementCache', () => ({
  collectActiveTimelineClipsForMediaFileId: () => [], invalidateMediaSourceReplacementCaches: async () => {},
}));
vi.mock('../../src/stores/mediaStore/slices/fileManage/sourceResolution', () => ({ createMediaSourceReplacementPatch: async () => ({}) }));
vi.mock('../../src/stores/mediaStore/slices/fileManage/deleteRuntimeCleanup', () => ({ revokeMediaFileUrls: vi.fn() }));
vi.mock('../../src/stores/mediaStore/slices/fileManage/timelineClipReload', () => ({ updateTimelineClips: vi.fn() }));
vi.mock('../../src/services/project/mediaSourceValidation', () => ({
  isRestoredMediaSourceCompatible: async (expected: { fileSize?: number }, file: File) => !expected.fileSize || expected.fileSize === file.size,
}));

const { createMediaReloadActions } = await import('../../src/stores/mediaStore/slices/fileManage/reloadActions');
const { pauseMediaIfAccessLapsed } = await import('../../src/services/project/folderAccess/mediaLocationAccess');
const pause = await import('../../src/services/project/folderAccess/folderAccessPause');

const ROOT = 'source-root:frida';
const media = (id: string, path: string, size: number) => ({ id, name: path.split('/').at(-1), type: 'video', fileSize: size, sourceRootId: ROOT, sourceRelativePath: path, filePath: path });
function store() {
  const state = { files: mocks.files } as Record<string, unknown>;
  const get = () => state as never;
  const set = (update: (current: typeof state) => Partial<typeof state>) => { Object.assign(state, update(state)); mocks.files = state.files as never; };
  Object.assign(state, createMediaReloadActions(set as never, get as never, undefined as never));
  return state as unknown as { files: Array<Record<string, unknown>>; reloadFile(id: string): Promise<boolean>; reloadAllFiles(): Promise<number> };
}

beforeEach(() => { mocks.handles.clear(); mocks.stored.clear(); });
afterEach(() => pause.resetFolderAccessPause());

describe('media in a linked folder after a reload or project switch', () => {
  it('reloads every file through its folder (sourceRootId + sourceRelativePath), without a per-file handle', async () => {
    const permission = { state: 'granted' as Permission, requests: 0 };
    mocks.handles.set(`media_source_root:${ROOT}`, folder('Frida-Material', { 'Material/a.mov': 10, 'Material/Tag 2/b.mov': 20 }, permission));
    mocks.files = [media('a', 'Material/a.mov', 10), media('b', 'Material/Tag 2/b.mov', 20)];
    const actions = store();
    expect(await actions.reloadAllFiles()).toBe(2);
    expect(actions.files.every(file => file.file instanceof File)).toBe(true);
    // The handle is kept per file too, as the hand fix on Roman's tab did.
    expect([...mocks.stored.keys()].toSorted()).toEqual(['media_a', 'media_b']);
  });

  it('asks for the folder once when its access waits for the prompt, then reads all its files', async () => {
    const permission = { state: 'prompt' as Permission, requests: 0 };
    mocks.handles.set(`media_source_root:${ROOT}`, folder('Frida-Material', { 'Material/a.mov': 10, 'Material/b.mov': 20 }, permission));
    mocks.files = [media('a', 'Material/a.mov', 10), media('b', 'Material/b.mov', 20)];
    const actions = store();
    expect(await actions.reloadAllFiles()).toBe(2);
    expect(permission.requests).toBe(1);
  });

  it('does not take a different file of the same name', async () => {
    const permission = { state: 'granted' as Permission, requests: 0 };
    mocks.handles.set(`media_source_root:${ROOT}`, folder('Frida-Material', { 'Material/a.mov': 99 }, permission));
    mocks.files = [media('a', 'Material/a.mov', 10)];
    expect(await store().reloadFile('a')).toBe(false);
  });

  it('says folder access is missing, and does not send the media to Relink, when only the folder waits for the prompt', async () => {
    const permission = { state: 'prompt' as Permission, requests: 0 };
    mocks.handles.set(`media_source_root:${ROOT}`, folder('Frida-Material', { 'Material/a.mov': 10 }, permission));
    // Nothing was granted in this session yet (a fresh reload): before, this went to the reconnect dialog.
    expect(await pauseMediaIfAccessLapsed({ id: 'a', sourceRootId: ROOT }, null)).toBe(true);
    expect(pause.getFolderAccessPause()).toMatchObject({ paused: true, missing: true, mediaIds: ['a'] });
    expect(pause.describeFolderAccessPause(pause.getFolderAccessPause())).toMatch(/needs your permission again/);
  });

  it('keeps the old answer for media without a linked folder, and for a folder that is allowed', async () => {
    expect(await pauseMediaIfAccessLapsed({ id: 'x' }, null)).toBe(false);
    mocks.handles.set(`media_source_root:${ROOT}`, folder('Frida-Material', {}, { state: 'granted', requests: 0 }));
    expect(await pauseMediaIfAccessLapsed({ id: 'a', sourceRootId: ROOT }, null)).toBe(false);
    expect(pause.getFolderAccessPause().paused).toBe(false);
  });
});
