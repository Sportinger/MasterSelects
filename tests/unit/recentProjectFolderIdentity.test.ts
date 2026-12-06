import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const db = vi.hoisted(() => ({ handles: new Map<string, unknown>() }));
vi.mock('../../src/services/projectDB', () => ({
  projectDB: {
    storeHandle: vi.fn(async (key: string, handle: unknown) => { db.handles.set(key, handle); }),
    getStoredHandle: vi.fn(async (key: string) => db.handles.get(key) ?? null),
    deleteHandle: vi.fn(async (key: string) => { db.handles.delete(key); }),
  },
}));

import {
  addRecentFsaProject,
  getRecentProjects,
  recentProjectFolderPickerId,
  restoreRecentFsaProjectHandle,
} from '../../src/services/project/recentProjects';
import { projectPickerId } from '../../src/services/project/pickerMemory';

function directory(name: string) {
  const handle = { kind: 'directory', name, isSameEntry: async (other: unknown) => other === handle };
  return handle as unknown as FileSystemDirectoryHandle;
}

beforeEach(() => {
  localStorage.clear(); db.handles.clear();
  Object.assign(window, { showDirectoryPicker: vi.fn(), showSaveFilePicker: vi.fn() });
});
afterEach(() => {
  delete (window as { showDirectoryPicker?: unknown }).showDirectoryPicker;
  delete (window as { showSaveFilePicker?: unknown }).showSaveFilePicker;
});

describe('recent folder project identity', () => {
  it('remembers the repository, folder name and the picker id a new project was created with', async () => {
    const frida = directory('frida');
    await addRecentFsaProject(frida, { name: 'frida' } as never, { repositoryId: 'repo-frida', folderPickerId: 'ms-p-new' });
    const [entry] = getRecentProjects();
    expect(entry).toMatchObject({ backend: 'fsa', name: 'frida', repositoryId: 'repo-frida', folderName: 'frida', folderPickerId: 'ms-p-new' });
    expect(recentProjectFolderPickerId(entry!)).toBe('ms-p-new');
  });

  it('keeps the picker id Chrome already remembers when the same folder opens again', async () => {
    const frida = directory('frida');
    await addRecentFsaProject(frida, { name: 'frida' } as never, { repositoryId: 'repo-frida', folderPickerId: 'ms-p-first' });
    await addRecentFsaProject(frida, { name: 'frida (renamed)' } as never, { repositoryId: 'repo-frida' });
    const entries = getRecentProjects();
    expect(entries).toHaveLength(1);
    expect(entries[0]).toMatchObject({ name: 'frida (renamed)', folderPickerId: 'ms-p-first', repositoryId: 'repo-frida' });
  });

  it('derives a stable picker id for entries that have none', () => {
    const base = { id: 'recent-1', name: 'frida', backend: 'fsa' as const, lastOpenedAt: 1, handleKey: 'recentProject:recent-1' };
    expect(recentProjectFolderPickerId(base)).toBe(projectPickerId('project', 'recent-1'));
    expect(recentProjectFolderPickerId({ ...base, repositoryId: 'repo-frida' })).toBe(projectPickerId('project', 'repo-frida'));
  });

  it('stores a re-picked folder under the entry\'s own handle key and keeps the entry', async () => {
    localStorage.setItem('ms-recent-projects', JSON.stringify([{
      id: 'recent-1', name: 'frida', backend: 'fsa', handleKey: 'recentProject:recent-1', lastOpenedAt: 5, mediaSourceRootIds: ['source-root:venue'],
    }]));
    const frida = directory('frida');
    await expect(restoreRecentFsaProjectHandle('recent-1', frida, 'ms-p-derived')).resolves.toBe(true);
    expect(db.handles.get('recentProject:recent-1')).toBe(frida);
    expect(getRecentProjects()[0]).toMatchObject({ id: 'recent-1', folderPickerId: 'ms-p-derived', folderName: 'frida', mediaSourceRootIds: ['source-root:venue'] });
    // Opening it afterwards finds the same entry through the stored handle.
    await addRecentFsaProject(frida, { name: 'frida' } as never, { repositoryId: 'repo-frida' });
    expect(getRecentProjects()).toHaveLength(1);
    expect(getRecentProjects()[0]).toMatchObject({ id: 'recent-1', folderPickerId: 'ms-p-derived', repositoryId: 'repo-frida' });
    await expect(restoreRecentFsaProjectHandle('missing', frida, 'ms-p-x')).resolves.toBe(false);
  });
});
