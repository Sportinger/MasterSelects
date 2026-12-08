import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
const mock = vi.hoisted(() => ({ getStoredHandle: vi.fn(), remove: vi.fn(), load: vi.fn(), permission: vi.fn(), request: vi.fn(), recent: vi.fn(), requestRoots: vi.fn(), requestFiles: vi.fn(), restore: vi.fn(), picker: vi.fn() }));
const recentEntry = { id: 'recent', backend: 'fsa', name: 'Test project', handleKey: 'recentProject:recent' };
vi.mock('../../src/services/projectDB', () => ({ projectDB: { getStoredHandle: mock.getStoredHandle } }));
vi.mock('../../src/services/project/recentProjects', async (importOriginal) => ({
  ...await importOriginal<typeof import('../../src/services/project/recentProjects')>(),
  getRecentProject: mock.recent, removeRecentProject: mock.remove, restoreRecentFsaProjectHandle: mock.restore,
}));
vi.mock('../../src/services/project/mediaSourceRootAccess', () => ({ requestMediaSourceRootAccess: mock.requestRoots, requestMediaFileAccess: mock.requestFiles }));
import { openRecentProject, type RecentProjectOpeningContext } from '../../src/services/project/fileService/recentProjectOpening';
import { projectPickerId, wasPickerIdUsed } from '../../src/services/project/pickerMemory';
const context = { isFsaAvailable: true, coreService: { loadProject: mock.load }, activateFsaBackend: vi.fn(), ensureNativeBackendReady: vi.fn() } as unknown as RecentProjectOpeningContext;

interface FakeFolder { kind: 'directory'; name: string }
/** A picked folder: optional repository descriptor, plain files and subfolders. */
function folder(name: string, content: { repositoryId?: string; files?: string[]; children?: FakeFolder[] } = {}): FakeFolder {
  const files = content.files ?? [];
  return {
    kind: 'directory', name,
    queryPermission: mock.permission, requestPermission: mock.request,
    async getFileHandle(fileName: string) {
      if (fileName === 'project.msrepo.json' && content.repositoryId) {
        const text = JSON.stringify({ format: 'masterselects-repository', repositoryId: content.repositoryId });
        return { kind: 'file', name: fileName, getFile: async () => ({ size: text.length, text: async () => text }) };
      }
      if (files.includes(fileName)) return { kind: 'file', name: fileName, getFile: async () => ({ size: 2, text: async () => '{}' }) };
      throw new DOMException(`${fileName} not found`, 'NotFoundError');
    },
    async *values() {
      for (const child of content.children ?? []) yield child;
      for (const file of files) yield { kind: 'file', name: file };
    },
  } as FakeFolder;
}

beforeEach(() => {
  vi.clearAllMocks(); localStorage.clear();
  mock.recent.mockReturnValue(recentEntry); mock.requestRoots.mockResolvedValue(undefined); mock.requestFiles.mockResolvedValue(undefined); mock.permission.mockResolvedValue('granted'); mock.request.mockResolvedValue('granted'); mock.load.mockResolvedValue(true); mock.restore.mockResolvedValue(true);
  mock.getStoredHandle.mockResolvedValue({ kind: 'directory', async *keys() {}, queryPermission: mock.permission, requestPermission: mock.request });
});
afterEach(() => { delete (window as { showDirectoryPicker?: unknown }).showDirectoryPicker; });

describe('recent project opening', () => {
  it('retains links after temporary package read failures', async () => {
    mock.load.mockResolvedValue(false);
    await expect(openRecentProject(context, 'recent')).rejects.toThrow('folder link has been kept');
    expect(mock.remove).not.toHaveBeenCalled();
  });
  it('requests renewed permission and opens the same stored folder', async () => {
    mock.permission.mockResolvedValue('prompt');
    await expect(openRecentProject(context, 'recent')).resolves.toBe(true);
    expect(mock.request).toHaveBeenCalledWith({ mode: 'readwrite' }); expect(mock.load).toHaveBeenCalledOnce();
    expect(mock.picker).not.toHaveBeenCalled();
  });
  it('re-allows the project media folders before loading', async () => {
    mock.recent.mockReturnValue({ ...recentEntry, mediaSourceRootIds: ['source-root:1'] });
    const order: string[] = [];
    mock.requestRoots.mockImplementation(async () => { order.push('roots'); });
    mock.load.mockImplementation(async () => { order.push('load'); return true; });
    await expect(openRecentProject(context, 'recent')).resolves.toBe(true);
    expect(mock.requestRoots).toHaveBeenCalledWith(['source-root:1']); expect(order).toEqual(['roots', 'load']);
  });
  it('re-allows linked media files in the same click, before loading', async () => {
    mock.recent.mockReturnValue({ ...recentEntry, mediaFileIds: ['media-1', 'media-2'] });
    const order: string[] = [];
    mock.requestFiles.mockImplementation(async () => { order.push('files'); });
    mock.load.mockImplementation(async () => { order.push('load'); return true; });
    await expect(openRecentProject(context, 'recent')).resolves.toBe(true);
    expect(mock.requestFiles).toHaveBeenCalledWith(['media-1', 'media-2']); expect(order).toEqual(['files', 'load']);
  });
  it('preserves denied access for later recovery', async () => {
    mock.permission.mockResolvedValue('prompt'); mock.request.mockResolvedValue('denied');
    await expect(openRecentProject(context, 'recent')).rejects.toThrow('not granted');
    expect(mock.remove).not.toHaveBeenCalled(); expect(mock.load).not.toHaveBeenCalled();
  });
});

// 2026-12: the disk filled up and Chrome evicted the site storage; fsHandles was empty, the recent list was not.
describe('recovery when the stored folder handle is gone', () => {
  const frida = { ...recentEntry, name: 'frida', repositoryId: 'repo-frida', folderName: 'frida', folderPickerId: 'ms-p-frida', mediaSourceRootIds: ['source-root:venue'], mediaFileIds: ['media-glb'] };
  beforeEach(() => {
    mock.getStoredHandle.mockResolvedValue(null);
    (window as { showDirectoryPicker?: unknown }).showDirectoryPicker = mock.picker;
  });

  it('opens the picker with the project id, stores the confirmed folder under the entry and opens it', async () => {
    mock.recent.mockReturnValue(frida);
    const projectFolder = folder('frida', { repositoryId: 'repo-frida' });
    mock.picker.mockResolvedValue(projectFolder);
    const onFolderRecovery = vi.fn();

    await expect(openRecentProject(context, 'recent', { onFolderRecovery })).resolves.toBe(true);

    expect(onFolderRecovery).toHaveBeenCalledWith('frida');
    expect(mock.picker).toHaveBeenCalledWith({ id: 'ms-p-frida', mode: 'readwrite', startIn: 'documents' });
    expect(mock.restore).toHaveBeenCalledWith('recent', projectFolder, 'ms-p-frida');
    expect(mock.requestRoots).toHaveBeenCalledWith(['source-root:venue']);
    expect(mock.requestFiles).toHaveBeenCalledWith(['media-glb']);
    expect(mock.load).toHaveBeenCalledWith(projectFolder);
    expect(wasPickerIdUsed('ms-p-frida')).toBe(true);
    expect(mock.remove).not.toHaveBeenCalled();
  });

  // Production: "Project recent open failed: A requested file or directory could not be found".
  it('asks for the new place of a project folder that was moved or deleted', async () => {
    mock.getStoredHandle.mockResolvedValue({ kind: 'directory', name: 'old', queryPermission: mock.permission, requestPermission: mock.request,
      keys: () => ({ next: async () => { throw new DOMException('gone', 'NotFoundError'); } }) });
    const moved = folder('moved', { repositoryId: 'repo-1' });
    mock.recent.mockReturnValue({ ...recentEntry, repositoryId: 'repo-1' });
    mock.picker.mockResolvedValue(moved);
    await expect(openRecentProject(context, 'recent')).resolves.toBe(true);
    expect(mock.load).toHaveBeenCalledWith(moved);
    mock.picker.mockRejectedValue(new DOMException('Must be handling a user gesture', 'SecurityError'));
    await expect(openRecentProject(context, 'recent')).rejects.toThrow('was moved, renamed or deleted');
    expect(mock.remove).not.toHaveBeenCalled();
  });
  it('finds the project inside the picked parent folder, where a new project id reopens', async () => {
    mock.recent.mockReturnValue(frida);
    const projectFolder = folder('frida', { repositoryId: 'repo-frida' });
    const parent = folder('masterselects', { children: [folder('venue'), folder('frida-old', { repositoryId: 'repo-other' }), projectFolder], files: ['notes.txt'] });
    mock.picker.mockResolvedValue(parent);
    await expect(openRecentProject(context, 'recent')).resolves.toBe(true);
    expect(mock.restore).toHaveBeenCalledWith('recent', projectFolder, 'ms-p-frida');
    expect(mock.load).toHaveBeenCalledWith(projectFolder);
  });

  it('refuses another project, even with the same folder name, and keeps the entry', async () => {
    mock.recent.mockReturnValue(frida);
    mock.picker.mockResolvedValue(folder('frida', { repositoryId: 'repo-copy' }));
    await expect(openRecentProject(context, 'recent')).rejects.toThrow('"frida" is not the folder of "frida". Click "frida" again and choose its project folder.');
    expect(mock.restore).not.toHaveBeenCalled(); expect(mock.load).not.toHaveBeenCalled(); expect(mock.remove).not.toHaveBeenCalled();
  });

  it('refuses an unrelated folder with a short message', async () => {
    mock.recent.mockReturnValue(frida);
    mock.picker.mockResolvedValue(folder('Originale', { files: ['halle_raum.glb'] }));
    await expect(openRecentProject(context, 'recent')).rejects.toThrow('"Originale" is not the folder of "frida".');
    expect(mock.load).not.toHaveBeenCalled(); expect(mock.remove).not.toHaveBeenCalled();
  });

  it('treats a cancelled picker as no error and keeps the entry', async () => {
    mock.recent.mockReturnValue(frida);
    mock.picker.mockRejectedValue(new DOMException('The user aborted a request.', 'AbortError'));
    await expect(openRecentProject(context, 'recent')).rejects.toMatchObject({ name: 'AbortError' });
    expect(mock.restore).not.toHaveBeenCalled(); expect(mock.load).not.toHaveBeenCalled(); expect(mock.remove).not.toHaveBeenCalled();
    expect(wasPickerIdUsed('ms-p-frida')).toBe(false);
  });

  it('matches an entry from before repository ids by its project folder name and derives a stable picker id', async () => {
    const projectFolder = folder('Test project', { files: ['project.json'] });
    mock.picker.mockResolvedValue(projectFolder);
    await expect(openRecentProject(context, 'recent')).resolves.toBe(true);
    const derived = projectPickerId('project', 'recent');
    expect(mock.picker).toHaveBeenCalledWith({ id: derived, mode: 'readwrite', startIn: 'documents' });
    expect(mock.restore).toHaveBeenCalledWith('recent', projectFolder, derived);
  });

  it('does not accept a same-named folder without a project for an old entry', async () => {
    mock.picker.mockResolvedValue(folder('Test project', { files: ['readme.txt'] }));
    await expect(openRecentProject(context, 'recent')).rejects.toThrow('is not the folder of "Test project"');
    expect(mock.load).not.toHaveBeenCalled();
  });

  it('derives the picker id from the repository when the entry has none yet', async () => {
    mock.recent.mockReturnValue({ ...frida, folderPickerId: undefined });
    mock.picker.mockResolvedValue(folder('frida', { repositoryId: 'repo-frida' }));
    await expect(openRecentProject(context, 'recent')).resolves.toBe(true);
    expect(mock.picker).toHaveBeenCalledWith(expect.objectContaining({ id: projectPickerId('project', 'repo-frida') }));
  });

  it('still points to Open existing where no folder picker exists', async () => {
    delete (window as { showDirectoryPicker?: unknown }).showDirectoryPicker;
    await expect(openRecentProject(context, 'recent')).rejects.toThrow('Open existing');
    expect(mock.remove).not.toHaveBeenCalled(); expect(mock.load).not.toHaveBeenCalled();
  });
});
