import { Logger } from '../../../logger';
import type { RevisionMetadata, RepositoryRecord } from '../contracts';
import { SHARED_CAPABILITY } from '../contracts';
import { readPreviousVersionPin, resolvePreviousVersion, writeKeepVersionRequest, writePreviousVersionPin, type PreviousVersionPin } from '../persistence/previousVersionPin';
import { getOpenRepositorySessions, type OpenPreviousVersion, type RepositorySession } from '../RepositorySession';
import { getEditorRepositorySession } from '../transaction/editorMutationRuntime';
import { getActiveRepositorySession } from './editorRepositoryLifecycle';

const log = Logger.create('PreviousVersion');

/** What pressing "Open previous version" did; `reloading` means the page reloads into the older version. */
export type PreviousVersionResult = 'reloading' | 'no-older-version' | 'no-project';

const reload = (): void => window.location.reload();

/**
 * The project in this tab. A saved state that crashes does so while the editor activates it, before
 * the lifecycle counts the session as active, so the session being opened counts too.
 */
function currentProjectSession(): RepositorySession | null {
  return getActiveRepositorySession() ?? getEditorRepositorySession() ?? getOpenRepositorySessions().at(-1) ?? null;
}

/** Counts the use without names or ids, to see whether people need it. */
function reportUse(steps: number, shared: boolean, kept = false): void {
  if (!import.meta.env.PROD) return;
  void import('../../../diagnostics/diagnosticReporter')
    .then(({ reportRuntimeError }) =>
      reportRuntimeError({
        stage: 'project_previous_version',
        component: 'PreviousVersion',
        message: kept ? 'An earlier version of a shared project was kept' : 'An earlier project version was opened',
        extra: { steps, shared, kept },
      }),
    )
    .catch(() => {});
}

async function newestPin(session: RepositorySession): Promise<PreviousVersionPin | null> {
  const pinned = readPreviousVersionPin(session.descriptor.repositoryId);
  if (pinned) return pinned;
  // The state that crashed may have been written a moment ago and still wait in the queue.
  await session.coordinator.flush().catch(error => log.warn('Could not finish saving before opening an earlier version', error));
  const latest = session.coordinator.getProjection().revisionId;
  if (!latest) return null;
  const metadata = await session.client.request<RevisionMetadata | null>({ type: 'revision', revisionId: latest });
  return metadata ? { latest, latestReference: metadata.reference, steps: 0 } : null;
}

/** Whether a project is open whose earlier version the error screen can offer. */
export async function canOpenPreviousProjectVersion(
  session: RepositorySession | null = currentProjectSession(),
): Promise<boolean> {
  return !!session && (session.opening.writable || !!session.previousVersion);
}

/**
 * Opens the project one revision earlier than the version open now; pressing again goes one further.
 * Nothing newer is deleted: the newest revision stays in the history and "Back to latest" returns to it.
 */
export async function openPreviousProjectVersion(
  session: RepositorySession | null = currentProjectSession(),
  afterwards: () => void = reload,
): Promise<PreviousVersionResult> {
  if (!session) return 'no-project';
  const base = await newestPin(session);
  if (!base) return 'no-older-version';
  const next = { ...base, steps: base.steps + 1 };
  const read = (reference: RevisionMetadata['reference']) =>
    session.client.request<RepositoryRecord>({ type: 'record', reference });
  if (!(await resolvePreviousVersion(next, read))) {
    log.info('No earlier project version to open', { steps: next.steps });
    return 'no-older-version';
  }
  writePreviousVersionPin(session.descriptor.repositoryId, next);
  log.warn('Opening an earlier project version', { steps: next.steps });
  reportUse(next.steps, session.descriptor.requiredReaderCapabilities.includes(SHARED_CAPABILITY));
  afterwards();
  return 'reloading';
}

/** Leaves the older version: the project opens again at the newest revision it had when the steps began. */
export function returnToLatestProjectVersion(
  session: RepositorySession | null = currentProjectSession(),
  afterwards: () => void = reload,
): void {
  if (!session) return;
  const pin = readPreviousVersionPin(session.descriptor.repositoryId);
  if (!pin) return;
  writePreviousVersionPin(session.descriptor.repositoryId, { ...pin, steps: 0 });
  afterwards();
}

/**
 * The older version open now, or null. A local project that was edited meanwhile has a new newest
 * version: the mark is dropped then, so nobody stays in an old version without seeing it.
 */
export function readOpenPreviousVersion(
  session: RepositorySession | null = currentProjectSession(),
): OpenPreviousVersion | null {
  const open = session?.previousVersion;
  if (!session || !open) return null;
  if (!open.readOnly && session.coordinator.getProjection().revisionId !== open.revisionId) {
    session.previousVersion = null;
    writePreviousVersionPin(session.descriptor.repositoryId, null);
    return null;
  }
  return open;
}

/**
 * Makes the older version of a shared project, open read-only on this device, the newest one for
 * everyone. The project opens again at its newest version; once the room has caught up the way back is
 * sent as one ordinary shared edit (keepPendingProjectVersion), which Undo takes back.
 */
export function keepPreviousProjectVersion(
  session: RepositorySession | null = currentProjectSession(),
  afterwards: () => void = reload,
): boolean {
  const open = session?.previousVersion;
  if (!session || !open?.readOnly) return false;
  writeKeepVersionRequest(session.descriptor.repositoryId, { revisionId: open.revisionId, steps: open.steps });
  writePreviousVersionPin(session.descriptor.repositoryId, null);
  log.warn('Keeping an earlier version of a shared project', { steps: open.steps });
  reportUse(open.steps, true, true);
  afterwards();
  return true;
}
