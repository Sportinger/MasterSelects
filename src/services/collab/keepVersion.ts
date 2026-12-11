import { useCollabStore } from '../../stores/collabStore';
import { Logger } from '../logger';
import type { EntityDTO, EntityKey } from '../project/repository/contracts';
import { readKeepVersionRequest, writeKeepVersionRequest } from '../project/repository/persistence/previousVersionPin';
import type { RepositorySession } from '../project/repository/RepositorySession';
import { t } from '../../i18n';

const log = Logger.create('KeepVersion');

/** The part of the shared project that can be set back to an older version. */
export interface VersionRestorer {
  restoreVersion(target: ReadonlyMap<EntityKey, EntityDTO>, label: string): number;
}

function say(text: string, detail: string): void {
  useCollabStore.setState(state => ({ messages: [...state.messages, { id: crypto.randomUUID(), text, detail }] }));
}

/**
 * Carries out "Keep this version" (previousVersion.keepPreviousProjectVersion) once the room has caught up,
 * so the way back is measured from the newest state everyone has. The request is cleared first: a failure
 * is said once and never repeats on every reload.
 */
export async function keepPendingProjectVersion(session: RepositorySession, project: VersionRestorer): Promise<'kept' | 'unchanged' | 'failed' | 'none'> {
  const { repositoryId } = session.descriptor;
  const request = readKeepVersionRequest(repositoryId);
  if (!request) return 'none';
  writeKeepVersionRequest(repositoryId, null);
  try {
    const target = await session.coordinator.readRevisionEntities(request.revisionId);
    const steps = request.steps === 1 ? '1 step' : `${request.steps} steps`;
    const changed = project.restoreVersion(target, `Keep older version (${steps} back)`);
    if (!changed) {
      say(t('This version is already the newest'), t('Nothing differed from the version everyone has now.'));
      return 'unchanged';
    }
    log.info('Kept an older version for everyone', { steps: request.steps, entities: changed });
    say(t('The older version is now the newest for everyone'), t('It was sent as one edit. Undo takes it back.'));
    return 'kept';
  } catch (error) {
    log.error('Could not keep the older version', error);
    const reason = error instanceof Error && error.message ? `${error.message} ` : '';
    say(t('The older version could not be kept'), t('{reason}The project stays at its newest version.', { reason }));
    return 'failed';
  }
}
