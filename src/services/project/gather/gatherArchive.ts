// "Gather project files → Export as ZIP": the project with every original it uses, in one streamed
// .msproj file (a ZIP that opens as a project). Originals go straight from where they are into the
// file; nothing is copied into browser storage first. Missing originals are listed, not fatal.

import type { RepositorySession } from '../repository/RepositorySession';
import type { EntityDTO, RepositoryRecord } from '../repository/contracts';
import type { ArchiveSource, RepositoryArchiveManifest } from '../repository/archive/archiveManifest';
import { StreamedOriginals } from '../repository/archive/streamedOriginals';
import { exportCurrentProjectArchive, type ArchiveOutput } from '../repository/lifecycle/exportProjectArchive';
import { fetchRemoteOriginals, fileChunks, readableOriginal, type GatherSourceScan } from './gatherSources';
import { Logger } from '../../logger';
import { msg, t } from '../../../i18n';

const log = Logger.create('GatherArchive');

export interface GatherArchiveOptions { includeConversations: boolean; }
export interface GatherArchiveResult { originals: number; bytes: number; missing: NonNullable<RepositoryArchiveManifest['missingOriginals']>; }

/** Resolves each media record of the export to the bytes found by the scan. */
export function gatherArchiveSources(session: RepositorySession, scan: GatherSourceScan,
  missing: NonNullable<RepositoryArchiveManifest['missingOriginals']>) {
  const byId = new Map(scan.items.map(item => [item.id, item]));
  return async function* resolve(record: RepositoryRecord): AsyncGenerator<ArchiveSource> {
    if (record.kind !== 'object') return;
    const entity = record.payload as unknown as EntityDTO;
    const value = entity.value && typeof entity.value === 'object' && !Array.isArray(entity.value) ? entity.value as Record<string, unknown> : {};
    if (entity.type !== 'media-aggregate' || typeof value.id !== 'string' || value.liveInput) return;
    const item = byId.get(value.id);
    if (!item?.identity || item.status === 'missing') return;
    const identity = item.identity;
    // An original stored as a blob of this very record travels with the record itself.
    if (record.blobs.some(blob => blob.hash === identity.hash && blob.length === identity.length)) return;
    const sourceId = identity.hash;
    if (item.status === 'embedded') {
      const open = () => (async function* () {
        const stored = await session.client.readBlob(identity);
        if (!stored) throw new Error(`The stored original of ${item.name} disappeared during the export`);
        yield* fileChunks(stored);
      })();
      yield { sourceId, identity, chunks: open(), open };
      return;
    }
    const file = readableOriginal(item.id, identity);
    if (!file) {
      if (!missing.some(entry => entry.id === item.id)) missing.push({ id: item.id, name: item.name, reason: msg('Not reachable when the archive was written') });
      return;
    }
    const open = () => fileChunks(file);
    yield { sourceId, identity, chunks: open(), open };
  };
}

/** Fetches remote originals, then streams the current state with every reachable original into `output`. */
export async function exportGatheredArchive(session: RepositorySession, scan: GatherSourceScan, output: ArchiveOutput,
  options: GatherArchiveOptions, signal?: AbortSignal): Promise<GatherArchiveResult> {
  const missing: GatherArchiveResult['missing'] = scan.items.filter(item => item.status === 'missing')
    .map(item => ({ id: item.id, name: item.name, reason: item.reason ?? msg('Not reachable') }));
  const failedFetches = new Set(await fetchRemoteOriginals(scan.items));
  for (const item of scan.items) if (item.status === 'fetch' && failedFetches.has(item.name))
    missing.push({ id: item.id, name: item.name, reason: msg('No device or cloud copy answered') });
  const revisionId = session.coordinator.getProjection().revisionId;
  const metadata = revisionId ? await session.storage.getRevision(revisionId) : null;
  if (!metadata) throw new Error(t('The project has no saved state to export yet. Save once and try again.'));
  const streamed = new StreamedOriginals();
  await exportCurrentProjectArchive({
    history: { kind: 'current', revision: metadata.reference }, journals: options.includeConversations ? 'all' : 'none', workspace: true,
    media: 'self-contained', resolveSources: gatherArchiveSources(session, scan, missing), streamOriginals: streamed, missingOriginals: missing,
  }, output, signal, session);
  const result = { originals: streamed.size, bytes: streamed.totalBytes, missing };
  log.info('Gathered archive written', { originals: result.originals, bytes: result.bytes, missing: missing.length });
  return result;
}
