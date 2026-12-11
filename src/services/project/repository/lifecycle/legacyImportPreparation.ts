import { hasDescriptor } from '../persistence/descriptorFile';
import type { RepositoryBackend, RepositoryDescriptor, RepositoryOwner } from '../contracts';
import { RepositoryError } from '../contracts';
import type { RepositoryLocation, RepositoryOpenProgress } from '../storageWorkerProtocol';
import { fileDigest, readFileChunks, readJson, writeJson } from '../archive/streamIO';
import { recoverRepository } from '../persistence/recovery';
import { restoreRepositoryArchive } from '../archive/archiveTransport';
import { prepareArchive } from '../archive/selectiveArchive';
import { openLegacySource, RepositoryArchiveSourceError, type ReadOnlyProjectSource } from '../import/legacySource';
import { importLegacyRepository } from '../import/legacyImport';
import { newRepositoryDescriptor } from './RepositoryLifecycle';
import { PROJECT_FOLDER_MEDIA_SOURCE_ROOT_ID, type ProjectMediaSourceRoot } from '../../types/project.types';
import { Logger } from '../../../logger';
import { msg } from '../../../../i18n';

const log = Logger.create('ProjectArchiveImport');

const IMPORTS = '.masterselects/imports/';

export async function findLegacyPackage(source: Pick<RepositoryBackend, 'list'>): Promise<string | null> {
  let packagePath: string | null = null; let cursor: string | undefined;
  do {
    const page = await source.list('', cursor, 1024);
    for (const path of page.paths) if (!path.includes('/') && path.toLowerCase().endsWith('.msproj')) {
      if (packagePath) throw new RepositoryError('conflict', 'Multiple legacy packages exist; select a single source package');
      packagePath = path;
    }
    cursor = page.nextCursor ?? undefined;
  } while (cursor);
  return packagePath;
}

/** Old-format folders have a package or project JSON but no repository descriptor. */
export async function isLegacyProjectBackend(backend: RepositoryBackend): Promise<boolean> {
  if (await hasDescriptor(backend)) return false;
  return Boolean(await backend.stat('project.json') || await findLegacyPackage(backend));
}

export type ImportBindings = Array<{ importId: string; sourceId: string; complete: boolean }>;
export async function importBindings(target: RepositoryBackend): Promise<ImportBindings> {
  const ids = new Set<string>(); let cursor: string | undefined;
  do {
    const page = await target.list(IMPORTS, cursor, 1024);
    for (const path of page.paths) { const id = path.slice(IMPORTS.length).split('/')[0]; if (id) ids.add(id); }
    cursor = page.nextCursor ?? undefined;
  } while (cursor);
  const bindings = [];
  for (const importId of ids) {
    if (!await target.stat(`${IMPORTS}${importId}/target.json`)) continue;
    const binding = await readJson<{ sourceId: string }>(target, `${IMPORTS}${importId}/target.json`, 65536);
    bindings.push({ importId, sourceId: binding.sourceId, complete: Boolean(await target.stat(`${IMPORTS}${importId}/complete.json`)) });
  }
  return bindings;
}

/** Unfinished imports only matter while no import of the folder has finished; a restarted one supersedes them. */
const unfinished = (bindings: Awaited<ReturnType<typeof importBindings>>) => bindings.length > 0 && !bindings.some(binding => binding.complete);

/** A converted folder whose import stopped midway must be resumed from the original, not opened empty. */
export async function assertLegacyImportComplete(target: RepositoryBackend, bindings?: ImportBindings): Promise<void> {
  if (unfinished(bindings ?? await importBindings(target))) {
    throw new RepositoryError('conflict', msg('Project conversion did not finish. Open the original project again and choose this folder to resume.'));
  }
}

/** An in-place conversion that stopped midway: the old project files sit next to an unfinished repository. */
export async function hasResumableInPlaceImport(backend: RepositoryBackend, bindings?: ImportBindings): Promise<boolean> {
  if (!unfinished(bindings ?? await importBindings(backend))) return false;
  return Boolean(await backend.stat('project.json') || await findLegacyPackage(backend));
}

type ImportChoice = { importId: string; descriptor: RepositoryDescriptor; target: RepositoryBackend; complete: boolean };
async function chooseImport(source: ReadOnlyProjectSource, target: RepositoryBackend, inPlace: boolean): Promise<ImportChoice> {
  if (!await target.stat('project.msrepo.json')) {
    // Leftovers of an interrupted conversion (before its repository existed) do not block a fresh one.
    const existing = (await target.list('', undefined, 1024)).paths;
    if (!inPlace && existing.some(path => !path.startsWith(IMPORTS))) throw new RepositoryError('conflict', msg('Choose an empty folder for the converted project'));
    return { importId: crypto.randomUUID(), descriptor: newRepositoryDescriptor(), target, complete: false };
  }
  const descriptor = await readJson<RepositoryDescriptor>(target, 'project.msrepo.json', 65536);
  const bindings = await importBindings(target);
  if (inPlace) {
    // The folder can only hold its own conversion, even when another browser registered the source.
    if (!unfinished(bindings)) throw new RepositoryError('conflict', msg('This folder already contains a converted project'));
    return restartInPlaceImport(target, descriptor, bindings[0].importId);
  }
  const resumable = bindings.find(binding => binding.sourceId === source.sourceId);
  if (!resumable) throw new RepositoryError('conflict', msg('This folder already contains a different project; choose an empty folder'));
  return { importId: resumable.importId, descriptor, target, complete: resumable.complete };
}

/**
 * The old files may have changed since the interrupted attempt (e.g. edited in an older build), so an
 * unfinished in-place import starts over under a new identity instead of failing on its stale binding.
 * An attempt that already published its commit only lacks the completion marker and opens as it is.
 */
async function restartInPlaceImport(target: RepositoryBackend, descriptor: RepositoryDescriptor, previousImportId: string): Promise<ImportChoice> {
  const recovered = await recoverRepository(target, descriptor);
  if (!recovered.head) return { importId: crypto.randomUUID(), descriptor, target, complete: false };
  const binding = await readJson<Record<string, unknown>>(target, `${IMPORTS}${previousImportId}/target.json`, 65536);
  await writeJson(target, `${IMPORTS}${previousImportId}/complete.json`, { ...binding, commit: recovered.head });
  return { importId: previousImportId, descriptor, target, complete: true };
}

export interface LegacyImportRequest {
  source: ReadOnlyProjectSource;
  /** Old project folder, used as media source root when the repository goes to a separate folder. */
  sourceHandle: FileSystemDirectoryHandle | null;
  /** Repository destination; the source location itself converts in place. */
  target: RepositoryLocation;
  inPlace: boolean;
  workspaceId: string;
  backendFor(location: RepositoryLocation): Promise<RepositoryBackend>;
  /** Removes a browser-storage staging folder once the archive restore no longer needs it. */
  removeStaging?(path: string): Promise<void>;
  /** Cancels the conversion; a cancelled archive restore removes its staging. */
  signal?: AbortSignal;
  onProgress?(progress: RepositoryOpenProgress): void;
}

const assertNotCancelled = (signal?: AbortSignal) => { if (signal?.aborted) throw new RepositoryError('cancelled', 'Project import cancelled'); };

/**
 * Restores a repository archive into browser-storage staging, then copies it into the target. The staging
 * copy is removed once the target holds the project, and after a failure unless a separate-folder import can
 * resume from it (an in-place import starts over under a new id, so its staging would only leak storage).
 */
async function restoreArchiveIntoTarget(request: LegacyImportRequest, packagePath: string, packageIdentity: { hash: string; length: number } | null,
  importId: string, descriptor: RepositoryDescriptor, target: RepositoryBackend, owner: RepositoryOwner): Promise<RepositoryDescriptor> {
  const { source, signal } = request;
  // A repository already in the target came from an earlier restore that stopped before its commit; its
  // published segments cannot be replaced, so the archive must go into a new project instead.
  if (await target.stat('project.msrepo.json')) throw new RepositoryError('conflict', msg('An earlier import of this archive into this folder did not finish. Import the .msproj archive again into a new project.'));
  // Recorded before the copy: an interrupted restore is then never opened as a half-built project, and a
  // finished one (complete.json below) opens as an ordinary repository every later time.
  const binding = { kind: 'repository-archive', sourceId: source.sourceId, sourceLocationId: source.locationId, targetLocationId: target.locationId,
    package: packagePath, packageIdentity, repositoryId: descriptor.repositoryId };
  await writeJson(target, `${IMPORTS}${importId}/target.json`, binding, signal);
  const stagingPath = 'repository-archive-staging/' + importId;
  const restored = await request.backendFor({ kind: 'opfs', path: stagingPath });
  const stagingOwner = await restored.acquireOwner('archive-stage-' + importId);
  if (!stagingOwner) throw new RepositoryError('ownership', 'Archive restore staging is owned by another session');
  let keepStaging = false;
  try {
    log.info('Restoring repository archive', { importId });
    const manifest = await restoreRepositoryArchive(readFileChunks(source, packagePath, signal), restored, stagingOwner, signal);
    log.info('Repository archive restored; copying it into the project', { importId });
    const current = await fileDigest(source, packagePath, signal);
    if (current.hash !== packageIdentity?.hash || current.length !== packageIdentity?.length) throw new RepositoryError('conflict', 'Archive source changed during restore');
    const duplicated = await prepareArchive(restored, manifest.repository, manifest.targetCommit, target, owner,
      { history: { kind: 'all' }, journals: 'all', workspace: manifest.workspace, media: 'linked', targetRepositoryId: descriptor.repositoryId,
        projectName: manifest.projectName, signal });
    const head = (await recoverRepository(target, duplicated.repository, signal)).head;
    if (!head) throw new RepositoryError('corrupt', 'Restored archive has no confirmed project revision');
    await writeJson(target, `${IMPORTS}${importId}/complete.json`, { ...binding, commit: head }, signal);
    log.info('Repository archive restored as a project', { importId });
    return duplicated.repository;
  } catch (error) {
    const isCancel = Boolean(signal?.aborted) || error instanceof RepositoryError && error.code === 'cancelled';
    keepStaging = !request.inPlace && !isCancel;
    if (!isCancel) throw error;
    log.info('Repository archive restore cancelled', { importId });
    // Callers see one cancellation type, also when a backend rejected with the signal's AbortError.
    throw error instanceof RepositoryError ? error : new RepositoryError('cancelled', 'Project import cancelled');
  } finally {
    await stagingOwner.release();
    if (!keepStaging) await request.removeStaging?.(stagingPath).catch(error => log.warn('Archive restore staging could not be removed', { importId, error }));
  }
}

/**
 * Converts an old project into a repository. In place, only `project.msrepo.json` and `.masterselects/`
 * are added; every old file stays byte-identical and media resolve through the project folder itself.
 */
export async function prepareLegacyImport(request: LegacyImportRequest): Promise<{ descriptor: RepositoryDescriptor; location: RepositoryLocation }> {
  const { source, workspaceId, backendFor, inPlace, target: location, signal } = request;
  assertNotCancelled(signal);
  const packagePath = await findLegacyPackage(source);
  const chosen = await chooseImport(source, await backendFor(location), inPlace);
  const { importId, target } = chosen; let { descriptor } = chosen;
  // A finished conversion opens as it is now; edits made since then are not an import conflict.
  if (chosen.complete) return { descriptor, location };
  const owner = await target.acquireOwner(descriptor.repositoryId);
  if (!owner) throw new RepositoryError('ownership', inPlace ? msg('The project folder is read-only or open in another tab') : 'Import target is owned by another session');
  try {
    const packageIdentity = packagePath ? await fileDigest(source, packagePath, signal) : null;
    let mediaSourceRoot: ProjectMediaSourceRoot | undefined;
    if (inPlace) {
      const name = request.sourceHandle?.name ?? (location.kind === 'fsa' ? null : location.path.split(/[\\/]/).filter(Boolean).at(-1));
      mediaSourceRoot = { id: PROJECT_FOLDER_MEDIA_SOURCE_ROOT_ID, name: name || 'Project folder' };
    }
    else if (request.sourceHandle) {
      mediaSourceRoot = { id: `source-root:legacy-${importId}`, name: request.sourceHandle.name };
      // Loaded lazily: the source-root registry depends on the project file service.
      const { storeProjectMediaSourceRootHandle } = await import('../../mediaSourceRoots');
      await storeProjectMediaSourceRootHandle(mediaSourceRoot.id, request.sourceHandle);
    }
    try {
      const bundle = await openLegacySource(source, packagePath ? { kind: 'package', path: packagePath } : { kind: 'directory' }, { staging: target, importId, inPlace, signal });
      request.onProgress?.({ phase: 'importing' });
      await importLegacyRepository(bundle, descriptor, target, owner, { importId, workspaceId, mediaSourceRoot, signal,
        onProgress: processedRecords => request.onProgress?.({ phase: 'importing', processedRecords }) });
    } catch (error) {
      if (!(error instanceof RepositoryArchiveSourceError) || !packagePath) throw error;
      descriptor = await restoreArchiveIntoTarget(request, packagePath, packageIdentity, importId, descriptor, target, owner);
    }
  } finally { await owner.release(); }
  return { descriptor, location };
}
