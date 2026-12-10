import { beforeEach, describe, expect, it, vi } from 'vitest';
import { folderOfPath, learnProjectPath, readKnownProjectPath } from '../../src/services/project/projectPathFromHelper';
import type { RepositorySession } from '../../src/services/project/repository/RepositorySession';

// A project folder that records which files exist in it.
function projectFolder(name: string, files = new Set<string>()) {
  return {
    kind: 'directory', name, files,
    getFileHandle: vi.fn(async (file: string) => {
      files.add(file);
      return { createWritable: async () => ({ write: async () => {}, close: async () => {} }) };
    }),
    removeEntry: vi.fn(async (file: string) => { files.delete(file); }),
    entries: async function* () { for (const file of files) yield [file, { kind: 'file' }]; },
  };
}
function session(folder: ReturnType<typeof projectFolder>, writable = true, id = crypto.randomUUID()) {
  return { location: { kind: 'fsa', handle: folder }, opening: { writable, locationId: 'loc' }, descriptor: { repositoryId: id } } as unknown as RepositorySession;
}
const helper = (answer: (marker: string) => string | null, connected = true) => ({
  isConnected: () => connected,
  locateFile: vi.fn(async (marker: string) => answer(marker)),
});

describe('real project path from the helper', () => {
  beforeEach(() => localStorage.clear());

  it('finds the folder through a marker file, keeps the path in this browser and removes the marker', async () => {
    const folder = projectFolder('Frida Trailer');
    const open = session(folder);
    const found = helper((marker) => `/home/me/Videos/Shows/Frida Trailer/${marker}`);
    expect(await learnProjectPath(open, found)).toBe('/home/me/Videos/Shows/Frida Trailer');
    expect(found.locateFile).toHaveBeenCalledWith(expect.stringMatching(/^\.ms-locate-/));
    expect(folder.files.size).toBe(0);
    expect(readKnownProjectPath(open)).toBe('/home/me/Videos/Shows/Frida Trailer');
    // One search per opening.
    await learnProjectPath(open, found);
    expect(found.locateFile).toHaveBeenCalledTimes(1);
  });

  it('accepts only a folder with the project name and forgets a path that no longer holds the marker', async () => {
    const folder = projectFolder('Frida Trailer');
    const id = crypto.randomUUID();
    localStorage.setItem(`ms.projectPath:${id}:loc`, '/old/Frida Trailer');
    const open = session(folder, true, id);
    expect(await learnProjectPath(open, helper((marker) => `/somewhere/Other/${marker}`))).toBeNull();
    expect(readKnownProjectPath(open)).toBeNull();
    expect(folder.files.size).toBe(0);
  });

  it('writes nothing in a folder another tab writes, nor without the helper', async () => {
    const folder = projectFolder('Frida Trailer');
    const reader = helper(() => '/x/Frida Trailer/m');
    expect(await learnProjectPath(session(folder, false), reader)).toBeNull();
    const offline = helper(() => '/x/Frida Trailer/m', false);
    expect(await learnProjectPath(session(folder), offline)).toBeNull();
    expect(folder.getFileHandle).not.toHaveBeenCalled();
    expect(reader.locateFile).not.toHaveBeenCalled();
  });

  it('removes markers a crash or reload left behind, and the marker also after a failed search', async () => {
    const folder = projectFolder('Frida Trailer', new Set(['.ms-locate-old', 'project.json']));
    const failing = { isConnected: () => true, locateFile: vi.fn(async () => { throw new Error('helper gone'); }) };
    expect(await learnProjectPath(session(folder), failing)).toBeNull();
    expect([...folder.files]).toEqual(['project.json']);
  });

  it('splits helper paths in both separators', () => {
    expect(folderOfPath('C:\\Users\\me\\Shows\\Frida\\m')).toEqual({ folder: 'C:\\Users\\me\\Shows\\Frida', name: 'Frida' });
  });
});
