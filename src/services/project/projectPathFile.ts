// The path of a picked project folder, recorded in the folder itself: `.masterselects/local/project-path.txt`, one
// line of UTF-8 text. So the path shows in every browser and profile on this computer and after cleared site data,
// which the copy in localStorage cannot. It is local to this computer: the repository never reads it as project
// data, so it does not go to the cloud, to collaborators, into a Gather ZIP or an .msproj archive (those carry only
// the repository's segments, artifacts, commits and views; see archiveTransport.ts). It may be written by hand or by
// a script; a file that is there is taken without asking. A path whose last folder no longer has the project
// folder's name (the folder was renamed) is ignored. A moved or copied folder cannot be told apart, so the UI names
// the source honestly: "Path as last recorded in this folder".

import { Logger } from '../logger';
import { checkEnteredPath } from './enteredProjectPath';

const log = Logger.create('ProjectPathFile');

export const PATH_FILE_FOLDERS = ['.masterselects', 'local'] as const;
export const PATH_FILE_NAME = 'project-path.txt';
/** The file's place inside the project folder, for the docs and messages. */
export const PATH_FILE_PATH = `${PATH_FILE_FOLDERS.join('/')}/${PATH_FILE_NAME}`;

type Folder = FileSystemDirectoryHandle & {
  getDirectoryHandle(name: string, options?: { create?: boolean }): Promise<FileSystemDirectoryHandle>;
  getFileHandle(name: string, options?: { create?: boolean }): Promise<FileSystemFileHandle>;
  removeEntry(name: string): Promise<void>;
};

let version = 0;
const listeners = new Set<() => void>();
function changed(): void {
  version += 1;
  for (const listener of listeners) listener();
}
export function subscribePathFile(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}
export const pathFileVersion = () => version;

const isNotFound = (error: unknown) => (error as { name?: string } | null)?.name === 'NotFoundError';

async function localFolder(project: FileSystemDirectoryHandle, create: boolean): Promise<Folder | null> {
  let folder = project as Folder;
  for (const name of PATH_FILE_FOLDERS) {
    try {
      folder = await folder.getDirectoryHandle(name, { create }) as Folder;
    } catch (error) {
      if (isNotFound(error)) return null;
      throw error;
    }
  }
  return folder;
}

/** The recorded path when it still fits the folder's name; null when there is none or it no longer fits. */
export async function readPathFile(project: FileSystemDirectoryHandle): Promise<string | null> {
  try {
    const folder = await localFolder(project, false);
    if (!folder) return null;
    const text = await (await folder.getFileHandle(PATH_FILE_NAME)).getFile().then(file => file.text());
    const line = text.replace(/^\uFEFF/, '').split(/\r?\n/).find(entry => entry.trim()) ?? '';
    const check = checkEnteredPath(line, project.name);
    if (!check.ok) {
      log.info('The path recorded in the project folder does not fit it any more; ignored', { reason: check.reason });
      return null;
    }
    return check.path;
  } catch (error) {
    if (!isNotFound(error)) log.warn('Could not read the path recorded in the project folder', error);
    return null;
  }
}

/** Records the path in the folder. A folder without write access is survived and named in the log. */
export async function writePathFile(project: FileSystemDirectoryHandle, path: string): Promise<boolean> {
  try {
    const folder = await localFolder(project, true);
    if (!folder) return false;
    const writable = await (await folder.getFileHandle(PATH_FILE_NAME, { create: true })).createWritable();
    await writable.write(`${path}\n`);
    await writable.close();
    log.info('Recorded the project path in the project folder', { file: PATH_FILE_PATH });
    changed();
    return true;
  } catch (error) {
    log.warn(`Could not record the project path in ${PATH_FILE_PATH}; it stays in this browser only`, error);
    return false;
  }
}

/** Removes the recorded path ("Remove"); a missing file counts as removed. */
export async function removePathFile(project: FileSystemDirectoryHandle): Promise<boolean> {
  try {
    const folder = await localFolder(project, false);
    if (folder) await folder.removeEntry(PATH_FILE_NAME);
    changed();
    return true;
  } catch (error) {
    if (isNotFound(error)) {
      changed();
      return true;
    }
    log.warn(`Could not remove ${PATH_FILE_PATH} from the project folder`, error);
    return false;
  }
}
