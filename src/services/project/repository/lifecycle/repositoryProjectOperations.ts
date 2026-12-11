import type { RepositoryLocation } from '../storageWorkerProtocol';
import { RepositoryError, isRepositoryFilesMissingError } from '../contracts';
import type { RepositorySession } from '../RepositorySession';
import { Logger } from '../../../logger';
import { encodeProjectDomains, PROJECT_ENTITY_KEY } from '../domains/projectDomains';
import { createRepositoryProject, type NewProjectComposition } from './defaultProject';
import { prepareNewRepository, prepareRepositoryOpen, backendForLocation, opfsLocationExists, type RepositoryOpenOptions } from './repositoryLocations';
import { openEditorRepository, getActiveRepositorySession, repositoryWorkspaceId, flushEditorRepository, readEditorRepositoryProject } from './editorRepositoryLifecycle';
import { splitProjectWorkspace } from './workspaceProjection';
import { captureEditorProjectDomains } from '../transaction/editorRepositorySession';
import { flushEditorRepositoryViews, getEditorRepositoryWorkspace } from '../transaction/editorMutationRuntime';
import { SHARED_CAPABILITY, type EntityDTO, type JsonValue } from '../contracts';
import { recoverRepository } from '../persistence/recovery';
import { prepareArchive } from '../archive/selectiveArchive';
import { captureRuntimeArchiveSources } from '../archive/runtimeSources';
import { backupRepository } from '../archive/repositoryBackup';
import { acquireProjectRoot } from '../../core/projectRootAccess';
import { resolveBrowserStore } from '../../core/browserStorageRoot';
import { msg } from '../../../../i18n';

export async function openRepositoryProject(location: RepositoryLocation, options: RepositoryOpenOptions = {}) {
  const current = getActiveRepositorySession();
  if (current && current.location.kind === location.kind) {
    const same = location.kind === 'fsa' && current.location.kind === 'fsa' ? await location.handle.isSameEntry(current.location.handle)
      : location.kind !== 'fsa' && current.location.kind !== 'fsa' && location.path === current.location.path
        && (location.kind !== 'opfs' || current.location.kind !== 'opfs' || resolveBrowserStore(location.store) === resolveBrowserStore(current.location.store));
    if (same) return current;
  }
  return openEditorRepository(onProgress => prepareRepositoryOpen(location, repositoryWorkspaceId, onProgress, options), 'open', options.signal);
}
const log = Logger.create('RepositoryProjectOperations');

/** The open repository's folder or descriptor was deleted or moved on disk. Native locations are not probed. */
export async function isRepositoryLocationGone(session: RepositorySession): Promise<boolean> {
  const { location } = session;
  try {
    if (location.kind === 'opfs') return !await opfsLocationExists(location.path, location.store);
    if (location.kind === 'fsa') { await location.handle.getFileHandle('project.msrepo.json'); return false; }
    return false;
  } catch (error) { return isRepositoryFilesMissingError(error); }
}

/**
 * Save As of a project whose files vanished while it was open: the history cannot be read any more, so the
 * new repository starts from the editor's current state (its last edits included) and the old session ends
 * without the save that can only fail. Before, Save As tried to copy the vanished repository, failed, and
 * left the tab without any project while the work was still on screen.
 */
function rescueRepositoryAt(location: RepositoryLocation, name: string, previous: RepositorySession) {
  log.warn('The open project\'s files are gone; Save As keeps the current state without its history', { name });
  return openEditorRepository(async () => {
    const project = readEditorRepositoryProject();
    if (!project) throw new RepositoryError('corrupt', 'The open project has no state to save');
    const prepared = await prepareNewRepository(location, repositoryWorkspaceId);
    prepared.options.descriptor.lineageId = previous.descriptor.lineageId;
    const domains = captureEditorProjectDomains({ ...project, name: name.trim() || project.name });
    // The editor's own views (open composition, playhead, panels) as they are now, not as last saved.
    const views = getEditorRepositoryWorkspace();
    const editorViews = views && typeof views === 'object' && !Array.isArray(views) ? views as Record<string, JsonValue> : {};
    prepared.initialize = { entities: domains.entities, journals: domains.journals, workspace: {
      ...editorViews,
      ...Object.fromEntries(splitProjectWorkspace(domains.workspace).map(part => [part.key, part.value])),
    } };
    return prepared;
  }, 'create', undefined, { abandonPrevious: true });
}

/**
 * The views a copy of the open project takes along, each with its slot written. A view changed while the copy
 * is being prepared (a panel, a selection, the guided tour ending) is known to the session up to a second before
 * it is on disk; a first-time view then has no slot at all and the whole copy failed with "No confirmed workspace
 * slot". Anything that changes after this point stays out of the selection.
 */
async function confirmedWorkspaceViews(session: RepositorySession) {
  await flushEditorRepositoryViews();
  const receipt = session.coordinator.receipt();
  await session.coordinator.flush(receipt);
  // A read-only session keeps its view changes in this tab only: copy the views that exist on disk.
  const stored = session.opening.writable ? null : new Set(await session.client.request<string[]>({ type: 'view-keys' }));
  return Object.keys(receipt.views).filter(viewKey => !stored || stored.has(viewKey)).map(viewKey => ({ workspaceId: repositoryWorkspaceId, viewKey }));
}

export async function createRepositoryAt(location: RepositoryLocation, name: string, preserveCurrent = false, composition?: NewProjectComposition) {
  const previous = getActiveRepositorySession();
  if (preserveCurrent && previous && await isRepositoryLocationGone(previous)) return rescueRepositoryAt(location, name, previous);
  return openEditorRepository(async () => {
    const prepared = await prepareNewRepository(location, repositoryWorkspaceId);
    if (preserveCurrent && previous) {
      prepared.options.descriptor.lineageId = previous.descriptor.lineageId;
      prepared.prepareTarget = async () => {
        const workspace = await confirmedWorkspaceViews(previous);
        const source = await backendForLocation(previous.location); const target = await backendForLocation(location);
        const recovered = await recoverRepository(source, previous.descriptor);
        if (!recovered.head) throw new RepositoryError('corrupt', 'Current project has no confirmed state to duplicate');
        const owner = await target.acquireOwner(prepared.options.descriptor.repositoryId);
        if (!owner) throw new RepositoryError('ownership', 'Duplicate target is unavailable');
        try { await prepareArchive(source, previous.descriptor, recovered.head, target, owner, {
          targetRepositoryId: prepared.options.descriptor.repositoryId, history: { kind: 'all' }, journals: 'all',
          workspace, media: 'linked',
        }); } finally { await owner.release(); }
      };
      prepared.beforeActivation = async session => { await writeProjectName(session, name); };
    } else {
      const project = createRepositoryProject(name, composition); const encoded = encodeProjectDomains(project);
      prepared.initialize = { entities: encoded.entities, workspace: Object.fromEntries(splitProjectWorkspace(encoded.workspace).map(part => [part.key, part.value])), journals: encoded.journals };
    }
    return prepared;
  }, preserveCurrent && previous ? 'duplicate' : 'create');
}
/** The own copy of a project other people share; only editors that know shared projects open it. */
export async function createSharedRepository(location: RepositoryLocation, entities: ReadonlyMap<string, EntityDTO>, journal: (repositoryId: string) => { id: string; value: JsonValue }) {
  return openEditorRepository(async () => {
    const prepared = await prepareNewRepository(location, repositoryWorkspaceId), { descriptor } = prepared.options;
    descriptor.requiredReaderCapabilities = [SHARED_CAPABILITY];
    prepared.initialize = { entities, workspace: {}, journals: [journal(descriptor.repositoryId)] };
    return prepared;
  }, 'create');
}
export async function renameRepositoryProject(name: string): Promise<boolean> {
  return writeProjectName(getActiveRepositorySession(), name);
}
async function writeProjectName(session: RepositorySession | null, name: string): Promise<boolean> {
  const root = session?.coordinator.getProjection().entities.get(PROJECT_ENTITY_KEY);
  const trimmed = name.trim(); const value = root?.value;
  if (!session || !root || !trimmed || !value || typeof value !== 'object' || Array.isArray(value)) return false;
  // Only the root entity changes. Re-encoding the whole decoded project would reject repository-internal
  // adjuncts such as the $sourceIdentity proof of verified media, which broke Save As and Save permanently.
  const token = session.coordinator.begin(msg('Rename project'), 'user');
  try { session.coordinator.write(token, PROJECT_ENTITY_KEY, { ...root, value: { ...value, name: trimmed } });
    const committed = session.coordinator.commit(token); await session.coordinator.flush(committed.receipt); return true;
  } catch (error) { try { session.coordinator.cancel(token); } catch { /* Committed operations remain recoverable. */ } throw error; }
}
export async function createIndependentProjectBackup(): Promise<boolean> {
  const session = getActiveRepositorySession(); if (!session) return false;
  // Picker is reached only from an explicit user Backup action.
  const handle = await acquireProjectRoot('fsa'); if (!handle) return false;
  await flushEditorRepository();
  const views = await confirmedWorkspaceViews(session);
  const source = await backendForLocation(session.location); const target = await backendForLocation({ kind: 'fsa', handle });
  const recovered = await recoverRepository(source, session.descriptor);
  if (!recovered.head) throw new RepositoryError('corrupt', 'No confirmed project state for backup');
  const owner = await target.acquireOwner('backup-' + session.descriptor.repositoryId);
  if (!owner) throw new RepositoryError('ownership', 'Backup target unavailable');
  try { await backupRepository(source, session.descriptor, recovered.head, target, owner, {
    media: 'self-contained', resolveSources: captureRuntimeArchiveSources(session),
    views,
  }); return true; } finally { await owner.release(); }
}
export function repositoryHasUnsavedChanges(): boolean {
  const status = getActiveRepositorySession()?.coordinator.getStatus();
  return Boolean(status && (status.error || status.appliedSequence > status.confirmedSequence));
}
