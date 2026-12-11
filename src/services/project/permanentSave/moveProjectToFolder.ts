// Moves the open browser project into a folder as the same project: it keeps its repository id, so a
// shared project stays in its room with the same device and everything not sent yet. (Save As makes a
// new project instead.) Until the folder is open for editing and verified, the browser copy is untouched.

import { Logger } from '../../logger';
import { getBrowserStorageRoot, getBrowserStorageRootOf } from '../core/browserStorageRoot';
import { getRecentProjects, removeRecentProject } from '../recentProjects';
import { createFsaRepositoryBackend } from '../repository/backends/fsaBackend';
import { createOpfsRepositoryBackend } from '../repository/backends/opfsBackend';
import { moveRepositoryLocationIdentity } from '../repository/backends/repositoryLocationIdentity';
import { RepositoryError } from '../repository/contracts';
import type { RepositorySession } from '../repository/RepositorySession';
import {
  flushEditorRepository,
  getActiveRepositorySession,
  isScratchRepository,
} from '../repository/lifecycle/editorRepositoryLifecycle';
import { reopenActiveProject } from '../repository/lifecycle/editorWriterHandover';
import { verifyProjectSwitch } from './projectSwitchVerification';
import { copyDirectoryVerified, freeFolderName } from './verifiedDirectoryCopy';
import { t } from '../../../i18n';

const log = Logger.create('MoveProject');

/** The open project is a saved one in this browser's storage. */
export const isInBrowserStorage = (session: RepositorySession | null): boolean =>
  session?.location.kind === 'opfs' && !session.location.path.includes('/') && !isScratchRepository();

/** `open` opens the copied folder as the editor's project. Resolves with the folder name. */
export async function moveActiveProjectToFolder(
  parent: FileSystemDirectoryHandle,
  open: (folder: FileSystemDirectoryHandle) => Promise<void>,
  onFile?: (files: number) => void,
): Promise<string> {
  const session = getActiveRepositorySession();
  if (!session || session.location.kind !== 'opfs' || !isInBrowserStorage(session))
    throw new RepositoryError('conflict', t('This project is not stored in this browser.'));
  if (session.follower || session.writerSeat?.followers)
    throw new RepositoryError('conflict', t('This project is open in another tab. Close the other tabs, then move it.'));
  if (!session.opening.writable)
    throw new RepositoryError('ownership', t('This tab can only read the project. Take over editing first.'));
  const { path, store } = session.location,
    { repositoryId } = session.descriptor;
  await flushEditorRepository();
  const source = await createOpfsRepositoryBackend(path, store),
    root = await (store ? getBrowserStorageRootOf(store) : getBrowserStorageRoot());
  const name = await freeFolderName(parent, path);
  let target: FileSystemDirectoryHandle | null = null,
    movedTo: string | null = null;
  try {
    // Read-only while the files are copied: the project stays on screen and nothing can change under the copy.
    if (await reopenActiveProject(true))
      throw new RepositoryError('ownership', t('The project could not be paused for the move.'));
    const paused = getActiveRepositorySession()!,
      { revisionId } = paused.coordinator.getProjection();
    const owner = await source.acquireOwner(repositoryId);
    if (!owner)
      throw new RepositoryError(
        'ownership',
        t('Another tab started editing this project. Close the other tabs, then move it.'),
      );
    try {
      target = await parent.getDirectoryHandle(name, { create: true });
      let files = 0;
      const copied = await copyDirectoryVerified(await root.getDirectoryHandle(path), target, () => onFile?.(++files));
      const { locationId } = await createFsaRepositoryBackend(target);
      owner.assertOwned();
      if (!(await moveRepositoryLocationIdentity(repositoryId, source.locationId, locationId)))
        throw new RepositoryError('ownership', t('The folder could not take over the project.'));
      movedTo = locationId;
      log.info('Project copied into a folder and verified', copied);
    } finally {
      await owner.release();
    }
    await open(target);
    await verifyProjectSwitch(paused, revisionId, location => location.kind === 'fsa');
  } catch (error) {
    await returnToBrowserCopy(
      path,
      () =>
        movedTo ? moveRepositoryLocationIdentity(repositoryId, movedTo, source.locationId) : Promise.resolve(true),
      async () => {
        if (target) await parent.removeEntry(name, { recursive: true });
      },
    );
    throw error;
  }
  // From here the folder is the project. A browser copy that cannot be removed only opens read-only.
  try {
    await root.removeEntry(path, { recursive: true });
    const recent = getRecentProjects().find(
      item => item.backend === 'opfs' && item.path === path && source.locationId.startsWith(`${item.store ?? 'opfs'}:`),
    );
    if (recent) await removeRecentProject(recent.id);
  } catch (error) {
    log.warn('The project moved; its old browser copy could not be removed', error);
  }
  return name;
}

async function returnToBrowserCopy(
  path: string,
  takeBack: () => Promise<boolean>,
  discard: () => Promise<void>,
): Promise<void> {
  const current = getActiveRepositorySession();
  // The folder is already open and may hold new edits: it stays, and so does the old copy.
  if (current?.location.kind === 'fsa') return;
  if (!(await takeBack())) {
    log.error('The project could not return to its browser copy; it continues in the folder', { path });
    return;
  }
  if (current?.location.kind === 'opfs' && !current.opening.writable)
    await reopenActiveProject().catch(error =>
      log.error('The project stays read-only after a failed move; reload the page', error),
    );
  await discard().catch(error => log.warn('The incomplete folder could not be removed', error));
}
