import type { CommitReference, RepositoryBackend, RepositoryDescriptor, RepositoryOwner } from '../contracts';
import { RepositoryError } from '../contracts';
import { recoverRepository } from '../persistence/recovery';
import { prepareArchive, readArchiveManifest, writeArchiveManifest } from './selectiveArchive';
import { extractZip, type ArchiveSink } from './streamZip';
import { writeZip64, type SizedArchiveEntry, type ZipSink } from './zip64Writer';
import { readFileChunks, safePath } from './streamIO';
import { StreamHash } from '../segments/streamHash';
import { fileDigest } from './streamIO';
import type { ArchiveOptions, RepositoryArchiveManifest } from './archiveManifest';

/**
 * The only paths an archive (.msproj, Gather ZIP) carries. Anything else in the project folder, such as the
 * device-local folder of recorded paths, stays out.
 */
export const isArchivedRepositoryPath = (path: string) => path === 'project.msrepo.json' || path === 'archive-manifest.json'
  || /^\.masterselects\/(segments|artifacts|commits|views)\//.test(path);
const exportedPath = isArchivedRepositoryPath;

/**
 * Writes the archive as a streamed ZIP (ZIP64 where needed). The manifest comes first, so a reader finds
 * it at offset 0 however large the archive is. With `options.streamOriginals`, large originals go from
 * their source straight into the archive after the staged repository files.
 */
export async function exportRepositoryArchive(source: RepositoryBackend, descriptor: RepositoryDescriptor, pin: CommitReference,
  staging: RepositoryBackend, owner: RepositoryOwner, options: ArchiveOptions, sink: ArchiveSink | ZipSink): Promise<RepositoryArchiveManifest> {
  const manifest = await prepareArchive(source, descriptor, pin, staging, owner, options);
  await writeArchiveManifest(staging, manifest, options.signal);
  const zipSink: ZipSink = typeof sink === 'function' ? { write: sink } : sink;
  const staged = new Set<string>();
  const stagedEntry = async (path: string): Promise<SizedArchiveEntry> => {
    const stat = await staging.stat(path);
    if (!stat) throw new RepositoryError('io', `Missing transport file: ${path}`);
    staged.add(path);
    return { path, length: stat.length, open: () => readFileChunks(staging, path, options.signal) };
  };
  async function* entries(): AsyncGenerator<SizedArchiveEntry> {
    yield await stagedEntry('archive-manifest.json');
    yield await stagedEntry('project.msrepo.json');
    let cursor: string | undefined;
    do {
      const page = await staging.list('', cursor, 128, options.signal);
      for (const path of page.paths) if (exportedPath(path) && !staged.has(path)) yield await stagedEntry(path);
      cursor = page.nextCursor ?? undefined;
    } while (cursor);
    if (options.streamOriginals) yield* options.streamOriginals.entries(staged);
  }
  await writeZip64(entries(), zipSink, options.signal); return manifest;
}

/** ZIP restore consumes only authoritative archive paths and verifies the complete dependency closure. */
export async function restoreRepositoryArchive(chunks: AsyncIterable<Uint8Array>, staging: RepositoryBackend,
  owner: RepositoryOwner, signal?: AbortSignal): Promise<RepositoryArchiveManifest> {
  await owner.assertOwned();
  await extractZip(chunks, async (entry, reportProgress) => {
    const path = safePath(entry.path);
    if (!exportedPath(path)) throw new RepositoryError('corrupt', `Unexpected repository archive entry: ${path}`);
    const previous = await staging.stat(path);
    if (previous) {
      const hash = new StreamHash(); let length = 0;
      for await (const chunk of entry.chunks) { hash.update(chunk); length += chunk.length; }
      // A large staged file is digested after its archive bytes were read: report each chunk to the watchdog.
      const existing = await fileDigest(staging, path, signal, reportProgress);
      if (existing.hash !== hash.digest() || existing.length !== length) throw new RepositoryError('conflict', 'Resumed archive restore belongs to different source bytes');
    } else await staging.writeNew(path, entry.chunks, signal);
  }, signal);
  const manifest = await readArchiveManifest(staging, signal);
  const recovery = await recoverRepository(staging, manifest.repository, signal);
  if (recovery.head?.hash !== manifest.targetCommit.hash || recovery.head.commitId !== manifest.targetCommit.commitId)
    throw new RepositoryError('corrupt', 'Archive did not restore its declared commit');
  return manifest;
}

export async function duplicateRepository(source: RepositoryBackend, descriptor: RepositoryDescriptor, pin: CommitReference,
  target: RepositoryBackend, owner: RepositoryOwner, options: Omit<ArchiveOptions, 'targetRepositoryId'>): Promise<RepositoryArchiveManifest> {
  return prepareArchive(source, descriptor, pin, target, owner, { ...options, targetRepositoryId: crypto.randomUUID() });
}
