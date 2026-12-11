// "Gather project files → Collect into project folder": what goes where. Pure planning, no file access:
// every media item gets a target path inside the project's media folder, in the chosen structure,
// optionally renamed after its Media panel name. Name clashes get " (2)", " (3)" …; the same file used
// by several media items, or the same content twice, is collected once.

import type { BlobReference } from '../../repository/contracts';
import { msg } from '../../../../i18n';

/** panel: mirror the Media panel folders. type: Video, Audio, Images, 3D, Other. */
export type CollectStructure = 'panel' | 'type';
export type CollectMode = 'move' | 'copy';
/** Where a source is now. remote: only on another device or in the cloud. */
export type CollectLocation = 'project-folder' | 'outside' | 'browser-storage' | 'remote' | 'missing';

export interface CollectSourceItem {
  mediaId: string;
  /** Name in the Media panel. */
  name: string;
  /** File name of the source, with its extension. */
  fileName: string;
  type: string;
  /** Media panel folders from the top, e.g. ['Shoot', 'Day 1']. */
  folderPath: readonly string[];
  bytes: number;
  identity: BlobReference | null;
  location: CollectLocation;
  /** Identifies the physical source file (absolute path or handle key); equal keys are one file. */
  sourceKey: string | null;
  /** Where the file is, for the overview and the log (a path, "Browser storage", "Another device"). */
  sourceLabel: string;
  /** Path inside the project folder when the source already lies there. */
  projectPath?: string;
  /** Why this source must not be removed (another project uses it, read-only …): it is copied, never moved. */
  keepSource?: string;
  /** Why it cannot be collected at all. */
  unavailable?: string;
}

export interface CollectPlanOptions {
  structure: CollectStructure;
  rename: boolean;
  mode: CollectMode;
  /** Project-relative media folder, e.g. "Raw" or "<Name> Media". */
  mediaFolder: string;
  /** Also re-sort files that already lie inside the project folder. */
  includeProjectFiles: boolean;
  /** Project-relative paths that already exist and must not be overwritten. */
  existingPaths?: ReadonlySet<string>;
}

export interface CollectPlanEntry {
  /** Stable within one plan; the journal refers to it. */
  entryId: string;
  mediaIds: string[];
  names: string[];
  sourceKey: string | null;
  sourceLabel: string;
  location: CollectLocation;
  target: string;
  bytes: number;
  identity: BlobReference;
  /** move: copy, verify, switch, then remove the source. copy: the source stays. */
  action: CollectMode;
  /** Why a move became a copy. */
  keepReason?: string;
  renamed: boolean;
}

export interface CollectPlan {
  options: CollectPlanOptions;
  entries: CollectPlanEntry[];
  skipped: Array<{ mediaId: string; name: string; reason: string }>;
  /** Bytes written into the project folder. */
  bytes: number;
  renamed: number;
}

const TYPE_FOLDERS: Record<string, string> = {
  video: 'Video', audio: 'Audio', image: 'Images', model: '3D', 'gaussian-avatar': '3D', 'gaussian-splat': '3D',
};

// eslint-disable-next-line no-control-regex -- File names must not contain control characters.
const UNSAFE = /[<>:"/\\|?*\u0000-\u001f]/g;
const RESERVED = /^(con|prn|aux|nul|com\d|lpt\d)$/i;

/** A name every desktop system accepts: no separators or reserved characters, no trailing dots or spaces. */
export function safeFileName(name: string, fallback = 'Media'): string {
  let cleaned = name.replace(UNSAFE, ' ').replace(/\s+/g, ' ').trim().replace(/[. ]+$/, '');
  if (!cleaned || cleaned === '.' || cleaned === '..') cleaned = fallback;
  if (RESERVED.test(cleaned.split('.')[0] ?? '')) cleaned = `_${cleaned}`;
  return cleaned.slice(0, 180);
}

function splitExtension(fileName: string): { stem: string; extension: string } {
  const dot = fileName.lastIndexOf('.');
  return dot > 0 && dot >= fileName.length - 12 ? { stem: fileName.slice(0, dot), extension: fileName.slice(dot) } : { stem: fileName, extension: '' };
}

/** The panel name with the source's extension, unless the panel name already ends with it. */
function renamedFileName(item: CollectSourceItem): string {
  const { extension } = splitExtension(item.fileName);
  const panel = safeFileName(item.name, splitExtension(item.fileName).stem || 'Media');
  return extension && !panel.toLowerCase().endsWith(extension.toLowerCase()) ? `${panel}${extension.toLowerCase()}` : panel;
}

function folderFor(item: CollectSourceItem, options: CollectPlanOptions): string {
  const parts = options.structure === 'type' ? [TYPE_FOLDERS[item.type] ?? 'Other'] : item.folderPath.map(part => safeFileName(part, 'Folder'));
  return [options.mediaFolder, ...parts].filter(Boolean).join('/');
}

/** "clip.mov" → "clip (2).mov" while the path is taken (case-insensitive, as on Windows and macOS). */
export function uniquePath(folder: string, fileName: string, taken: Set<string>): string {
  const { stem, extension } = splitExtension(fileName);
  for (let index = 1; ; index += 1) {
    const candidate = `${folder}/${index === 1 ? fileName : `${stem} (${index})${extension}`}`;
    if (!taken.has(candidate.toLowerCase())) { taken.add(candidate.toLowerCase()); return candidate; }
  }
}

export function planCollect(items: readonly CollectSourceItem[], options: CollectPlanOptions): CollectPlan {
  const taken = new Set([...(options.existingPaths ?? [])].map(path => path.toLowerCase()));
  const entries: CollectPlanEntry[] = [];
  const skipped: CollectPlan['skipped'] = [];
  const bySource = new Map<string, CollectPlanEntry>();
  const byContent = new Map<string, CollectPlanEntry>();
  let renamed = 0;
  for (const item of items) {
    if (item.unavailable || item.location === 'missing' || !item.identity) {
      skipped.push({ mediaId: item.mediaId, name: item.name, reason: item.unavailable ?? msg('The file is not reachable.') });
      continue;
    }
    if (item.location === 'project-folder' && !options.includeProjectFiles) {
      skipped.push({ mediaId: item.mediaId, name: item.name, reason: msg('Already in the project folder.') });
      continue;
    }
    const shared = (item.sourceKey ? bySource.get(item.sourceKey) : undefined) ?? byContent.get(item.identity.hash);
    if (shared && shared.identity.length === item.identity.length && shared.identity.hash === item.identity.hash) {
      shared.mediaIds.push(item.mediaId); shared.names.push(item.name);
      if (item.sourceKey && shared.sourceKey !== item.sourceKey) {
        // Same content in another file: that second file is left alone, the item points to the shared copy.
        skipped.push({ mediaId: item.mediaId, name: item.name, reason: msg('Same content as another file; it uses that copy and its own file stays.') });
      }
      continue;
    }
    const fileName = options.rename ? renamedFileName(item) : safeFileName(item.fileName, 'Media');
    const folder = folderFor(item, options);
    const naturalTarget = `${folder}/${fileName}`;
    if (item.location === 'project-folder' && item.projectPath?.toLowerCase() === naturalTarget.toLowerCase()) {
      skipped.push({ mediaId: item.mediaId, name: item.name, reason: msg('Already in its place.') });
      continue;
    }
    const target = uniquePath(folder, fileName, taken);
    const isRenamed = target.slice(folder.length + 1) !== item.fileName;
    if (isRenamed) renamed += 1;
    // Nothing to remove for remote originals; a kept source is copied.
    const keepReason = options.mode === 'copy' ? undefined
      : item.location === 'remote' ? msg('Only on another device or in the cloud: it is downloaded, nothing is removed there.')
        : item.keepSource;
    const entry: CollectPlanEntry = {
      entryId: `e${entries.length + 1}`, mediaIds: [item.mediaId], names: [item.name], sourceKey: item.sourceKey, sourceLabel: item.sourceLabel, location: item.location,
      target, bytes: item.identity.length, identity: item.identity, action: options.mode === 'move' && !keepReason ? 'move' : 'copy',
      ...(keepReason ? { keepReason } : {}), renamed: isRenamed,
    };
    entries.push(entry);
    if (item.sourceKey) bySource.set(item.sourceKey, entry);
    byContent.set(item.identity.hash, entry);
  }
  return { options, entries, skipped, bytes: entries.reduce((total, entry) => total + entry.bytes, 0), renamed };
}
