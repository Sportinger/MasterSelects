// Where the bytes of every media item come from when a project is gathered (ZIP export or collect into
// the project folder). The scan runs before anything is written, so the dialog can show what is ready,
// what has to be fetched from another device or the cloud, and what cannot be had and why.

import { useMediaStore } from '../../../stores/mediaStore';
import type { MediaFile } from '../../../stores/mediaStore/types';
import { isStandIn } from '../../mediaRuntime/remoteFile';
import { isLinkedMediaDeferred, requestLinkedMedia } from '../linkedMediaDemand';
import { embeddedOriginalReference } from '../repository/transaction/editorLinkedMediaConnection';
import type { RepositorySession } from '../repository/RepositorySession';
import type { BlobReference } from '../repository/contracts';
import { Logger } from '../../logger';
import { msg } from '../../../i18n';

const log = Logger.create('GatherSources');

/** embedded: already inside the project's storage. ready: a readable file. fetch: only on another device or in the cloud. */
export type GatherSourceStatus = 'embedded' | 'ready' | 'fetch' | 'missing';
export interface GatherSourceItem {
  id: string;
  name: string;
  type: MediaFile['type'];
  bytes: number;
  status: GatherSourceStatus;
  /** Why an item is missing or has to be fetched; shown in the overview. */
  reason?: string;
  identity: BlobReference | null;
}
export interface GatherSourceScan {
  items: GatherSourceItem[];
  totalBytes: number;
  counts: Record<GatherSourceStatus, number>;
}

/** Media with their own bytes. Generated items (text, solids, compositions …) live in the project data. */
export function gatherableMedia(files: readonly MediaFile[]): MediaFile[] {
  return files.filter(file => !file.liveInput && !file.modelSequence && !file.gaussianSplatSequence);
}

const SCAN_CONCURRENCY = 4;

/** Opens deferred linked media (that also asks for folder access where needed) and sorts every item. */
export async function scanGatherSources(session: RepositorySession, signal?: AbortSignal): Promise<GatherSourceScan> {
  const media = gatherableMedia(useMediaStore.getState().files);
  const items: GatherSourceItem[] = new Array(media.length);
  let next = 0;
  await Promise.all(Array.from({ length: Math.min(SCAN_CONCURRENCY, media.length) }, async () => {
    while (next < media.length) {
      signal?.throwIfAborted();
      const index = next++;
      items[index] = await scanOne(session, media[index]!);
    }
  }));
  const counts: Record<GatherSourceStatus, number> = { embedded: 0, ready: 0, fetch: 0, missing: 0 };
  let totalBytes = 0;
  for (const item of items) { counts[item.status] += 1; if (item.status !== 'missing') totalBytes += item.bytes; }
  log.info('Gather sources scanned', { ...counts, totalBytes });
  return { items, totalBytes, counts };
}

async function scanOne(session: RepositorySession, media: MediaFile): Promise<GatherSourceItem> {
  const identity = embeddedOriginalReference(session, media);
  const base = { id: media.id, name: media.name, type: media.type, bytes: identity?.length ?? media.fileSize ?? media.file?.size ?? 0, identity };
  if (!identity) return { ...base, status: 'missing', reason: msg('Its content check has not finished yet. Wait a moment and scan again.') };
  try {
    if (await session.client.hasStoredBlob(identity)) return { ...base, status: 'embedded' };
  } catch (error) { log.warn('Stored original probe failed', { id: media.id, error }); }
  if (isLinkedMediaDeferred(media.id)) await requestLinkedMedia(media.id).catch(() => false);
  const current = useMediaStore.getState().files.find(file => file.id === media.id) ?? media;
  if (isStandIn(current.file)) return { ...base, status: 'fetch', reason: msg('Only on another device or in the cloud; it is downloaded first.') };
  if (current.file && current.file.size === identity.length) return { ...base, status: 'ready' };
  if (current.file) return { ...base, status: 'missing', reason: msg('The linked file has changed since import (different size). Relink the original.') };
  return { ...base, status: 'missing', reason: msg('The file is not reachable. Relink it or allow folder access, then scan again.') };
}

/** Downloads originals that only exist on other devices or in the cloud; returns the names that stayed unavailable. */
export async function fetchRemoteOriginals(items: readonly GatherSourceItem[]): Promise<string[]> {
  const wanted = items.filter(item => item.status === 'fetch');
  if (!wanted.length) return [];
  const { loadOriginalsForExport } = await import('../../collab/media/sharedMedia');
  const failed: string[] = [];
  for (const item of wanted) {
    try { await loadOriginalsForExport([item.id]); }
    catch (error) { log.warn('Original could not be fetched', { id: item.id, error }); failed.push(item.name); }
  }
  return failed;
}

/** The current file of a media item when its size still matches the verified identity. */
export function readableOriginal(id: string, identity: BlobReference): File | null {
  const file = useMediaStore.getState().files.find(item => item.id === id)?.file;
  return file && !isStandIn(file) && file.size === identity.length ? file : null;
}

export async function* fileChunks(file: Blob, chunkBytes = 4 * 1024 * 1024): AsyncGenerator<Uint8Array> {
  for (let offset = 0; offset < file.size; offset += chunkBytes) yield new Uint8Array(await file.slice(offset, offset + chunkBytes).arrayBuffer());
}
