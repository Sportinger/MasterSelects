import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { beforeEach, describe, expect, it } from 'vitest';
import { PATH_FILE_PATH, pathFileVersion, readPathFile, removePathFile, writePathFile } from '../../src/services/project/projectPathFile';
import { isArchivedRepositoryPath } from '../../src/services/project/repository/archive/archiveTransport';
import { projectPlaceOf } from '../../src/services/project/saveLocations';

// A folder tree in memory: paths to text, like a project folder on disk.
type Tree = Map<string, string>;
const notFound = () => Object.assign(new Error('missing'), { name: 'NotFoundError' });
function folder(tree: Tree, path: string, name: string, writable = true): FileSystemDirectoryHandle {
  const at = (child: string) => (path ? `${path}/${child}` : child);
  return {
    kind: 'directory', name,
    getDirectoryHandle: async (child: string, options?: { create?: boolean }) => {
      const dir = `${at(child)}/`;
      if (![...tree.keys()].some(key => key.startsWith(dir))) {
        if (!options?.create) throw notFound();
        if (!writable) throw Object.assign(new Error('denied'), { name: 'NotAllowedError' });
        tree.set(dir, '');
      }
      return folder(tree, at(child), child, writable);
    },
    getFileHandle: async (child: string, options?: { create?: boolean }) => {
      const file = at(child);
      if (!tree.has(file) && !options?.create) throw notFound();
      return {
        getFile: async () => ({ text: async () => tree.get(file) ?? '' }),
        createWritable: async () => {
          let text = '';
          return { write: async (chunk: string) => { text += chunk; }, close: async () => { tree.set(file, text); } };
        },
      };
    },
    removeEntry: async (child: string) => {
      if (!tree.delete(at(child))) throw notFound();
    },
  } as unknown as FileSystemDirectoryHandle;
}

describe('the project path recorded in the project folder', () => {
  let tree: Tree;
  let project: FileSystemDirectoryHandle;
  beforeEach(() => {
    tree = new Map();
    project = folder(tree, '', 'Frida Trailer');
  });

  it('records one readable line in .masterselects/local and reads it back in any browser', async () => {
    expect(await readPathFile(project)).toBeNull();
    const before = pathFileVersion();
    expect(await writePathFile(project, '/home/me/Videos/Frida Trailer')).toBe(true);
    expect(PATH_FILE_PATH).toBe('.masterselects/local/project-path.txt');
    expect(tree.get(PATH_FILE_PATH)).toBe('/home/me/Videos/Frida Trailer\n');
    expect(pathFileVersion()).toBe(before + 1);
    expect(await readPathFile(project)).toBe('/home/me/Videos/Frida Trailer');
  });

  it('takes a file written by hand (BOM, CRLF, blank lines) and ignores one whose last folder no longer fits', async () => {
    tree.set(PATH_FILE_PATH, '\uFEFF\r\nD:\\Shows\\Frida Trailer\r\n');
    expect(await readPathFile(project)).toBe('D:\\Shows\\Frida Trailer');
    tree.set(PATH_FILE_PATH, '/home/me/Old name\n');
    expect(await readPathFile(project)).toBeNull();
    tree.set(PATH_FILE_PATH, 'not a path');
    expect(await readPathFile(project)).toBeNull();
  });

  it('survives a folder without write access, and Remove deletes the file (a missing one counts as removed)', async () => {
    expect(await writePathFile(folder(tree, '', 'Frida Trailer', false), '/x/Frida Trailer')).toBe(false);
    await writePathFile(project, '/x/Frida Trailer');
    expect(await removePathFile(project)).toBe(true);
    expect(tree.has(PATH_FILE_PATH)).toBe(false);
    expect(await removePathFile(project)).toBe(true);
  });

  it('stays out of every archive (.msproj and the Gather ZIP share the same list of paths)', () => {
    expect(isArchivedRepositoryPath(PATH_FILE_PATH)).toBe(false);
    expect(isArchivedRepositoryPath('.masterselects/commits/abc')).toBe(true);
    expect(isArchivedRepositoryPath('project.msrepo.json')).toBe(true);
  });

  it('is never read by the code that shares, syncs or copies projects (cloud, collaborators, repository)', () => {
    const sources = (dir: string): string[] => readdirSync(dir, { recursive: true, encoding: 'utf8' })
      .filter(file => /\.tsx?$/.test(file)).map(file => join(dir, file));
    const sharing = [...sources('src/collab'), ...sources('src/services/collab'), ...sources('src/services/project/repository'),
      ...sources('src/services/project/gather')];
    expect(sharing.length).toBeGreaterThan(50);
    for (const file of sharing) expect(readFileSync(file, 'utf8'), file).not.toMatch(/projectPathFile|project-path\.txt|\.masterselects\/local/);
  });

  it('shows after a path entered in this browser and before the helper, parent levels and the name', () => {
    const handle = { kind: 'directory', name: 'Frida Trailer' } as unknown as FileSystemDirectoryHandle;
    const at = { kind: 'fsa' as const, handle };
    expect(projectPlaceOf(at, { filePath: '/a/b/Frida Trailer', helperPath: '/h/Frida Trailer' })).toMatchObject({ source: 'folder-file', fullPath: '/a/b/Frida Trailer' });
    expect(projectPlaceOf(at, { enteredPath: '/e/Frida Trailer', filePath: '/a/b/Frida Trailer' }).source).toBe('entered-path');
  });
});
