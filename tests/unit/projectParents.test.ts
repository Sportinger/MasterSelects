import { beforeEach, describe, expect, it, vi } from 'vitest';

// Folders as paths; the browser grants access per folder and everything inside it (as Chrome does).
const disk = vi.hoisted(() => ({
  stored: new Map<string, unknown>(),
  granted: new Set<string>(),
  answer: 'granted' as PermissionState,
  asked: [] as string[],
}));
vi.mock('../../src/services/projectDB', () => ({
  projectDB: {
    listHandleKeys: async () => [...disk.stored.keys()],
    getStoredHandle: async (key: string) => disk.stored.get(key) ?? null,
    storeHandle: async (key: string, handle: unknown) => { disk.stored.set(key, handle); },
    deleteHandle: async (key: string) => { disk.stored.delete(key); },
  },
}));
vi.mock('../../src/services/project/core/projectRootAccess', () => ({ resolveProjectRootMode: () => 'fsa' }));

import {
  allowProjectFolder, chooseProjectParent, findProjectParent, keepProjectParent, listProjectParents, projectParentsVersion, removeProjectParent,
  resetProjectParentsForTests,
} from '../../src/services/project/core/projectParents';

type Folder = FileSystemDirectoryHandle & { path: string[] };
const covered = (path: string[]) => [...disk.granted].some(grant => path.join('/').startsWith(grant));
function folder(...path: string[]): Folder {
  return {
    kind: 'directory', name: path.at(-1)!, path,
    resolve: async (child: Folder) => (child.path.slice(0, path.length).join('/') === path.join('/') ? child.path.slice(path.length) : null),
    isSameEntry: async (other: Folder) => other.path.join('/') === path.join('/'),
    getDirectoryHandle: async (name: string) => folder(...path, name),
    queryPermission: async () => (covered(path) ? 'granted' : 'prompt'),
    requestPermission: async () => {
      disk.asked.push(path.join('/'));
      if (disk.answer === 'granted') disk.granted.add(path.join('/'));
      return disk.answer;
    },
  } as unknown as Folder;
}
const project = folder('home', 'me', 'Shows', 'Frida Trailer');
const pick = (chosen: Folder) => vi.stubGlobal('showDirectoryPicker', vi.fn(async () => chosen));
const cancelPick = () => vi.stubGlobal('showDirectoryPicker', vi.fn(async () => { throw new DOMException('cancelled', 'AbortError'); }));

describe('parent folders of picked projects', () => {
  beforeEach(() => {
    disk.stored.clear(); disk.granted.clear(); disk.asked = []; disk.answer = 'granted';
    resetProjectParentsForTests();
    vi.unstubAllGlobals();
  });

  it('keeps a chosen folder only when it contains the project, and says why not otherwise', async () => {
    pick(folder('home', 'me', 'Elsewhere'));
    expect(await chooseProjectParent(project)).toEqual({ ok: false, reason: 'not-containing', message: 'This folder does not contain the project.' });
    pick(folder('home', 'me', 'Shows', 'Frida Trailer'));
    expect(await chooseProjectParent(project)).toMatchObject({ ok: false, message: 'Choose the folder above the project folder, not the project folder itself.' });
    cancelPick();
    expect(await chooseProjectParent(project)).toEqual({ ok: false, reason: 'cancelled', message: null });
    expect(disk.stored.size).toBe(0);

    const before = projectParentsVersion();
    pick(folder('home', 'me'));
    const kept = await chooseProjectParent(project);
    expect(kept).toMatchObject({ ok: true, match: { inside: ['Shows', 'Frida Trailer'] } });
    expect(projectParentsVersion()).toBe(before + 1);
    // The same folder again is not stored twice.
    await chooseProjectParent(project);
    expect(disk.stored.size).toBe(1);
    expect(globalThis.showDirectoryPicker).toHaveBeenCalledWith({ id: 'ms-project-parent', mode: 'readwrite', startIn: project });
  });

  it('counts the remembered projects folder, takes the longest match, and forgets a parent on request', async () => {
    disk.stored.set('projectsFolder', folder('home', 'me', 'Shows'));
    disk.stored.set('projectParent:a', folder('home', 'me'));
    disk.stored.set('projectParent:b', folder('home', 'other'));
    expect((await listProjectParents()).map(parent => parent.key)).toEqual(['projectsFolder', 'projectParent:a', 'projectParent:b']);
    expect(await findProjectParent(project)).toMatchObject({ key: 'projectParent:a', inside: ['Shows', 'Frida Trailer'] });
    await removeProjectParent('projectParent:a');
    expect(await findProjectParent(project)).toMatchObject({ key: 'projectsFolder', inside: ['Frida Trailer'] });
    await removeProjectParent('lastProject');
    expect(disk.stored.has('projectsFolder')).toBe(true);
  });

  it('keeps the place of every new project as a parent, once, and forgets it together with the same projects folder', async () => {
    const shows = folder('home', 'me', 'Shows');
    disk.stored.set('projectsFolder', shows);
    await keepProjectParent(shows);
    await keepProjectParent(folder('home', 'me', 'Shows'));
    const kept = [...disk.stored.keys()].filter(key => key.startsWith('projectParent:'));
    expect(kept).toHaveLength(1);
    // "Place / project" right away; the kept entry is shown (not the projects folder), so forgetting it really removes it.
    expect(await findProjectParent(project)).toMatchObject({ key: kept[0], inside: ['Frida Trailer'] });
    await removeProjectParent(kept[0]);
    expect(await findProjectParent(project)).toBeNull();
    // A second place, also after the projects folder moved on: both stay known.
    await keepProjectParent(folder('home', 'other'));
    await keepProjectParent(folder('home', 'me'));
    expect([...disk.stored.keys()].filter(key => key.startsWith('projectParent:'))).toHaveLength(2);
  });

  it('asks once for the parent folder, which allows the project inside it', async () => {
    disk.stored.set('projectParent:a', folder('home', 'me'));
    expect(await allowProjectFolder(project, 'readwrite')).toBe(project);
    expect(disk.asked).toEqual(['home/me']);
    // Another project in the same parent needs no prompt now.
    expect(await allowProjectFolder(folder('home', 'me', 'Shows', 'Other'), 'readwrite')).not.toBeNull();
    expect(disk.asked).toEqual(['home/me']);
  });

  it('fetches the project folder again through the names when its old handle stays closed', async () => {
    const stale = { ...project, queryPermission: async () => 'prompt' } as unknown as Folder;
    disk.stored.set('projectParent:a', folder('home', 'me'));
    const allowed = await allowProjectFolder(stale, 'readwrite') as Folder;
    expect(allowed).not.toBe(stale);
    expect(allowed.path).toEqual(project.path);
  });

  it('falls back to the project folder itself when the parent is refused, and does not ask that parent again', async () => {
    disk.stored.set('projectParent:a', folder('home', 'me'));
    disk.answer = 'denied';
    expect(await allowProjectFolder(project, 'readwrite')).toBeNull();
    expect(disk.asked).toEqual(['home/me', 'home/me/Shows/Frida Trailer']);
    disk.asked = [];
    disk.answer = 'granted';
    expect(await allowProjectFolder(project, 'readwrite')).toBe(project);
    expect(disk.asked).toEqual(['home/me/Shows/Frida Trailer']);
  });

  it('asks for the project folder as before when no parent holds it', async () => {
    expect(await allowProjectFolder(project, 'read')).toBe(project);
    expect(disk.asked).toEqual(['home/me/Shows/Frida Trailer']);
  });
});
