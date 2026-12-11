import type { RepositoryBackend } from './contracts';

/**
 * Where a storage failure happened, without names or paths of the person: the backend operation, the kind of
 * file it touched, the storage request and phase it served, and the browser's own error name. Production reports
 * of InvalidStateError and NotFoundError said only "the state had changed" or "could not be found"; with this
 * the next one names whether a journal, commit, artifact or the descriptor was read or written, and when.
 * The context rides on the error as `diagnosticContext` (not enumerable), which the logger puts into its data.
 */
export interface StorageDiagnosticContext {
  /** Backend operation: read, stat, list, write, replace, remove, owner, locate. */
  operation?: string;
  /** Kind of target, see storageTarget. */
  target?: string;
  /** Storage worker request (open, publish, journal, ...). */
  request?: string;
  /** Storage worker phase when the request failed (startup, ready). */
  phase?: string;
  /** The browser's error name before it became a RepositoryError (InvalidStateError, NotFoundError, ...). */
  errorName?: string;
}

const FOLDERS: Record<string, string> = {
  commits: 'commit', segments: 'segment', views: 'view', artifacts: 'artifact', 'artifact-manifests': 'artifact-manifest',
  cache: 'cache', imports: 'import', transport: 'transport',
};

/** The kind of a repository path; never the path itself. */
export function storageTarget(path: string): string {
  if (path === 'project.msrepo.json' || path.startsWith('.masterselects/transport/descriptor/')) return 'descriptor';
  if (path === '' || path === '.masterselects/') return 'folder';
  const folder = /^\.masterselects\/([a-z-]+)\//.exec(path)?.[1];
  if (folder) return FOLDERS[folder] ?? 'repository-other';
  return 'project-file';
}

export function storageDiagnosticContext(error: unknown): StorageDiagnosticContext | undefined {
  if (typeof error !== 'object' || error === null) return undefined;
  const context = (error as { diagnosticContext?: unknown }).diagnosticContext;
  return context && typeof context === 'object' ? context as StorageDiagnosticContext : undefined;
}

/** Adds what is not known yet: the innermost operation (the one that failed) keeps its own description. */
export function annotateStorageError<T>(error: T, context: StorageDiagnosticContext): T {
  if (typeof error !== 'object' || error === null || !Object.isExtensible(error)) return error;
  const merged: StorageDiagnosticContext = { ...context, ...storageDiagnosticContext(error) };
  for (const key of Object.keys(merged) as Array<keyof StorageDiagnosticContext>) if (merged[key] === undefined) delete merged[key];
  try { Object.defineProperty(error, 'diagnosticContext', { value: merged, configurable: true, enumerable: false, writable: true }); }
  catch { /* A frozen error keeps what it has. */ }
  return error;
}

/** Same backend; every failure of its operations names the operation, the target kind and the browser's error name. */
export function withStorageDiagnostics(backend: RepositoryBackend): RepositoryBackend {
  const note = (operation: string, path: string | undefined) => (error: unknown): never => {
    const name = typeof error === 'object' && error !== null ? (error as { name?: unknown }).name : undefined;
    throw annotateStorageError(error, { operation, ...(path === undefined ? {} : { target: storageTarget(path) }),
      ...(typeof name === 'string' && name !== 'RepositoryError' ? { errorName: name } : {}) });
  };
  const wrapped: RepositoryBackend = {
    locationId: backend.locationId,
    capabilities: backend.capabilities,
    acquireOwner: (...args) => backend.acquireOwner(...args).catch(note('owner', undefined)),
    list: (prefix, ...rest) => backend.list(prefix, ...rest).catch(note('list', prefix)),
    read: (path, ...rest) => backend.read(path, ...rest).catch(note('read', path)),
    stat: path => backend.stat(path).catch(note('stat', path)),
    writeNew: (path, ...rest) => backend.writeNew(path, ...rest).catch(note('write', path)),
    replaceViewSlot: (path, ...rest) => backend.replaceViewSlot(path, ...rest).catch(note('replace', path)),
    removeUnpublished: path => backend.removeUnpublished(path).catch(note('remove', path)),
  };
  if (backend.readBlob) wrapped.readBlob = (path, signal) => backend.readBlob!(path, signal).catch(note('read', path));
  if (backend.prepareDirectories) wrapped.prepareDirectories = (...args) => backend.prepareDirectories!(...args);
  if (backend.publishCommit) wrapped.publishCommit = (path, ...rest) => backend.publishCommit!(path, ...rest).catch(note('write', path));
  return wrapped;
}
