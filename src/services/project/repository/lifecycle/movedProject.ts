import { Logger } from '../../../logger';
import type { RepositorySession } from '../RepositorySession';
import { inspectRegisteredLocation } from '../backends/registeredLocation';
import { moveRepositoryLocationIdentity, readRegisteredRepositoryLocation } from '../backends/repositoryLocationIdentity';
import { backendForLocation } from './repositoryLocations';
import { t } from '../../../../i18n';

const log = Logger.create('MovedProject');

/** Shown wherever a project opened read-only because it was last edited in another folder. */
export const MOVED_PROJECT_ACTION = t('Continue here');
export const MOVED_PROJECT_DETAIL = t('This project was last edited in another folder, so it opened read-only. If you moved it, choose Continue here. If its old folder is on a drive that is not connected, connect the drive and open it there instead.');

export const isOpenedElsewhere = (session: Pick<RepositorySession, 'opening'> | null | undefined): boolean =>
  session?.opening.writable === false && session.opening.ownershipReason === 'needs-copy-restore';

/**
 * Makes the open folder the project's place after the person said it was moved, and only if the old place
 * no longer holds the project. Check and registration happen under the project's writer lock, so no tab can
 * write at the old place meanwhile; if that folder comes back later, it opens read-only.
 * Returns null on success, otherwise what to tell the person.
 */
export async function claimMovedProject(session: RepositorySession): Promise<string | null> {
  const { repositoryId } = session.descriptor;
  const backend = await backendForLocation(session.location);
  // Another tab already continued here: reopening is enough, the tabs then work together.
  if (await readRegisteredRepositoryLocation(repositoryId) === backend.locationId) return null;
  const owner = await backend.acquireOwner(repositoryId);
  if (!owner) return t('Another tab is editing this project in the folder it was last edited in. Continue there, or use Save As to turn this folder into its own project.');
  try {
    const registered = await readRegisteredRepositoryLocation(repositoryId);
    if (!registered || registered === backend.locationId) return null;
    const { state, folder } = await inspectRegisteredLocation(registered, repositoryId);
    log.info('Checked the place a project was last edited in', { state });
    if (state === 'present') return folder
      ? t('This is a copy: the project is still in “{folder}”. Open it there, or use Save As to turn this copy into its own project.', { folder })
      : t('This is a copy: the project is still in its old folder. Open it there, or use Save As to turn this copy into its own project.');
    if (state === 'no-access') return folder
      ? t('Allow access to “{folder}”, so the editor can check that the project is no longer there. Then try again.', { folder })
      : t('Allow access to its old folder, so the editor can check that the project is no longer there. Then try again.');
    if (state === 'unknown') return folder
      ? t('The editor cannot check whether the project is still in “{folder}”. Use Save As to continue with a copy.', { folder })
      : t('The editor cannot check whether the project is still in its old folder. Use Save As to continue with a copy.');
    owner.assertOwned();
    return await moveRepositoryLocationIdentity(repositoryId, registered, backend.locationId)
      ? null : t('The project was opened somewhere else meanwhile. Try again.');
  } finally { await owner.release(); }
}
