import type { StreamedOriginals } from './streamedOriginals';
import type { BlobReference, CommitReference, RecordReference, RepositoryDescriptor, RepositoryRecord } from '../contracts';

export type HistorySelection = { kind: 'current' | 'named'; revision: RecordReference; name?: string }
  | { kind: 'branches'; roots: Record<string, RecordReference> }
  | { kind: 'all' };
export interface WorkspaceSelection { workspaceId: string; viewKey: string; }
export interface ArchiveSource {
  sourceId: string; identity: BlobReference; chunks: AsyncIterable<Uint8Array>;
  /** Reopens the bytes. With it, a streaming export writes the original straight into the archive. */
  open?: () => AsyncIterable<Uint8Array>;
}
export interface ArchiveOptions {
  targetRepositoryId?: string;
  history: HistorySelection;
  journals: 'none' | 'all' | RecordReference[];
  workspace: WorkspaceSelection[];
  media: 'linked' | 'self-contained';
  /** Must enumerate every required external original for each selected object. */
  resolveSources?: (record: RepositoryRecord) => AsyncIterable<ArchiveSource>;
  metadata?: Record<string, RecordReference>;
  /** Display name recorded in the manifest, so an import can name its project before restoring it. */
  projectName?: string;
  signal?: AbortSignal;
  /**
   * Streams large originals straight from their source into the archive instead of copying them
   * into the export staging first (which needs the same space again in browser storage).
   */
  streamOriginals?: StreamedOriginals;
  /** Recorded in the manifest: media the export could not include. */
  missingOriginals?: RepositoryArchiveManifest['missingOriginals'];
}
export interface RepositoryArchiveManifest {
  format: 'masterselects-repository-archive';
  formatVersion: 1;
  repository: RepositoryDescriptor;
  sourceRepositoryId: string;
  sourceCommit: CommitReference;
  targetCommit: CommitReference;
  history: { kind: HistorySelection['kind']; name?: string; roots: string[] };
  journals: 'none' | 'all' | 'selected';
  workspace: WorkspaceSelection[];
  media: 'linked' | 'self-contained';
  selfContained: boolean;
  sourceBindingsHead: RecordReference | null;
  /** Absent in archives written before it was recorded; importers then fall back to the file name. */
  projectName?: string;
  /** Media whose originals could not be had when the archive was written; they open as offline. */
  missingOriginals?: Array<{ id: string; name: string; reason: string }>;
}
